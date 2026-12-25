# Testreihe PlanumPlants

Läuft bei jedem Pull Request in GitHub Actions (`.github/workflows/tests.yml`). Echte Server und
Schlüssel werden nie benutzt: Supabase läuft lokal, die KI-Antworten kommen aus einem Nachbau.

| Teil | Was er prüft | Befehl |
|---|---|---|
| `db/` | Rechte und Haushaltsgrenzen, gesperrte interne Funktionen, Pflege, Gäste, Vertretung, Rhythmus, Gratisgrenze, Guthaben, Kontingent | `npm run test:db` |
| `functions/` | Assistent mit Werkzeugen, Verlauf, Bestätigung vor dem Löschen, Kontingent, Einwilligung, Kontolöschung, Speicherbereinigung | `npm run test:functions` |
| `e2e/` | Web-App im iPhone-Format: Rundgang über alle Bildschirme, Assistent, Einwilligung, Kontingent | `npm run test:e2e` |

## Lokal ausführen

```bash
cd planum/tests && npm ci && npx playwright install chromium
npm run test:e2e
```

Für `db/` und `functions/` vorher die lokale Supabase starten, ihre Zugangsdaten mit
`eval "$(supabase status -o env)"` in die Umgebung holen und die Functions mit Deno bereitstellen,
genau wie im Workflow beschrieben (Schritte „Lokale Supabase starten“ und „Edge Functions und KI-Nachbau
starten“). Die Bildschirmfotos des Rundgangs liegen danach in `tests/screens/`.

Neue SECURITY-DEFINER-Funktionen brauchen ein ausdrückliches GRANT in ihrer Migration und einen Eintrag
in der Freigabeliste in `db/security.test.mjs`, sonst schlägt der Rechtetest an.
