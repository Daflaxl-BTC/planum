#!/usr/bin/env node
/**
 * PlanumPlants – Encoding-CSV-Generator (Paar-System, Lieferumfang 8)
 *
 * Jede Pflanze = ein Slot = zwei Sticker mit derselben slot_uuid:
 *   Profil  (Kreis Ø 40 mm)       https://www.planumplants.de/p/{uuid}
 *   Gießen  (Tropfen 32 × 40 mm)  https://www.planumplants.de/p/{uuid}?action=giessen
 * Ein Paket (Planum Base) = 10 Pflanzen = 20 Sticker = ein Aktivierungscode.
 *
 * Aufruf:
 *   node scripts/generate-encoding-csv.mjs --test                 # Testcharge: 25 Paare, Lock-Bit "no"
 *   node scripts/generate-encoding-csv.mjs --packages 130         # Pilot: 130 Pakete = 1.300 Paare
 *   node scripts/generate-encoding-csv.mjs --packages 2 --pack-size 10 --label muster
 *
 * Ausgabe in scripts/output/<batch>/:
 *   <batch>-hersteller.csv   NUR Encoding-Spalten (docs/nfc-produktionsplan.md §3.1) → an Hersteller
 *   <batch>-master.csv       interne Zuordnung Paket ↔ Paar ↔ UUID (ohne Codes) → Repo + Backup
 *   <batch>-intern-codes.csv Aktivierungscodes je Paket → NICHT ins Repo, Passwortmanager
 *   <batch>-intern-seed.sql  legt qr_packages + qr_slots an → NICHT ins Repo, im SQL Editor ausführen
 *
 * Slot-UUIDs autorisieren nichts (CLAUDE.md, Sicherheit). Aktivierungscodes schon: wer den Code
 * kennt, kann das Paket einem Haushalt zuordnen. Deshalb liegen sie getrennt und sind gitignored.
 */

import { randomUUID, randomInt } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), 'output');
const ORIGIN = 'https://www.planumplants.de';
const NDEF_PREFIX = 'https://www.'; // NDEF-URI-Kürzel 0x02, spart 12 Byte
const NTAG213_USER_BYTES = 144;
const NDEF_OVERHEAD = 7; // TLV (2) + Record-Header (1) + Typlänge (1) + Payloadlänge (1) + Typ "U" (1) + Präfix (1)
const CODE_ALPHABET = 'ACDEFGHJKLMNPQRTUVWXY34679'; // ohne 0/O, 1/I, 2/Z, 5/S, 8/B

const SHAPES = {
  profil: { die_cut_shape: 'circle', size: '40mm (Ø), Datenformat 46x46mm' },
  giessen: { die_cut_shape: 'waterdrop', size: '32x40mm, Datenformat 38x46mm' },
};

function args(argv) {
  const get = (name, fallback) => {
    const i = argv.indexOf(`--${name}`);
    return i === -1 ? fallback : argv[i + 1];
  };
  const test = argv.includes('--test');
  const packSize = Number(get('pack-size', 10));
  const packages = test ? Math.ceil(25 / packSize) : Number(get('packages', 0));
  const pairs = test ? 25 : packages * packSize;
  if (!Number.isInteger(packSize) || packSize < 1 || !Number.isInteger(packages) || packages < 1) {
    console.error('Bitte --test oder --packages <n> angeben (n ≥ 1).');
    process.exit(1);
  }
  return { test, packSize, packages, pairs, label: get('label', test ? 'testcharge' : 'charge') };
}

function code() {
  const part = () => Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
  return `PLNM-${part()}-${part()}`;
}

function ndefBytes(url) {
  if (!url.startsWith(NDEF_PREFIX)) throw new Error(`URL ohne ${NDEF_PREFIX}: ${url}`);
  return Buffer.byteLength(url.slice(NDEF_PREFIX.length), 'utf8') + NDEF_OVERHEAD;
}

function csv(rows, headers) {
  const esc = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return `${headers.join(',')}\n${rows.map((r) => headers.map((h) => esc(r[h])).join(',')).join('\n')}\n`;
}

const sqlText = (s) => `'${String(s).replace(/'/g, "''")}'`;

