#!/usr/bin/env python3
"""Erzeugt die Migration mit der Planum-Wissensbasis aus supabase/knowledge/*.md.
Format je Artikel: "## slug | Titel | thema", Zeile "stichworte: ...", dann Text bis zum nächsten "## ".
Aufruf: python3 scripts/build_knowledge.py > supabase/migrations/20261220100000_26_wissensbasis.sql"""
import glob, re, sys
TOPICS = {'pflege', 'standort', 'schaedlinge', 'krankheiten', 'naehrstoffe', 'obst_gemuese', 'kraeuter', 'gruppen',
          'vermehrung', 'sicherheit', 'app'}
arts, cur = [], None
for path in sorted(glob.glob('supabase/knowledge/*.md')):
    for line in open(path, encoding='utf-8'):
        line = line.rstrip('\n')
        if line.startswith('## '):
            slug, title, topic = [x.strip() for x in line[3:].split('|')]
            assert re.fullmatch(r'[a-z0-9-]+', slug), slug
            assert topic in TOPICS, (slug, topic)
            cur = dict(slug=slug, title=title, topic=topic, keywords='', body=[]); arts.append(cur)
        elif line.startswith('# ') or cur is None:
            continue
        elif line.startswith('stichworte:') and not cur['body']:
            cur['keywords'] = line.split(':', 1)[1].strip()
        else:
            cur['body'].append(line)
slugs = [a['slug'] for a in arts]
assert len(slugs) == len(set(slugs)), 'doppelte slugs'
q = lambda s: "'" + s.replace("'", "''") + "'"
out = ['-- 26: Planum-Wissensbasis (erzeugt von scripts/build_knowledge.py aus supabase/knowledge/*.md, nicht von Hand ändern)',
       'insert into public.plant_knowledge (slug, title, topic, keywords, body) values']
rows = []
for a in arts:
    body = '\n'.join(a['body']).strip()
    assert 40 <= len(body) <= 6000, (a['slug'], len(body))
    assert '—' not in body and '–' not in body, ('Gedankenstrich', a['slug'])
    rows.append(f"  ({q(a['slug'])}, {q(a['title'])}, {q(a['topic'])}, {q(a['keywords'])}, {q(body)})")
out.append(',\n'.join(rows))
out.append('on conflict (slug) do update set title = excluded.title, topic = excluded.topic, keywords = excluded.keywords,')
out.append('  body = excluded.body, updated_at = now();')
out.append(f"delete from public.plant_knowledge where slug not in ({', '.join(q(s) for s in slugs)});")
print('\n'.join(out))
print(f'{len(arts)} Artikel', file=sys.stderr)
