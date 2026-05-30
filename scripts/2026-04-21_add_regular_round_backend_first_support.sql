-- Backend-first support for Expo regular rounds.
--
-- Expo standard solo/group rounds upsert into these tables using the listed
-- conflict targets. Keep the targets explicit in the schema so retry/resume
-- sync can be idempotent for non-tournament rounds as well as tournament rounds.

create unique index if not exists round_players_round_id_user_id_uidx
  on public.round_players(round_id, user_id);

create unique index if not exists hole_scores_round_id_user_id_hole_number_uidx
  on public.hole_scores(round_id, user_id, hole_number);

create unique index if not exists round_yardage_stats_round_id_user_id_uidx
  on public.round_yardage_stats(round_id, user_id);

create unique index if not exists round_yardage_answers_round_user_hole_question_uidx
  on public.round_yardage_answers(round_id, user_id, hole_number, question_key);

comment on index public.round_players_round_id_user_id_uidx is
  'Supports idempotent Expo regular and tournament round player total upserts.';

comment on index public.hole_scores_round_id_user_id_hole_number_uidx is
  'Supports idempotent Expo hole score sync and retry by round, player, and hole.';

comment on index public.round_yardage_stats_round_id_user_id_uidx is
  'Supports idempotent Expo final yardage stats sync and retry by round and player.';

comment on index public.round_yardage_answers_round_user_hole_question_uidx is
  'Supports idempotent Expo final yardage answer sync and retry by round, player, hole, and question.';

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
    hs.round_id,
    count(*) as backend_hole_score_count,
    count(distinct hs.hole_number) as backend_scored_hole_count
  from public.hole_scores hs
  group by hs.round_id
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
