# Coal Creek Admin

Coal Creek Admin is the web administration portal for Coal Creek Yardage Book. It is intended for tournament, round, player, and scoring management by authorized Coal Creek staff.

## Features

- Admin login backed by Supabase auth
- Server-side admin guard based on `profiles.is_admin`
- Dashboard counts for tournaments, pending rounds, and disputed rounds
- Tournament create, list, detail, player management, and live leaderboard views
- Round queue pages for pending and disputed workflows

## Environment

Copy `.env.local.example` to `.env.local` and provide:

```bash
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
```

Notes:
- Do not expose `SUPABASE_SERVICE_ROLE_KEY` to client code. This repo keeps it in server-only helpers and server actions.
- The app accepts `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` as the primary public key name.
- For compatibility with older local setups, server helpers also accept `NEXT_PUBLIC_SUPABASE_ANON_KEY` as a fallback alias.

## Local Development

```bash
npm install
npm run dev
```

## Admin Access

Create a normal auth user first, then mark that profile as admin in Supabase:

```sql
update public.profiles
set is_admin = true
where email = 'your-email@example.com';
```

Non-admin users are redirected away from protected routes. Admin pages call `requireAdmin()` server-side before rendering.

## Deployment

This app is intended for Next.js hosting such as Vercel.

- Add the same environment variables in your hosting provider.
- Ensure the Supabase project URL and publishable key match the production project.
- Keep the service-role key restricted to server environments only.
- There are no localhost-only URLs required for production runtime.

## Operational Notes

- Dashboard counts return `0` when an admin has no tournaments yet.
- Tournament-specific rounds and disputes pages are intentionally not exposed in the staff-facing navigation until those workflows are fully productized.
- RLS and Supabase backend policies remain the primary data protection layer beyond the app-level admin guard.
