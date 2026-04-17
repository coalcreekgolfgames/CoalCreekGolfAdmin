do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'tournament_event_template'
      and typnamespace = 'public'::regnamespace
  ) then
    create type public.tournament_event_template as enum (
      'standard_tournament',
      'mens_night',
      'ladies_night',
      'mixed_night',
      'league_night'
    );
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'tournament_start_mode'
      and typnamespace = 'public'::regnamespace
  ) then
    create type public.tournament_start_mode as enum (
      'sequential',
      'shotgun_start'
    );
  end if;
end
$$;

alter table public.tournaments
  add column if not exists event_template public.tournament_event_template;

alter table public.tournaments
  add column if not exists start_mode public.tournament_start_mode;

update public.tournaments
set event_template = coalesce(
  event_template,
  case
    when event_category in (
      'standard_tournament',
      'mens_night',
      'ladies_night',
      'mixed_night',
      'league_night'
    ) then event_category::public.tournament_event_template
    else 'standard_tournament'::public.tournament_event_template
  end
)
where event_template is null;

update public.tournaments
set start_mode = coalesce(start_mode, 'sequential'::public.tournament_start_mode)
where start_mode is null;

alter table public.tournaments
  alter column event_template set default 'standard_tournament'::public.tournament_event_template;

alter table public.tournaments
  alter column event_template set not null;

alter table public.tournaments
  alter column start_mode set default 'sequential'::public.tournament_start_mode;

alter table public.tournaments
  alter column start_mode set not null;

alter table public.tournament_teams
  add column if not exists starting_hole integer;

alter table public.tournament_pairings
  add column if not exists starting_hole integer;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournament_teams_starting_hole_range'
      and conrelid = 'public.tournament_teams'::regclass
  ) then
    alter table public.tournament_teams
      add constraint tournament_teams_starting_hole_range
      check (starting_hole is null or starting_hole between 1 and 18);
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournament_pairings_starting_hole_range'
      and conrelid = 'public.tournament_pairings'::regclass
  ) then
    alter table public.tournament_pairings
      add constraint tournament_pairings_starting_hole_range
      check (starting_hole is null or starting_hole between 1 and 18);
  end if;
end
$$;
