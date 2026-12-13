# Planum — NFC Signed-Token-Spezifikation (AUFGEHOBEN)

> **Dieses Dokument ist am 05.09.2026 aufgehoben worden.**
> Maßgeblich ist ab sofort **`docs/nfc-architektur.md`**.

## Warum aufgehoben

Der hier ursprünglich spezifizierte Ansatz — ein HMAC-signierter Token mit Ablaufzeitpunkt (`exp`)
und Einmal-Nonce, geschrieben auf einen per Lock-Bit gesperrten NTAG213 — ist physikalisch nicht
umsetzbar:

- **`exp`:** Ein zur Fabrikationszeit gesetztes Ablaufdatum lässt sich auf einem gesperrten Chip nie
  erneuern. Der Sticker verlöre seine Gültigkeit zwischen Produktion und Endkunde.
- **Nonce:** Eine serverseitig nach Erstverwendung verbrannte Einmal-Nonce macht jeden zweiten Tap
  unmöglich. Der Sticker ist aber für tägliche Wiederverwendung gedacht.

Die Spezifikation beschrieb faktisch einen Magic-Link, wie er per E-Mail versendet wird, und wandte
ihn auf ein dauerhaft benutztes Produkt an.

Zudem widersprach sie der bereits erzeugten Encoding-CSV
(`docs/sticker-variants-d/druckdaten/planum-2026-07-07-nfc-encoding-samples.csv`), in der schlichte
`https://www.planumplants.de/p/{uuid}`-URLs stehen.

## Was stattdessen gilt

Statische, nicht erratbare Slot-UUID auf dem Chip; die gesamte Autorisierung serverseitig in Supabase
(RLS gegen `household_members`, RPCs `lookup_plant_uuid`, `join_household_via_slot`, Trigger
`plants_claim_slot`). Vollständige Begründung, Angriffsbild, Routing und Reihenfolge:
**`docs/nfc-architektur.md`**.

*Aufbewahrt zur Nachvollziehbarkeit der Entscheidungsgeschichte, nicht zur Anwendung.*