function main() {
  const opt = args(process.argv.slice(2));
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const batch = `planum-${opt.label}-${stamp}`;
  const dir = join(ROOT, batch);
  mkdirSync(dir, { recursive: true });

  const packages = [];
  const seenCodes = new Set();
  for (let p = 0; p < opt.packages; p++) {
    let c;
    do { c = code(); } while (seenCodes.has(c));
    seenCodes.add(c);
    packages.push({ index: p + 1, id: randomUUID(), code: c, slots: [] });
  }

  const seenUuids = new Set();
  const supplier = [];
  const master = [];
  let position = 0;
  for (let i = 0; i < opt.pairs; i++) {
    const pkg = packages[Math.floor(i / opt.packSize)];
    const uuid = randomUUID();
    if (seenUuids.has(uuid)) throw new Error('UUID-Kollision');
    seenUuids.add(uuid);
    pkg.slots.push(uuid);
    const pairId = `${opt.test ? 'test' : 'plant'}-${String(i + 1).padStart(String(opt.pairs).length, '0')}`;
    const urls = { profil: `${ORIGIN}/p/${uuid}`, giessen: `${ORIGIN}/p/${uuid}?action=giessen` };
    for (const type of ['profil', 'giessen']) {
      const bytes = ndefBytes(urls[type]);
      if (bytes > NTAG213_USER_BYTES) throw new Error(`NDEF zu groß (${bytes} B): ${urls[type]}`);
      supplier.push({
        position: ++position,
        pair_id: pairId,
        sticker_type: type,
        ...SHAPES[type],
        plant_uuid: uuid,
        nfc_url_ndef_uri: urls[type],
        lock_bit_after_encoding: opt.test ? 'no' : 'yes',
      });
    }
    master.push({
      batch,
      package_index: pkg.index,
      package_id: pkg.id,
      pair_id: pairId,
      slot_uuid: uuid,
      url_profil: urls.profil,
      url_giessen: urls.giessen,
      ndef_bytes_giessen: ndefBytes(urls.giessen),
    });
  }

  const sql = [
    `-- ${batch}: ${opt.packages} Paket(e), ${opt.pairs} Slots. Im Supabase SQL Editor ausführen.`,
    '-- Idempotent über Primärschlüssel; ein zweiter Lauf ändert nichts.',
    'begin;',
    ...packages.map((p) =>
      `insert into public.qr_packages (id, code, slot_count) values (${sqlText(p.id)}, ${sqlText(p.code)}, ${p.slots.length}) on conflict (id) do nothing;`),
    'insert into public.qr_slots (uuid, package_id) values',
    packages.flatMap((p) => p.slots.map((u) => `  (${sqlText(u)}, ${sqlText(p.id)})`)).join(',\n'),
    'on conflict (uuid) do nothing;',
    'commit;',
    '',
  ].join('\n');

  const files = {
    hersteller: join(dir, `${batch}-hersteller.csv`),
    master: join(dir, `${batch}-master.csv`),
    codes: join(dir, `${batch}-intern-codes.csv`),
    seed: join(dir, `${batch}-intern-seed.sql`),
  };
  writeFileSync(files.hersteller, csv(supplier, ['position', 'pair_id', 'sticker_type', 'die_cut_shape', 'size', 'plant_uuid', 'nfc_url_ndef_uri', 'lock_bit_after_encoding']));
  writeFileSync(files.master, csv(master, ['batch', 'package_index', 'package_id', 'pair_id', 'slot_uuid', 'url_profil', 'url_giessen', 'ndef_bytes_giessen']));
  writeFileSync(files.codes, csv(packages.map((p) => ({ package_index: p.index, package_id: p.id, code: p.code, slots: p.slots.length })), ['package_index', 'package_id', 'code', 'slots']));
  writeFileSync(files.seed, sql);

  const maxBytes = Math.max(...master.map((m) => m.ndef_bytes_giessen));
  console.log(`✅ ${batch}`);
  console.log(`   ${opt.packages} Paket(e) · ${opt.pairs} Paare · ${supplier.length} Sticker · größter NDEF-Record ${maxBytes}/${NTAG213_USER_BYTES} Byte`);
  console.log(`   Hersteller: ${files.hersteller}`);
  console.log(`   Master:     ${files.master}`);
  console.log(`   Codes:      ${files.codes}   (nicht ins Repo, Passwortmanager)`);
  console.log(`   Seed:       ${files.seed}   (nicht ins Repo, vor Encoding ausführen)`);
  if (opt.test) console.log('   Testcharge: Lock-Bit NICHT setzen.');
}

main();
