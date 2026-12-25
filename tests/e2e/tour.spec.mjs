// Rundgang über alle Bildschirme im iPhone-Format: lädt jede Seite, prüft auf Fehler in der Konsole,
// waagerechtes Überlaufen und abgeschnittene Bedienelemente, und legt ein Bildschirmfoto ab.
import { test, expect } from '@playwright/test'
import { installMock, login, newState } from './mock.mjs'
import { pid, slot } from './fixtures.mjs'

const SHOTS = new URL('../screens/', import.meta.url).pathname

const IGNORED = [/_vercel\/insights/, /Failed to load resource.*404/, /realtime/i, /WebSocket/]

function watch(page) {
  const errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const t = m.text()
    if (!IGNORED.some((r) => r.test(t))) errors.push(`console: ${t}`)
  })
  return errors
}

async function layoutProblems(page) {
  return page.evaluate(() => {
    const out = []
    const w = window.innerWidth
    if (document.documentElement.scrollWidth > w + 1) out.push(`Seite ist ${document.documentElement.scrollWidth}px breit bei ${w}px Bildschirm`)
    for (const el of document.querySelectorAll('button, a, input, textarea, select, [role=tab]')) {
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      if (!r.width || cs.visibility === 'hidden' || cs.display === 'none') continue
      // Waagerecht scrollbare Leisten (Raumfilter, Kategorien) dürfen über den Rand laufen.
      let p = el.parentElement, scroller = false
      while (p && p !== document.body) {
        const ox = getComputedStyle(p).overflowX
        if ((ox === 'auto' || ox === 'scroll') && p.scrollWidth > p.clientWidth) { scroller = true; break }
        p = p.parentElement
      }
      if (scroller) continue
      if (r.right > w + 1 || r.left < -1) out.push(`ragt seitlich heraus: ${el.tagName} "${(el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 40)}"`)
    }
    return out
  })
}

const SCREENS = [
  ['uebersicht', '/'],
  ['verlauf', '/activity'],
  ['pflanze-pflege', `/plant/${pid(1)}`],
  ['pflanze-assistent', `/plant/${pid(1)}?tab=assistant`],
  ['pflanze-ohne-sticker', `/plant/${pid(4)}`],
  ['pflanze-anlegen', '/plant/new'],
  ['scannen', '/scan'],
  ['zubehoer', '/shop'],
  ['profil', '/settings'],
  ['assistent', '/assistent'],
  ['nicht-gefunden', '/gibt-es-nicht'],
]

for (const [name, path] of SCREENS) {
  test(`Bildschirm ${name} lädt sauber`, async ({ context, page }) => {
    const state = newState()
    await installMock(context, state)
    const errors = watch(page)
    await login(page, '/app')
    await page.goto(`/app${path}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${SHOTS}${name}.png`, fullPage: true })
    expect(errors, errors.join('\n')).toEqual([])
    expect(await layoutProblems(page)).toEqual([])
    await expect(page.locator('body')).not.toContainText(/undefined|NaN|\[object Object\]/)
  })
}

test('Leerer Haushalt: Übersicht führt zur ersten Pflanze', async ({ context, page }) => {
  await installMock(context, newState({ empty: true, demo: false }))
  const errors = watch(page)
  await login(page, '/app')
  await page.goto('/app/', { waitUntil: 'networkidle' })
  await page.screenshot({ path: `${SHOTS}uebersicht-leer.png`, fullPage: true })
  await expect(page.getByRole('link', { name: /Pflanze/ }).or(page.getByRole('button', { name: /Pflanze/ })).first()).toBeVisible()
  expect(errors).toEqual([])
})

test('Abgemeldet: Anmeldung mit Links zu Datenschutz und Impressum', async ({ context, page }) => {
  await installMock(context, newState())
  const errors = watch(page)
  await page.goto('/app/login', { waitUntil: 'networkidle' })
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('planum.welcomed', '1') })
  await page.reload({ waitUntil: 'networkidle' })
  await page.screenshot({ path: `${SHOTS}anmeldung.png`, fullPage: true })
  await expect(page.getByRole('link', { name: /Datenschutz/ }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: /Impressum/ }).first()).toBeVisible()
  expect(errors).toEqual([])
  expect(await layoutProblems(page)).toEqual([])
})

test('Gast am Gieß-Sticker: Eintragen ohne Konto, ohne Foto', async ({ context, page }) => {
  const state = newState({ guest: true })
  await installMock(context, state)
  const errors = watch(page)
  await page.goto('/app/login', { waitUntil: 'commit' })
  await page.evaluate(() => localStorage.clear())
  await page.goto(`/app/p/${slot(1)}?action=giessen`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${SHOTS}gast-giessen.png`, fullPage: true })
  await expect(page.getByText('Monstera im Wohnzimmer').first()).toBeVisible()
  expect(errors).toEqual([])
  expect(await layoutProblems(page)).toEqual([])
})

for (const path of ['/scan', '/activity', '/']) {
  test(`Schwebender Knopf verdeckt am Seitenende nichts (${path})`, async ({ context, page }) => {
    await installMock(context, newState())
    await login(page, '/app')
    await page.goto(`/app${path}`, { waitUntil: 'networkidle' })
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await page.waitForTimeout(300)
    const hit = await page.evaluate(() => {
      const fab = document.querySelector('[data-testid=assistant-fab]')?.getBoundingClientRect()
      if (!fab) return null
      const main = document.querySelector('main')
      const items = [...main.querySelectorAll('button, a, li, p, h2, h3')].filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width && r.bottom > 0 && r.top < window.innerHeight
      })
      const last = items.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0]
      if (!last) return null
      const r = last.getBoundingClientRect()
      const overlap = !(r.right < fab.left || r.left > fab.right || r.bottom < fab.top || r.top > fab.bottom)
      return overlap ? `${last.tagName} "${last.innerText.slice(0, 40)}"` : null
    })
    expect(hit).toBeNull()
  })
}
