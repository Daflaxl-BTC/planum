// Darstellung der Assistenten-Antworten: kleines, eigenes Markdown ohne HTML aus dem Modell.
// Unterstützt Absätze, **fett**, *kursiv*, `Code`, Links, Überschriften (## / ###), Aufzählungen
// (auch eine Ebene eingerückt), nummerierte Schritte, Tabellen im GFM-Format und Hinweise (> Text).
// Robust beim Streaming: Halbfertiges wird als Text gezeigt, bis die Struktur vollständig ist.
import { Fragment } from 'react'
import { InfoIcon, LeafIcon } from './Icons.jsx'

const WARN = /^(achtung|vorsicht|warnung|giftig|wichtig)\b/i
const LABEL = /^(\*\*)?(Achtung|Vorsicht|Warnung|Wichtig|Tipp|Hinweis|Gut zu wissen):(\*\*)?\s*/

// ---------- Inline ----------
const INLINE_SRC = /(\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|`[^`\n]+`|\[[^\]\n]+\]\((https?:\/\/[^)\s]+)\))/.source

function inline(text, key) {
  const out = []
  let last = 0
  let m
  const re = new RegExp(INLINE_SRC, 'g') // je Aufruf eigene Instanz: rekursive Aufrufe teilen sonst lastIndex
  const s = String(text)
  while ((m = re.exec(s)) !== null) {
    if (m.index > last) out.push(s.slice(last, m.index))
    const t = m[0]
    const k = `${key}-${m.index}`
    if (t.startsWith('**') || t.startsWith('__')) out.push(<strong key={k} className="font-semibold text-forest-900">{inline(t.slice(2, -2), k)}</strong>)
    else if (t.startsWith('`')) out.push(<code key={k} className="px-1.5 py-0.5 rounded-md bg-paper-300/80 text-[0.9em]">{t.slice(1, -1)}</code>)
    else if (t.startsWith('[')) {
      const label = t.slice(1, t.indexOf(']'))
      out.push(<a key={k} href={m[2]} target="_blank" rel="noopener noreferrer" className="font-medium text-moss-700 underline underline-offset-2">{label}</a>)
    } else out.push(<em key={k}>{t.slice(1, -1)}</em>)
    last = m.index + t.length
  }
  if (last < s.length) out.push(s.slice(last))
  // Unfertiges **fett beim Streamen nicht als Sternchen zeigen
  return out.map((p, i) => (typeof p === 'string' ? <Fragment key={`${key}-t${i}`}>{p.replace(/\*\*(?=[^*]*$)/, '')}</Fragment> : p))
}

function lines(text, key) {
  return String(text).split('\n').map((l, i, arr) => (
    <Fragment key={`${key}-l${i}`}>{inline(l, `${key}-l${i}`)}{i < arr.length - 1 && <br />}</Fragment>
  ))
}

