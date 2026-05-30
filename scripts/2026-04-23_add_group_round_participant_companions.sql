-- Shared participant companion support for regular group rounds.
--
-- One scorekeeper-owned official round remains the source of truth. These
-- tables let other registered round participants choose a companion mode,
-- enter cross-card scores, and keep their own hole stats without writing to
-- the official score tables used by standard groups, BBB, Skins, or future
-- regular group games.

do $$
begin
  if not exists (
    select 1
    from pg_proc
    where proname = 'set_row_updated_at'
      and pronamespace = 'public'::regnamespace
  ) then
    create function public.set_row_updated_at()
    returns trigger
    language plpgsql
    as $fn$
    begin
      new.updated_at = timezone('utc', now());
      return new;
    end;
    $fn$;
  end if;
end
$$;

create table if not exists public.round_participant_companions (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  round_participant_id uuid not null references public.round_participants(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  wants_score_entry boolean not null default false,
  wants_stats_entry boolean not null default false,
  watch_only boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint round_participant_companions_mode_consistent check (
    watch_only = (not wants_score_entry and not wants_stats_entry)
  ),
  constraint round_participant_companions_round_user_unique unique (round_id, user_id),
  constraint round_participant_companions_participant_unique unique (round_participant_id)
);

create table if not exists public.round_participant_cross_card_scores (
  id uuid primary key default gen_random_uuid(),
  companion_id uuid not null references public.round_participant_companions(id) on delete cascade,
  round_id uuid not null references public.rounds(id) on delete cascade,
  round_participant_id uuid not null references public.round_participants(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  hole_number integer not null,
  strokes integer not null,
  notes text null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint round_participant_cross_card_scores_hole_range check (hole_number between 1 and 18),
  constraint round_participant_cross_card_scores_strokes_positive check (strokes > 0),
  constraint round_participant_cross_card_scores_notes_not_blank check (
    notes is null or length(trim(notes)) > 0
  ),
  constraint round_participant_cross_card_scores_companion_hole_unique unique (companion_id, hole_number),
  constraint round_participant_cross_card_scores_round_participant_hole_unique unique (round_id, round_participant_id, hole_number)
);

create table if not exists public.round_participant_hole_stats (
  id uuid primary key default gen_random_uuid(),
  companion_id uuid not null references public.round_participant_companions(id) on delete cascade,
  round_id uuid not null references public.rounds(id) on delete cascade,
  round_participant_id uuid not null references public.round_participants(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  hole_number integer not null,
  fairway_hit boolean null,
  green_in_regulation boolean null,
  putts integer null,
  penalties integer null,
  sand_shots integer null,
  up_and_down_attempted boolean null,
  up_and_down_success boolean null,
  stat_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint round_participant_hole_stats_hole_range check (hole_number between 1 and 18),
  constraint round_participant_hole_stats_putts_nonnegative check (putts is null or putts >= 0),
  constraint round_participant_hole_stats_penalties_nonnegative check (penalties is null or penalties >= 0),
  constraint round_participant_hole_stats_sand_shots_nonnegative check (sand_shots is null or sand_shots >= 0),
  constraint round_participant_hole_stats_stat_json_object check (jsonb_typeof(stat_json) = 'object'),
  constraint round_participant_hole_stats_companion_hole_unique unique (companion_id, hole_number),
  constraint round_participant_hole_stats_round_participant_hole_unique unique (round_id, round_participant_id, hole_number)
);

create index if not exists round_participant_companions_round_id_idx
  on public.round_participant_companions(round_id);

create index if not exists round_participant_companions_user_id_idx
  on public.round_participant_companions(user_id);

create index if not exists round_participant_companions_round_participant_idx
  on public.round_participant_companions(round_participant_id);

create index if not exists round_participant_cross_card_scores_round_id_idx
  on public.round_participant_cross_card_scores(round_id);

create index if not exists round_participant_cross_card_scores_user_round_idx
  on public.round_participant_cross_card_scores(user_id, round_id);

create index if not exists round_participant_cross_card_scores_participant_idx
  on public.round_participant_cross_card_scores(round_participant_id);

create index if not exists round_participant_hole_stats_round_id_idx
  on public.round_participant_hole_stats(round_id);

create index if not exists round_participant_hole_stats_user_round_idx
  on public.round_participant_hole_stats(user_id, round_id);

create index if not exists round_participant_hole_stats_participant_idx
  on public.round_participant_hole_stats(round_participant_id);

comment on table public.round_participant_companions is
  'Per-user companion mode selection for registered non-scorekeeper participants in regular group rounds. Official scorekeeper data remains the live source of truth.';

comment on table public.round_participant_cross_card_scores is
  'Participant-entered cross-card gross scores by hole. These are separate from official scorekeeper scores and are used for later comparison/verification.';

comment on table public.round_participant_hole_stats is
  'Participant-owned per-hole stat entries attached to that user''s round_participants row, independent from official scorekeeper scoring.';

comment on index public.round_participant_companions_round_user_unique is
  'Retry-safe companion mode upsert target: one companion selection per registered user per round.';

comment on index public.round_participant_cross_card_scores_companion_hole_unique is
  'Retry-safe cross-card score upsert target by companion and hole.';

comment on index public.round_participant_hole_stats_companion_hole_unique is
  'Retry-safe participant stat upsert target by companion and hole.';

create or replace function public.is_regular_group_round(p_round_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select
        r.round_mode is distinct from 'tournament'
        and greatest(
          coalesce(r.player_count, 0),
          coalesce(pt.participant_count, 0)
        ) > 1
      from public.rounds r
      left join lateral (
        select count(*) as participant_count
        from public.round_participants rp
        where rp.round_id = r.id
      ) pt on true
      where r.id = p_round_id
    ),
    false
  );
$$;

comment on function public.is_regular_group_round(uuid) is
  'Returns true for deployed regular live group rounds: non-tournament rounds with multiplayer seating, regardless of rounds.round_mode being stored as solo.';

create or replace function public.validate_round_participant_companion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  participant_record record;
begin
  select
    rp.round_id,
    rp.user_id,
    rp.is_scorer,
    r.round_mode
  into participant_record
  from public.round_participants rp
  join public.rounds r
    on r.id = rp.round_id
  where rp.id = new.round_participant_id;

  if not found then
    raise exception 'Round participant not found for companion.';
  end if;

  if participant_record.round_id <> new.round_id then
    raise exception 'Companion round_id must match round participant round_id.';
  end if;

  if participant_record.user_id is null or participant_record.user_id <> new.user_id then
    raise exception 'Companion user_id must match the app-user round participant.';
  end if;

  if coalesce(participant_record.is_scorer, false) then
    raise exception 'Scorekeeper participants do not need companion rows.';
  end if;

  if not public.is_regular_group_round(participant_record.round_id) then
    raise exception 'Participant companions are only supported for regular group rounds.';
  end if;

  return new;
end;
$$;

create or replace function public.validate_round_participant_companion_child()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  companion_record record;
begin
  select
    rpc.round_id,
    rpc.round_participant_id,
    rpc.user_id,
    rpc.wants_score_entry,
    rpc.wants_stats_entry
  into companion_record
  from public.round_participant_companions rpc
  where rpc.id = new.companion_id;

  if not found then
    raise exception 'Companion row not found.';
  end if;

  if new.round_id <> companion_record.round_id
    or new.round_participant_id <> companion_record.round_participant_id
    or new.user_id <> companion_record.user_id then
    raise exception 'Companion child row must match companion round, participant, and user.';
  end if;

  if tg_table_name = 'round_participant_cross_card_scores'
    and not companion_record.wants_score_entry then
    raise exception 'Companion has not enabled score entry.';
  end if;

  if tg_table_name = 'round_participant_hole_stats'
    and not companion_record.wants_stats_entry then
    raise exception 'Companion has not enabled stats entry.';
  end if;

  return new;
end;
$$;

drop trigger if exists validate_round_participant_companions on public.round_participant_companions;
create trigger validate_round_participant_companions
before insert or update on public.round_participant_companions
for each row
execute function public.validate_round_participant_companion();

drop trigger if exists set_round_participant_companions_updated_at on public.round_participant_companions;
create trigger set_round_participant_companions_updated_at
before update on public.round_participant_companions
for each row
execute function public.set_row_updated_at();

drop trigger if exists validate_round_participant_cross_card_scores on public.round_participant_cross_card_scores;
create trigger validate_round_participant_cross_card_scores
before insert or update on public.round_participant_cross_card_scores
for each row
execute function public.validate_round_participant_companion_child();

drop trigger if exists set_round_participant_cross_card_scores_updated_at on public.round_participant_cross_card_scores;
create trigger set_round_participant_cross_card_scores_updated_at
before update on public.round_participant_cross_card_scores
for each row
execute function public.set_row_updated_at();

drop trigger if exists validate_round_participant_hole_stats on public.round_participant_hole_stats;
create trigger validate_round_participant_hole_stats
before insert or update on public.round_participant_hole_stats
for each row
execute function public.validate_round_participant_companion_child();

drop trigger if exists set_round_participant_hole_stats_updated_at on public.round_participant_hole_stats;
create trigger set_round_participant_hole_stats_updated_at
before update on public.round_participant_hole_stats
for each row
execute function public.set_row_updated_at();

create or replace view public.v_group_round_participant_companion_access
as
select
  r.id as round_id,
  r.created_by_user_id,
  r.scoring_user_id,
  r.round_date,
  r.course_name,
  r.status,
  rp.id as round_participant_id,
  rp.user_id,
  rp.guest_profile_id,
  coalesce(
    nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
    nullif(trim(concat_ws(' ', ugp.first_name, ugp.last_name)), ''),
    nullif(trim(concat_ws(' ', rp.guest_first_name, rp.guest_last_name)), ''),
    'Player'
  ) as display_name,
  rp.participant_order,
  rp.is_scorer,
  rpc.id as companion_id,
  coalesce(rpc.wants_score_entry, false) as wants_score_entry,
  coalesce(rpc.wants_stats_entry, false) as wants_stats_entry,
  coalesce(rpc.watch_only, true) as watch_only,
  rpc.created_at as companion_created_at,
  rpc.updated_at as companion_updated_at
from public.rounds r
join public.round_participants rp
  on rp.round_id = r.id
left join public.round_participant_companions rpc
  on rpc.round_participant_id = rp.id
left join public.profiles p
  on p.id = rp.user_id
left join public.user_guest_profiles ugp
  on ugp.id = rp.guest_profile_id
where public.is_regular_group_round(r.id)
  and (
    auth.uid() = rp.user_id
    or auth.role() = 'service_role'
  )
  and rp.user_id is not null;

create or replace view public.v_group_round_participant_cross_card_scores
with (security_invoker = true)
as
with official_scores as (
  select
    hs.round_id,
    hs.user_id,
    hs.hole_number,
    hs.strokes as official_strokes,
    'standard'::text as official_score_source
  from public.hole_scores hs
  where hs.user_id is not null

  union all

  select
    rg.round_id,
    rgp.user_id,
    bbb_hole.hole_number,
    bbb_score.score as official_strokes,
    'bingo_bango_bongo'::text as official_score_source
  from public.round_games rg
  join public.round_game_participants rgp
    on rgp.round_game_id = rg.id
  join public.round_game_bbb_holes bbb_hole
    on bbb_hole.round_game_id = rg.id
  join public.round_game_bbb_hole_scores bbb_score
    on bbb_score.round_game_bbb_hole_id = bbb_hole.id
   and bbb_score.participant_id = rgp.participant_id
  where rg.game_type = 'bingo_bango_bongo'
    and rgp.user_id is not null

  union all

  select
    rg.round_id,
    rgp.user_id,
    skins_hole.hole_number,
    skins_score.score as official_strokes,
    'skins'::text as official_score_source
  from public.round_games rg
  join public.round_game_participants rgp
    on rgp.round_game_id = rg.id
  join public.round_game_skins_holes skins_hole
    on skins_hole.round_game_id = rg.id
  join public.round_game_skins_hole_scores skins_score
    on skins_score.round_game_skins_hole_id = skins_hole.id
   and skins_score.participant_id = rgp.participant_id
  where rg.game_type = 'skins'
    and rgp.user_id is not null
)
select
  rpcs.id,
  rpcs.companion_id,
  rpcs.round_id,
  rpcs.round_participant_id,
  rpcs.user_id,
  rpcs.hole_number,
  rpcs.strokes,
  os.official_strokes,
  os.official_score_source,
  case
    when os.official_strokes is null then null
    else rpcs.strokes - os.official_strokes
  end as score_delta,
  rpcs.notes,
  rpcs.created_at,
  rpcs.updated_at
from public.round_participant_cross_card_scores rpcs
left join official_scores os
  on os.round_id = rpcs.round_id
 and os.user_id = rpcs.user_id
 and os.hole_number = rpcs.hole_number;

create or replace view public.v_group_round_participant_hole_stats
with (security_invoker = true)
as
select
  rphs.id,
  rphs.companion_id,
  rphs.round_id,
  rphs.round_participant_id,
  rphs.user_id,
  rphs.hole_number,
  rphs.fairway_hit,
  rphs.green_in_regulation,
  rphs.putts,
  rphs.penalties,
  rphs.sand_shots,
  rphs.up_and_down_attempted,
  rphs.up_and_down_success,
  rphs.stat_json,
  rphs.created_at,
  rphs.updated_at
from public.round_participant_hole_stats rphs;

comment on view public.v_group_round_participant_companion_access is
  'Shared read surface for Expo to determine whether the current signed-in user is a registered group-round participant and to load only that user''s companion mode row.';

comment on view public.v_group_round_participant_cross_card_scores is
  'Shared cross-card score read surface for group-round participants, including later comparison against official scorekeeper scores where available.';

comment on view public.v_group_round_participant_hole_stats is
  'Shared participant-owned hole stats read surface for regular group rounds.';

alter table public.round_participant_companions enable row level security;
alter table public.round_participant_cross_card_scores enable row level security;
alter table public.round_participant_hole_stats enable row level security;

drop policy if exists "round_participant_companions_select_own_or_scorekeeper" on public.round_participant_companions;
create policy "round_participant_companions_select_own_or_scorekeeper"
on public.round_participant_companions
for select
to authenticated
using (
  user_id = auth.uid()
  or exists (
    select 1
    from public.rounds r
    where r.id = round_participant_companions.round_id
      and (r.created_by_user_id = auth.uid() or r.scoring_user_id = auth.uid())
  )
);

drop policy if exists "round_participant_companions_insert_own" on public.round_participant_companions;
create policy "round_participant_companions_insert_own"
on public.round_participant_companions
for insert
to authenticated
with check (user_id = auth.uid());

drop policy if exists "round_participant_companions_update_own" on public.round_participant_companions;
create policy "round_participant_companions_update_own"
on public.round_participant_companions
for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "round_participant_companions_delete_own" on public.round_participant_companions;
create policy "round_participant_companions_delete_own"
on public.round_participant_companions
for delete
to authenticated
using (user_id = auth.uid());

drop policy if exists "round_participant_cross_card_scores_select_own_or_scorekeeper" on public.round_participant_cross_card_scores;
create policy "round_participant_cross_card_scores_select_own_or_scorekeeper"
on public.round_participant_cross_card_scores
for select
to authenticated
using (
  user_id = auth.uid()
  or exists (
    select 1
    from public.rounds r
    where r.id = round_participant_cross_card_scores.round_id
      and (r.created_by_user_id = auth.uid() or r.scoring_user_id = auth.uid())
  )
);

drop policy if exists "round_participant_cross_card_scores_insert_own" on public.round_participant_cross_card_scores;
create policy "round_participant_cross_card_scores_insert_own"
on public.round_participant_cross_card_scores
for insert
to authenticated
with check (user_id = auth.uid());

drop policy if exists "round_participant_cross_card_scores_update_own" on public.round_participant_cross_card_scores;
create policy "round_participant_cross_card_scores_update_own"
on public.round_participant_cross_card_scores
for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "round_participant_cross_card_scores_delete_own" on public.round_participant_cross_card_scores;
create policy "round_participant_cross_card_scores_delete_own"
on public.round_participant_cross_card_scores
for delete
to authenticated
using (user_id = auth.uid());

drop policy if exists "round_participant_hole_stats_select_own_or_scorekeeper" on public.round_participant_hole_stats;
create policy "round_participant_hole_stats_select_own_or_scorekeeper"
on public.round_participant_hole_stats
for select
to authenticated
using (
  user_id = auth.uid()
  or exists (
    select 1
    from public.rounds r
    where r.id = round_participant_hole_stats.round_id
      and (r.created_by_user_id = auth.uid() or r.scoring_user_id = auth.uid())
  )
);

drop policy if exists "round_participant_hole_stats_insert_own" on public.round_participant_hole_stats;
create policy "round_participant_hole_stats_insert_own"
on public.round_participant_hole_stats
for insert
to authenticated
with check (user_id = auth.uid());

drop policy if exists "round_participant_hole_stats_update_own" on public.round_participant_hole_stats;
create policy "round_participant_hole_stats_update_own"
on public.round_participant_hole_stats
for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "round_participant_hole_stats_delete_own" on public.round_participant_hole_stats;
create policy "round_participant_hole_stats_delete_own"
on public.round_participant_hole_stats
for delete
to authenticated
using (user_id = auth.uid());
