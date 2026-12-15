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

`npm run build` erstellt die statischen Dateien in `dist`. `wrangler.jsonc` konfiguriert diese als Worker Assets inklusive SPA-Fallback.