// ---------- Blöcke ----------
const RE = {
  heading: /^(#{1,4})\s+(.*)$/,
  bullet: /^(\s*)([-*•])\s+(.*)$/,
  ordered: /^(\s*)(\d+)[.)]\s+(.*)$/,
  quote: /^>\s?(.*)$/,
  fence: /^```/,
  rule: /^\s*([-*_])\1{2,}\s*$/,
  tableSep: /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/,
}
const isTableRow = (l) => l.includes('|') && l.trim().length > 1
const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())

export function parseBlocks(src) {
  const ls = String(src ?? '').replace(/\r/g, '').split('\n')
  const blocks = []
  let i = 0
  while (i < ls.length) {
    const l = ls[i]
    if (!l.trim()) { i++; continue }
    if (RE.rule.test(l)) { i++; continue } // Trennlinien bewusst weggelassen
    if (RE.fence.test(l)) {
      const body = []
      i++
      while (i < ls.length && !RE.fence.test(ls[i])) body.push(ls[i++])
      i++
      blocks.push({ type: 'code', text: body.join('\n') })
      continue
    }
    const h = l.match(RE.heading)
    if (h) { blocks.push({ type: 'heading', level: h[1].length, text: h[2].replace(/#+\s*$/, '') }); i++; continue }
    if (isTableRow(l) && i + 1 < ls.length && RE.tableSep.test(ls[i + 1])) {
      const head = cells(l)
      const rows = []
      i += 2
      while (i < ls.length && isTableRow(ls[i]) && ls[i].trim()) rows.push(cells(ls[i++]))
      blocks.push({ type: 'table', head, rows })
      continue
    }
    if (RE.quote.test(l)) {
      const body = []
      while (i < ls.length && RE.quote.test(ls[i])) body.push(ls[i++].replace(RE.quote, '$1'))
      blocks.push({ type: 'callout', text: body.join('\n') })
      continue
    }
    if (RE.bullet.test(l) || RE.ordered.test(l)) {
      const ordered = RE.ordered.test(l) && !RE.bullet.test(l)
      const items = []
      while (i < ls.length) {
        const cur = ls[i]
        const b = cur.match(RE.bullet) || cur.match(RE.ordered)
        if (b) {
          const indent = b[1].length
          const text = b[3]
          if (indent >= 2 && items.length) items[items.length - 1].children.push(text)
          else items.push({ text, num: RE.ordered.test(cur) ? Number(b[2]) : null, children: [] })
          i++
        } else if (cur.trim() && /^\s{2,}\S/.test(cur) && items.length) {
          items[items.length - 1].text += `\n${cur.trim()}`
          i++
        } else break
      }
      blocks.push({ type: ordered ? 'ol' : 'ul', items })
      continue
    }
    const body = [l]
    i++
    while (i < ls.length && ls[i].trim() && !RE.heading.test(ls[i]) && !RE.bullet.test(ls[i]) && !RE.ordered.test(ls[i])
      && !RE.quote.test(ls[i]) && !RE.fence.test(ls[i]) && !(isTableRow(ls[i]) && i + 1 < ls.length && RE.tableSep.test(ls[i + 1]))) {
      body.push(ls[i++])
    }
    blocks.push({ type: 'p', text: body.join('\n') })
  }
  return blocks
}

function Table({ head, rows, k }) {
  return (
    <div className="my-3 -mx-1 overflow-x-auto rounded-2xl bg-paper-50 shadow-card" data-testid="rich-table">
      <table className="w-full text-[13.5px] leading-snug border-collapse">
        <thead>
          <tr className="bg-forest-800 text-paper-50">
            {head.map((c, ci) => <th key={ci} scope="col" className="text-left font-semibold px-3 py-2.5 whitespace-nowrap first:rounded-tl-2xl last:rounded-tr-2xl">{inline(c, `${k}-h${ci}`)}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className={ri % 2 ? 'bg-paper-200/60' : ''}>
              {head.map((_, ci) => <td key={ci} className={`px-3 py-2 align-top ${ci === 0 ? 'font-medium text-forest-900' : 'text-forest-800/90'}`}>{inline(r[ci] ?? '', `${k}-${ri}-${ci}`)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Callout({ text, k }) {
  const warn = WARN.test(text.replace(/^\*\*|\*\*/g, '').trim())
  const Icon = warn ? InfoIcon : LeafIcon
  return (
    <div className={`my-3 flex gap-3 rounded-2xl px-3.5 py-3 ${warn ? 'bg-clay-50 text-clay-900' : 'bg-moss-50 text-moss-900'}`} data-testid={warn ? 'rich-warning' : 'rich-tip'}>
      <span className={`mt-0.5 w-7 h-7 rounded-xl flex items-center justify-center flex-shrink-0 ${warn ? 'bg-clay-100 text-clay-700' : 'bg-moss-100 text-moss-700'}`}><Icon className="w-4 h-4" /></span>
      <div className="text-[14.5px] leading-relaxed min-w-0">{lines(text.replace(LABEL, '**$2:** '), k)}</div>
    </div>
  )
}

function List({ block, k }) {
  if (block.type === 'ol') {
    return (
      <ol className="my-3 space-y-2.5">
        {block.items.map((it, ii) => (
          <li key={ii} className="flex gap-3">
            <span className="mt-[1px] w-6 h-6 rounded-full bg-forest-800 text-paper-50 text-xs font-semibold flex items-center justify-center flex-shrink-0">{it.num ?? ii + 1}</span>
            <div className="min-w-0 flex-1">{lines(it.text, `${k}-${ii}`)}{it.children.length > 0 && <Sub items={it.children} k={`${k}-${ii}`} />}</div>
          </li>
        ))}
      </ol>
    )
  }
  return (
    <ul className="my-3 space-y-2">
      {block.items.map((it, ii) => (
        <li key={ii} className="flex gap-3">
          <span className="mt-[0.6em] w-1.5 h-1.5 rounded-full bg-moss-500 flex-shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">{lines(it.text, `${k}-${ii}`)}{it.children.length > 0 && <Sub items={it.children} k={`${k}-${ii}`} />}</div>
        </li>
      ))}
    </ul>
  )
}

function Sub({ items, k }) {
  return (
    <ul className="mt-1.5 space-y-1">
      {items.map((t, i) => (
        <li key={i} className="flex gap-2.5 text-forest-800/85">
          <span className="mt-[0.6em] w-1 h-1 rounded-full bg-sage-400 flex-shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">{inline(t, `${k}-s${i}`)}</div>
        </li>
      ))}
    </ul>
  )
}

export default function RichText({ text, streaming = false }) {
  const blocks = parseBlocks(text)
  return (
    <div className="rich text-[15.5px] leading-[1.65] text-forest-900/90 break-words">
      {blocks.map((b, bi) => {
        const k = `b${bi}`
        const lastBlock = bi === blocks.length - 1
        const caret = streaming && lastBlock ? <span className="inline-block w-2 h-4 -mb-0.5 ml-0.5 rounded-sm bg-moss-500/70 animate-pulse" aria-hidden="true" /> : null
        switch (b.type) {
          case 'heading':
            return b.level <= 2
              ? <h3 key={k} className="font-display text-[1.3rem] leading-tight text-forest-900 mt-5 mb-2 first:mt-0">{inline(b.text, k)}</h3>
              : <h4 key={k} className="text-[12px] font-semibold uppercase tracking-[.08em] text-moss-700 mt-5 mb-1.5 first:mt-0">{inline(b.text, k)}</h4>
          case 'table': return <Table key={k} head={b.head} rows={b.rows} k={k} />
          case 'callout': return <Callout key={k} text={b.text} k={k} />
          case 'code': return <pre key={k} className="my-3 rounded-2xl bg-paper-300/70 px-3.5 py-3 text-[13px] overflow-x-auto whitespace-pre-wrap">{b.text}</pre>
          case 'ul':
          case 'ol': return <Fragment key={k}><List block={b} k={k} />{caret}</Fragment>
          default: return <p key={k} className="my-3 first:mt-0 last:mb-0">{lines(b.text, k)}{caret}</p>
        }
      })}
      {streaming && blocks.length === 0 && <span className="inline-block w-2 h-4 rounded-sm bg-moss-500/70 animate-pulse" aria-hidden="true" />}
    </div>
  )
}
