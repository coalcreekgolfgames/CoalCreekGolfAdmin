alter table if exists public.tournament_players
  alter column user_id drop not null;

alter table if exists public.tournament_players
  add column if not exists display_name text,
  add column if not exists guest_name text,
  add column if not exists email text,
  add column if not exists handicap numeric,
  add column if not exists flight text,
  add column if not exists member_status text,
  add column if not exists phone_number text,
  add column if not exists notes text,
  add column if not exists claimed_at timestamptz,
  add column if not exists claimed_by_user_id uuid references public.profiles(id) on delete set null;

notify pgrst, 'reload schema';
