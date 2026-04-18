create or replace view public.v_tournament_stableford_player_rounds as
with eligible_rounds as (
  select
    t.id as tournament_id,
    t.name as tournament_name,
    t.event_template,
    t.best_rounds_count,
    t.unlimited_rounds_allowed,
    r.id as round_id,
    r.round_date,
    r.submitted_at,
    r.status as round_status,
    rp.user_id,
    rp.stableford_total
  from public.tournaments t
  join public.rounds r
    on r.tournament_id = t.id
  join public.round_players rp
    on rp.round_id = r.id
  where t.scoring_format = 'stableford'::public.tournament_scoring_format
    and rp.user_id is not null
    and rp.stableford_total is not null
    and r.submitted_at is not null
    and (t.start_date is null or r.round_date >= t.start_date)
    and (t.end_date is null or r.round_date <= t.end_date)
),
ranked_rounds as (
  select
    er.*,
    row_number() over (
      partition by er.tournament_id, er.user_id
      order by
        er.stableford_total desc nulls last,
        er.round_date asc nulls last,
        er.submitted_at asc nulls last,
        er.round_id asc
    ) as stableford_counting_rank
  from eligible_rounds er
)
select
  rr.*,
  case
    when rr.best_rounds_count is null then true
    else rr.stableford_counting_rank <= rr.best_rounds_count
  end as counts_toward_standings
from ranked_rounds rr;

comment on view public.v_tournament_stableford_player_rounds is
  'Stableford-only submitted player-rounds within the tournament event window, with best-N counting rank per player.';

create or replace view public.v_tournament_stableford_standings as
with aggregated as (
  select
    pr.tournament_id,
    pr.user_id,
    max(pr.tournament_name) as tournament_name,
    max(pr.event_template) as event_template,
    max(pr.best_rounds_count) as best_rounds_count,
    max(pr.unlimited_rounds_allowed) as unlimited_rounds_allowed,
    count(*) as submitted_rounds_count,
    count(*) filter (where pr.counts_toward_standings) as counting_rounds_count,
    count(*) filter (where not pr.counts_toward_standings) as dropped_rounds_count,
    coalesce(sum(pr.stableford_total) filter (where pr.counts_toward_standings), 0) as stableford_points_total,
    max(pr.stableford_total) filter (where pr.counts_toward_standings) as best_counting_round_total
  from public.v_tournament_stableford_player_rounds pr
  group by pr.tournament_id, pr.user_id
),
identified as (
  select
    a.*,
    p.first_name,
    p.last_name,
    coalesce(
      nullif(trim(concat(coalesce(p.first_name, ''), ' ', coalesce(p.last_name, ''))), ''),
      'Player'
    ) as display_name
  from aggregated a
  left join public.profiles p
    on p.id = a.user_id
)
select
  i.*,
  row_number() over (
    partition by i.tournament_id
    order by
      i.stableford_points_total desc,
      i.best_counting_round_total desc nulls last,
      i.counting_rounds_count desc,
      i.display_name asc,
      i.user_id asc
  ) as overall_rank
from identified i;

comment on view public.v_tournament_stableford_standings is
  'Event-level Stableford standings ranked by the sum of each player''s counting rounds, using best_rounds_count when present.';

create or replace view public.v_tournament_stableford_hole_tallies as
with base_tallies as (
  select
    pr.tournament_id,
    pr.user_id,
    hs.hole_number,
    count(*) as all_rounds_count,
    coalesce(sum(hs.strokes), 0) as all_rounds_stroke_total,
    count(*) filter (where pr.counts_toward_standings) as counting_rounds_count,
    coalesce(sum(hs.strokes) filter (where pr.counts_toward_standings), 0) as counting_rounds_stroke_total
  from public.v_tournament_stableford_player_rounds pr
  join public.hole_scores hs
    on hs.round_id = pr.round_id
   and hs.user_id = pr.user_id
  group by
    pr.tournament_id,
    pr.user_id,
    hs.hole_number
)
select
  bt.tournament_id,
  bt.user_id,
  s.first_name,
  s.last_name,
  s.display_name,
  s.overall_rank,
  s.stableford_points_total,
  s.counting_rounds_count as standing_counting_rounds_count,
  bt.hole_number,
  bt.all_rounds_count,
  bt.all_rounds_stroke_total,
  bt.counting_rounds_count,
  bt.counting_rounds_stroke_total
from base_tallies bt
left join public.v_tournament_stableford_standings s
  on s.tournament_id = bt.tournament_id
 and s.user_id = bt.user_id;

comment on view public.v_tournament_stableford_hole_tallies is
  'Per-player Stableford hole stroke tallies across all submitted rounds and only the rounds currently counting toward best-N standings.';
