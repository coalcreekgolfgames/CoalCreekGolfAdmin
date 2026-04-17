# Golf Tournament Admin Starter

This is the first working admin portal slice for the golf platform.

Included:
- Supabase SSR setup
- Admin login
- Admin guard
- Dashboard
- Tournaments list
- Create tournament
- Tournament detail
- Placeholder pages for players, rounds, and disputes

## 1. Install

```bash
npm install
```

## 2. Env file

Copy `.env.local.example` to `.env.local`.

## 3. Run

```bash
npm run dev
```

## 4. Create an admin user

Create a normal auth user first, then run this in Supabase SQL Editor:

```sql
update public.profiles
set is_admin = true
where email = 'your-email@example.com';
```

## Notes
- This project assumes you already ran the full Supabase schema.
- Non-admin users will be redirected away from protected pages.
- The `players`, `rounds`, and `disputes` pages are included as placeholders.
