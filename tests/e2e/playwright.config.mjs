// Browsertests der Web-App im iPhone-Format gegen die nachgebaute Supabase (mock.mjs).
// Die App wird dafür mit einer Test-Adresse gebaut; echte Server werden nie angesprochen.
import { defineConfig, devices } from '@playwright/test'

const PORT = 4173
export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.mjs/,
  timeout: 45_000,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 1,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never', outputFolder: new URL('../playwright-report', import.meta.url).pathname }]] : 'list',
  outputDir: new URL('../test-results', import.meta.url).pathname,
  use: {
    baseURL: `http://localhost:${PORT}/app`,
    ...devices['iPhone 15'],
    browserName: 'chromium',
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    cwd: new URL('../../app', import.meta.url).pathname,
    command: `VITE_SUPABASE_URL=https://planum-test.supabase.co VITE_SUPABASE_ANON_KEY=test-anon npx vite build --outDir dist-test --emptyOutDir && npx vite preview --outDir dist-test --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/app/`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
})
