create table if not exists public.tournament_competitions (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  name text not null,
  description text,
  competition_key text not null,
  scoring_format text not null,
  competition_scope text not null,
  team_size integer,
  balls_to_count integer,
  holes_mode text not null default 'all_18',
  hole_start integer,
  hole_end integer,
  handicap_mode text not null default 'gross',
  handicap_allowance numeric,
  tiebreaker_mode text default 'none',
  points_mode text default 'none',
  purse_mode text default 'none',
  leaderboard_limit integer,
  config_json jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  updated_at timestamp with time zone not null default timezone('utc'::text, now())
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournament_competitions_hole_range_valid'
      and conrelid = 'public.tournament_competitions'::regclass
  ) then
    alter table public.tournament_competitions
      add constraint tournament_competitions_hole_range_valid
      check (
        (hole_start is null and hole_end is null)
        or (
          hole_start between 1 and 18
          and hole_end between 1 and 18
          and hole_start <= hole_end
        )
      );
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournament_competitions_team_size_nonnegative'
      and conrelid = 'public.tournament_competitions'::regclass
  ) then
    alter table public.tournament_competitions
      add constraint tournament_competitions_team_size_nonnegative
      check (team_size is null or team_size >= 1);
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournament_competitions_balls_to_count_nonnegative'
      and conrelid = 'public.tournament_competitions'::regclass
  ) then
    alter table public.tournament_competitions
      add constraint tournament_competitions_balls_to_count_nonnegative
      check (balls_to_count is null or balls_to_count >= 1);
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournament_competitions_leaderboard_limit_nonnegative'
      and conrelid = 'public.tournament_competitions'::regclass
  ) then
    alter table public.tournament_competitions
      add constraint tournament_competitions_leaderboard_limit_nonnegative
      check (leaderboard_limit is null or leaderboard_limit >= 1);
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournament_competitions_handicap_allowance_nonnegative'
      and conrelid = 'public.tournament_competitions'::regclass
  ) then
    alter table public.tournament_competitions
      add constraint tournament_competitions_handicap_allowance_nonnegative
      check (handicap_allowance is null or handicap_allowance >= 0);
  end if;
end
$$;

create index if not exists tournament_competitions_tournament_id_idx
  on public.tournament_competitions (tournament_id);

create index if not exists tournament_competitions_tournament_sort_order_idx
  on public.tournament_competitions (tournament_id, sort_order);

create index if not exists tournament_competitions_tournament_key_idx
  on public.tournament_competitions (tournament_id, competition_key);

alter table public.tournament_competitions enable row level security;

drop policy if exists "tournament_competitions_select_own_tournament" on public.tournament_competitions;
create policy "tournament_competitions_select_own_tournament"
on public.tournament_competitions
for select
using (
  exists (
    select 1
    from public.tournaments t
    where t.id = tournament_competitions.tournament_id
      and t.owner_user_id = auth.uid()
  )
);

drop policy if exists "tournament_competitions_insert_own_tournament" on public.tournament_competitions;
create policy "tournament_competitions_insert_own_tournament"
on public.tournament_competitions
for insert
with check (
  exists (
    select 1
    from public.tournaments t
    where t.id = tournament_competitions.tournament_id
      and t.owner_user_id = auth.uid()
  )
);

drop policy if exists "tournament_competitions_update_own_tournament" on public.tournament_competitions;
create policy "tournament_competitions_update_own_tournament"
on public.tournament_competitions
for update
using (
  exists (
    select 1
    from public.tournaments t
    where t.id = tournament_competitions.tournament_id
      and t.owner_user_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.tournaments t
    where t.id = tournament_competitions.tournament_id
      and t.owner_user_id = auth.uid()
  )
);

drop policy if exists "tournament_competitions_delete_own_tournament" on public.tournament_competitions;
create policy "tournament_competitions_delete_own_tournament"
on public.tournament_competitions
for delete
using (
  exists (
    select 1
    from public.tournaments t
    where t.id = tournament_competitions.tournament_id
      and t.owner_user_id = auth.uid()
  )
);

notify pgrst, 'reload schema';
