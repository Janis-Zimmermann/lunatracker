# ZyklusTracker

Mobile-first Zyklus-Tagebuch als React-/TypeScript-PWA mit Supabase.

## Entwicklung

1. `npm install`
2. `.env.example` nach `.env.local` kopieren und `VITE_SUPABASE_URL` sowie `VITE_SUPABASE_ANON_KEY` eintragen.
3. `npm run dev`

`.env.local` wird ignoriert und gehört nicht ins Repository. Die Tabellen `profiles`, `periods`, `daily_logs`, `contraception_methods` und `contraception_events` müssen mit den Feldnamen aus `src/lib/types.ts` vorhanden sein und RLS auf `user_id` anwenden.

Für die sichere Kontolöschung muss die Migration `supabase/migrations/20261215000000_delete_my_account.sql` auf das Supabase-Projekt angewendet werden. Die Funktion löscht ausschließlich das angemeldete Konto und dessen Daten.

## Build und Tests

- `npm run build`
- `npm test`

## Cloudflare Workers

`npm run build` erstellt die statischen Dateien in `dist`. `wrangler.jsonc` konfiguriert den Worker mit statischen Assets, SPA-Fallback und einem Cron alle 15 Minuten.

### Push-Erinnerungen einrichten

1. `supabase/migrations/push.sql` im SQL Editor des Supabase-Projekts ausführen. Die Migration erstellt Push-Abonnements und ein internes Versandprotokoll für die tägliche Deduplizierung. Sie aktualisiert außerdem die Kontolöschung, damit Push-Daten mitgelöscht werden.
2. VAPID-Schlüssel lokal erzeugen:

   ```sh
   npx --yes web-push generate-vapid-keys --json
   ```

   Die Ausgabe enthält `publicKey` und `privateKey`. Den privaten Schlüssel niemals in die App oder ins Repository eintragen.
3. Im Cloudflare-Projekt die folgenden **Secrets** hinterlegen (jeweils `npx wrangler secret put NAME` ausführen und den Wert auf Nachfrage einfügen):
   - `VAPID_PUBLIC_KEY` — der generierte öffentliche VAPID-Schlüssel
   - `VAPID_PRIVATE_KEY` — der generierte private VAPID-Schlüssel
   - `SUPABASE_URL` — Projekt-URL, z. B. `https://<projekt>.supabase.co`
   - `SUPABASE_SECRET_KEY` — der geheime Supabase-Server-Key (niemals `VITE_`-präfixieren oder im Frontend verwenden)
4. Unter Cloudflare Worker **Variables** `VAPID_SUBJECT` als normale Variable setzen, z. B. `mailto:support@example.com`. Das ist der Kontakt für Push-Dienste, kein Secret.
5. `npm run build` und `npx wrangler deploy` ausführen. Der Worker-Endpunkt und Cron werden durch `wrangler.jsonc` konfiguriert.

Push-Einrichtung ist nur auf der bereitgestellten HTTPS-Seite möglich. Auf iPhones muss ZyklusTracker aus iOS 16.4+ zuerst über „Zum Home-Bildschirm“ installiert und von dort geöffnet werden. Push ist eine Erinnerung und ersetzt keine Verhütungsmethode und kein medizinisches Produkt.
