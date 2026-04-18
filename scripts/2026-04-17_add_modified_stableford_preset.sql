do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'tournament_stableford_modified_preset'
      and typnamespace = 'public'::regnamespace
  ) then
    create type public.tournament_stableford_modified_preset as enum (
      'club_default'
    );
  end if;
end
$$;

alter table public.tournaments
  add column if not exists stableford_modified_preset public.tournament_stableford_modified_preset;

update public.tournaments
set stableford_modified_preset = 'club_default'::public.tournament_stableford_modified_preset
where scoring_format = 'stableford'::public.tournament_scoring_format
  and stableford_mode = 'modified'::public.tournament_stableford_mode
  and stableford_modified_preset is null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournaments_modified_stableford_preset_required'
      and conrelid = 'public.tournaments'::regclass
  ) then
    alter table public.tournaments
      add constraint tournaments_modified_stableford_preset_required
      check (
        not (
          scoring_format = 'stableford'::public.tournament_scoring_format
          and stableford_mode = 'modified'::public.tournament_stableford_mode
          and stableford_modified_preset is null
        )
      );
  end if;
end
$$;
