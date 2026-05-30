-- Participant-level scoring for standard casual group rounds.
--
-- Existing public.hole_scores is keyed by user_id and is still valid for solo
-- rounds, app-user totals, tournaments, and yardage/stat workflows. Standard
-- casual group rounds also need scores for guests and any participant that does
-- not have an app user row yet, so this table is tied to round_participants.

create table if not exists public.round_participant_hole_scores (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  round_participant_id uuid not null references public.round_participants(id) on delete cascade,
  hole_number integer not null,
  strokes integer not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint round_participant_hole_scores_hole_number_range check (hole_number between 1 and 18),
  constraint round_participant_hole_scores_strokes_positive check (strokes > 0),
  constraint round_participant_hole_scores_unique unique (round_id, round_participant_id, hole_number)
);

create index if not exists round_participant_hole_scores_round_id_idx
  on public.round_participant_hole_scores(round_id);

create index if not exists round_participant_hole_scores_participant_id_idx
  on public.round_participant_hole_scores(round_participant_id);

create unique index if not exists round_participant_hole_scores_retry_uidx
  on public.round_participant_hole_scores(round_id, round_participant_id, hole_number);

comment on table public.round_participant_hole_scores is
  'Per-hole gross scores for every standard casual group round participant, including guests. This complements user-keyed hole_scores instead of overloading it.';

comment on index public.round_participant_hole_scores_retry_uidx is
  'Supports idempotent Expo retry/upsert of standard group participant hole scores.';

drop trigger if exists set_round_participant_hole_scores_updated_at on public.round_participant_hole_scores;
create trigger set_round_participant_hole_scores_updated_at
before update on public.round_participant_hole_scores
for each row
execute function public.set_row_updated_at();

create or replace view public.v_standard_round_live_board as
with participant_totals as (
  select
    rp.id as round_participant_id,
    rp.round_id,
    count(rphs.id) as holes_completed,
    coalesce(sum(rphs.strokes), 0) as gross_total
  from public.round_participants rp
  left join public.round_participant_hole_scores rphs
    on rphs.round_participant_id = rp.id
   and rphs.round_id = rp.round_id
  group by rp.id, rp.round_id
)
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
  coalesce(pt.holes_completed, 0) as holes_completed,
  coalesce(pt.gross_total, 0) as gross_total,
  row_number() over (
    partition by r.id
    order by
      coalesce(pt.gross_total, 0) asc,
      coalesce(pt.holes_completed, 0) desc,
      rp.participant_order asc nulls last,
      rp.id asc
  ) as standing_rank
from public.rounds r
join public.round_participants rp
  on rp.round_id = r.id
left join participant_totals pt
  on pt.round_participant_id = rp.id
left join public.profiles p
  on p.id = rp.user_id
left join public.user_guest_profiles ugp
  on ugp.id = rp.guest_profile_id
where r.round_mode = 'casual_group'
  and not exists (
    select 1
    from public.round_games rg
    where rg.round_id = r.id
      and rg.game_type in ('bingo_bango_bongo', 'skins')
  );

comment on view public.v_standard_round_live_board is
  'Live standings for standard casual group rounds. Uses round_participant_hole_scores so guests and app users share one participant-level scoring model.';

create or replace view public.v_standard_round_hole_history as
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
  rphs.hole_number,
  rphs.strokes
from public.rounds r
join public.round_participants rp
  on rp.round_id = r.id
left join public.round_participant_hole_scores rphs
  on rphs.round_participant_id = rp.id
 and rphs.round_id = r.id
left join public.profiles p
  on p.id = rp.user_id
left join public.user_guest_profiles ugp
  on ugp.id = rp.guest_profile_id
where r.round_mode = 'casual_group'
  and not exists (
    select 1
    from public.round_games rg
    where rg.round_id = r.id
      and rg.game_type in ('bingo_bango_bongo', 'skins')
  );

comment on view public.v_standard_round_hole_history is
  'Participant hole-score history for standard casual group rounds, including guests.';

create or replace view public.v_regular_round_backend_history as
with player_totals as (
  select
    rp.round_id,
    count(*) as backend_player_count,
    coalesce(sum(rp.gross_total), 0) as backend_gross_total
  from public.round_players rp
  group by rp.round_id
),
hole_totals as (
  select
    scores.round_id,
    count(*) as backend_hole_score_count,
    count(distinct scores.hole_number) as backend_scored_hole_count
  from (
    select hs.round_id, hs.hole_number
    from public.hole_scores hs
    union all
    select rphs.round_id, rphs.hole_number
    from public.round_participant_hole_scores rphs
  ) scores
  group by scores.round_id
),
game_totals as (
  select
    rg.round_id,
    count(*) as backend_game_count,
    array_agg(rg.game_type order by rg.created_at, rg.id) as backend_game_types
  from public.round_games rg
  group by rg.round_id
)
select
  r.id as round_id,
  r.created_by_user_id,
  r.scoring_user_id,
  r.round_mode,
  r.status,
  r.round_date,
  r.course_name,
  r.player_count,
  r.submitted_at,
  r.updated_at,
  true as exists_in_backend,
  coalesce(pt.backend_player_count, 0) as backend_player_count,
  coalesce(ht.backend_hole_score_count, 0) as backend_hole_score_count,
  coalesce(ht.backend_scored_hole_count, 0) as backend_scored_hole_count,
  coalesce(pt.backend_gross_total, 0) as backend_gross_total,
  coalesce(gt.backend_game_count, 0) as backend_game_count,
  coalesce(gt.backend_game_types, array[]::text[]) as backend_game_types
from public.rounds r
left join player_totals pt
  on pt.round_id = r.id
left join hole_totals ht
  on ht.round_id = r.id
left join game_totals gt
  on gt.round_id = r.id
where r.round_mode is distinct from 'tournament';

comment on view public.v_regular_round_backend_history is
  'Backend existence/read-status surface for non-tournament Expo rounds. This intentionally does not expose Golf Canada posting state; Not posted belongs only to Golf Canada.';
