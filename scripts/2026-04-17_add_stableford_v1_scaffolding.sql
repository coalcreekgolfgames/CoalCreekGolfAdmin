do $$
begin
  if exists (
    select 1
    from pg_type
    where typname = 'tournament_event_template'
      and typnamespace = 'public'::regnamespace
  ) and not exists (
    select 1
    from pg_enum
    where enumtypid = 'public.tournament_event_template'::regtype
      and enumlabel = 'stableford_7_day'
  ) then
    alter type public.tournament_event_template add value 'stableford_7_day';
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'tournament_scoring_format'
      and typnamespace = 'public'::regnamespace
  ) then
    create type public.tournament_scoring_format as enum (
      'stroke_play',
      'stableford'
    );
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'tournament_stableford_mode'
      and typnamespace = 'public'::regnamespace
  ) then
    create type public.tournament_stableford_mode as enum (
      'standard',
      'net',
      'modified'
    );
  end if;
end
$$;

do $$
begin
  if exists (
    select 1
    from pg_type
    where typname = 'tournament_stableford_mode'
      and typnamespace = 'public'::regnamespace
  ) and not exists (
    select 1
    from pg_enum
    where enumtypid = 'public.tournament_stableford_mode'::regtype
      and enumlabel = 'net'
  ) then
    alter type public.tournament_stableford_mode add value 'net' before 'modified';
  end if;
end
$$;

alter table public.tournaments
  add column if not exists scoring_format public.tournament_scoring_format;

alter table public.tournaments
  add column if not exists stableford_mode public.tournament_stableford_mode;

alter table public.tournaments
  add column if not exists handicap_enabled boolean;

alter table public.tournaments
  add column if not exists hole_count integer;

alter table public.tournaments
  add column if not exists unlimited_rounds_allowed boolean;

alter table public.tournaments
  add column if not exists best_rounds_count integer;

update public.tournaments
set scoring_format = coalesce(scoring_format, 'stroke_play'::public.tournament_scoring_format)
where scoring_format is null;

update public.tournaments
set stableford_mode = coalesce(stableford_mode, 'standard'::public.tournament_stableford_mode)
where stableford_mode is null;

update public.tournaments
set handicap_enabled = coalesce(handicap_enabled, false)
where handicap_enabled is null;

update public.tournaments
set hole_count = coalesce(hole_count, 18)
where hole_count is null;

update public.tournaments
set unlimited_rounds_allowed = coalesce(unlimited_rounds_allowed, false)
where unlimited_rounds_allowed is null;

alter table public.tournaments
  alter column scoring_format set default 'stroke_play'::public.tournament_scoring_format;

alter table public.tournaments
  alter column scoring_format set not null;

alter table public.tournaments
  alter column stableford_mode set default 'standard'::public.tournament_stableford_mode;

alter table public.tournaments
  alter column stableford_mode set not null;

alter table public.tournaments
  alter column handicap_enabled set default false;

alter table public.tournaments
  alter column handicap_enabled set not null;

alter table public.tournaments
  alter column hole_count set default 18;

alter table public.tournaments
  alter column hole_count set not null;

alter table public.tournaments
  alter column unlimited_rounds_allowed set default false;

alter table public.tournaments
  alter column unlimited_rounds_allowed set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournaments_hole_count_range'
      and conrelid = 'public.tournaments'::regclass
  ) then
    alter table public.tournaments
      add constraint tournaments_hole_count_range
      check (hole_count between 1 and 18);
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournaments_best_rounds_count_positive'
      and conrelid = 'public.tournaments'::regclass
  ) then
    alter table public.tournaments
      add constraint tournaments_best_rounds_count_positive
      check (best_rounds_count is null or best_rounds_count >= 1);
  end if;
end
$$;

create table if not exists public.tournament_special_hole_rules (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  hole_number integer not null,
  must_hole_out boolean not null default false,
  track_stroke_tally boolean not null default false,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  updated_at timestamp with time zone not null default timezone('utc'::text, now())
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournament_special_hole_rules_tournament_hole_unique'
      and conrelid = 'public.tournament_special_hole_rules'::regclass
  ) then
    alter table public.tournament_special_hole_rules
      add constraint tournament_special_hole_rules_tournament_hole_unique
      unique (tournament_id, hole_number);
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournament_special_hole_rules_hole_number_range'
      and conrelid = 'public.tournament_special_hole_rules'::regclass
  ) then
    alter table public.tournament_special_hole_rules
      add constraint tournament_special_hole_rules_hole_number_range
      check (hole_number between 1 and 18);
  end if;
end
$$;
