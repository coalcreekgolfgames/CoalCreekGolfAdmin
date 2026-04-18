do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'stableford_hole_basis'
      and typnamespace = 'public'::regnamespace
  ) then
    create type public.stableford_hole_basis as enum (
      'gross',
      'net'
    );
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'stableford_handicap_status'
      and typnamespace = 'public'::regnamespace
  ) then
    create type public.stableford_handicap_status as enum (
      'not_applicable',
      'ready',
      'fallback_gross_pending_handicap'
    );
  end if;
end
$$;

alter table public.hole_scores
  add column if not exists stableford_points integer;

alter table public.hole_scores
  add column if not exists stableford_basis public.stableford_hole_basis;

alter table public.hole_scores
  add column if not exists stableford_result_label text;

alter table public.hole_scores
  add column if not exists stableford_net_strokes integer;

alter table public.hole_scores
  add column if not exists stableford_handicap_strokes integer;

alter table public.hole_scores
  add column if not exists stableford_handicap_status public.stableford_handicap_status;

alter table public.round_players
  add column if not exists stableford_total integer;

comment on column public.hole_scores.stableford_points is
  'Per-hole Stableford points captured from player scoring flow. Null for non-Stableford rounds or unsynced holes.';

comment on column public.hole_scores.stableford_basis is
  'Whether the Stableford hole result was computed from gross or net strokes.';

comment on column public.hole_scores.stableford_result_label is
  'Player-facing Stableford result label such as Birdie, Par, or Bogey or worse.';

comment on column public.hole_scores.stableford_net_strokes is
  'Net strokes used for Stableford hole scoring when available. May equal gross strokes during fallback scaffolding.';

comment on column public.hole_scores.stableford_handicap_strokes is
  'Handicap strokes applied to the hole for Stableford scoring when available.';

comment on column public.hole_scores.stableford_handicap_status is
  'Status of handicap support used during Stableford hole scoring.';

comment on column public.round_players.stableford_total is
  'Per-player round Stableford total, ready for future player sync and leaderboard rollups.';
