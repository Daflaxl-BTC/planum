// Assistent im Browser: Verlauf und Entwurf überstehen Reiter- und Seitenwechsel, Eingabefeld,
// Scrollen nach dem Senden, Pflegerhythmus, Kontingent und Einwilligung.
import { test, expect } from '@playwright/test'
import { installMock, login, newState } from './mock.mjs'
import { pid } from './fixtures.mjs'

const P = pid(1)
const box = (page) => page.getByLabel('Nachricht an den Assistenten')

test('Entwurf und Gespräch überstehen Reiterwechsel, Seitenwechsel und Neustart', async ({ context, page }) => {
  const state = newState()
  await installMock(context, state)
  await login(page, '/app')
  await page.goto(`/app/plant/${P}`, { waitUntil: 'networkidle' })
  await page.getByRole('tab', { name: 'Assistent' }).click()
  await expect(page).toHaveURL(/tab=assistant/)
  await box(page).fill('Halb getippte Frage zur Monstera')
  await page.getByRole('tab', { name: 'Pflege' }).click()
  await page.getByRole('tab', { name: 'Assistent' }).click()
  await expect(box(page)).toHaveValue('Halb getippte Frage zur Monstera')

  await box(page).fill('Ich gieße sie nur alle 4 Tage')
  await page.getByRole('button', { name: 'Senden', exact: true }).click()
  await expect(page.getByText('fest alle 4 Tage').first()).toBeVisible()
  await page.getByRole('tab', { name: 'Pflege' }).click()
  await page.getByRole('tab', { name: 'Assistent' }).click()
  await expect(page.getByText('Ich gieße sie nur alle 4 Tage')).toHaveCount(1)
  await expect(page.locator('[data-testid=assistant-reply]')).toHaveCount(1)

  await page.goto('/app/', { waitUntil: 'networkidle' })
  await page.goBack({ waitUntil: 'networkidle' })
  await expect(page).toHaveURL(/tab=assistant/)
  await expect(page.getByText('Ich gieße sie nur alle 4 Tage')).toHaveCount(1)

  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.getByText('Ich gieße sie nur alle 4 Tage')).toHaveCount(1)

  await page.goto('/app/assistent', { waitUntil: 'networkidle' })
  await expect(page.getByText('Ich gieße sie nur alle 4 Tage')).toHaveCount(0)
})

test('Eingabefeld einzeilig wie die Knöpfe, wächst mit, Frage steht nach dem Senden oben', async ({ context, page }) => {
  await installMock(context, newState())
  await login(page, '/app')
  await page.goto(`/app/plant/${P}?tab=assistant`, { waitUntil: 'networkidle' })
  const empty = await box(page).evaluate((e) => [e.offsetHeight, e.clientHeight, e.scrollHeight])
  expect(empty[0]).toBe(48)
  expect(empty[2]).toBeLessThanOrEqual(empty[1])
  await box(page).fill('Meine Monstera bekommt gelbe Blätter an den unteren Trieben und ich frage mich, ob das am Licht liegt oder am Gießen, weil ich sie letzte Woche umgestellt habe')
  const grown = await box(page).evaluate((e) => e.clientHeight)
  expect(grown).toBeGreaterThan(72)
  expect(grown).toBeLessThanOrEqual(152)
  await box(page).fill('Warum werden die Blätter gelb?')
  await page.getByRole('button', { name: 'Senden', exact: true }).click()
  await expect(page.locator('[data-testid=assistant-reply]').last()).toContainText('Ursachen')
  await page.waitForTimeout(300)
  const top = await page.evaluate(() => {
    const u = [...document.querySelectorAll('[data-mid^="u"]')].pop()
    return Math.round(u.getBoundingClientRect().top)
  })
  expect(top).toBeGreaterThanOrEqual(0)
  expect(top).toBeLessThanOrEqual(80)
})

test('Pflegerhythmus anpassen schickt fest 4 Tage, Rest nach Art', async ({ context, page }) => {
  const state = newState()
  await installMock(context, state)
  await login(page, '/app')
  await page.goto(`/app/plant/${P}`, { waitUntil: 'networkidle' })
  const card = page.locator('[data-testid=rhythm-card]')
  await card.scrollIntoViewIfNeeded()
  await expect(card).toContainText('Gießen')
  await card.getByRole('button', { name: 'Anpassen' }).click()
  await page.getByRole('radio', { name: 'Eigener Rhythmus' }).first().click()
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Gießen alle: eins weniger' }).click()
  state.patches.length = 0
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect.poll(() => state.patches.find((x) => x.table === 'plants')?.body).toEqual({ water_interval_days: 4, fertilize_interval_days: null, repot_interval_months: null })
})

test('Kontingent aufgebraucht: Hinweis und Kaufdialog für KI-Guthaben', async ({ context, page }) => {
  await installMock(context, newState({ assistant429: true }))
  await login(page, '/app')
  await page.goto('/app/assistent', { waitUntil: 'networkidle' })
  await box(page).fill('Hallo')
  await page.getByRole('button', { name: 'Senden', exact: true }).click()
  await expect(page.getByText(/aufgebraucht/).first()).toBeVisible()
  await expect(page.getByText(/KI-Guthaben/).first()).toBeVisible()
})

test('Ohne Einwilligung: Einwilligungskarte statt Chat, nach Zustimmung im Konto gespeichert', async ({ context, page }) => {
  const state = newState({ consent: false })
  await installMock(context, state)
  await login(page, '/app', { consent: false })
  await page.goto('/app/assistent', { waitUntil: 'networkidle' })
  await expect(page.getByText('Anthropic').first()).toBeVisible()
  await expect(box(page)).toHaveCount(0)
  expect(state.posts.filter((p) => p.fn === 'assistant')).toHaveLength(0)
  await page.getByRole('button', { name: 'Einverstanden' }).click()
  await expect(box(page)).toBeVisible()
  expect(state.consent).toBe(true)
})

test('Server meldet fehlende Einwilligung: App fragt erneut', async ({ context, page }) => {
  const state = newState({ assistant403: true })
  await installMock(context, state)
  await login(page, '/app')
  await page.goto('/app/assistent', { waitUntil: 'networkidle' })
  await box(page).fill('Hallo')
  await page.getByRole('button', { name: 'Senden', exact: true }).click()
  await expect(page.getByText(/Einwilligung/).first()).toBeVisible()
})
