create or replace view public.v_tournament_birdie_pot_eligible_holes as
with pars as (
  select *
  from (
    values
      (1, 4),
      (2, 4),
      (3, 3),
      (4, 5),
      (5, 4),
      (6, 4),
      (7, 3),
      (8, 5),
      (9, 4),
      (10, 4),
      (11, 5),
      (12, 3),
      (13, 4),
      (14, 4),
      (15, 4),
      (16, 3),
      (17, 5),
      (18, 4)
  ) as p(hole_number, par)
),
entered_players as (
  select
    ta.tournament_id,
    ta.id as tournament_add_on_id,
    ta.enabled as birdie_pot_enabled,
    ta.buy_in_amount,
    tae.id as tournament_add_on_entry_id,
    tae.tournament_player_id,
    tae.user_id
  from public.tournament_add_ons ta
  join public.tournament_add_on_entries tae
    on tae.tournament_add_on_id = ta.id
  join public.tournament_players tp
    on tp.id = tae.tournament_player_id
   and tp.tournament_id = ta.tournament_id
  where ta.add_on_type = 'birdie_pot'::public.tournament_add_on_type
    and ta.enabled = true
    and tae.is_active = true
    and tp.is_active = true
),
eligible_rounds as (
  select
    ep.tournament_id,
    ep.tournament_add_on_id,
    ep.birdie_pot_enabled,
    ep.buy_in_amount,
    ep.tournament_add_on_entry_id,
    ep.tournament_player_id,
    ep.user_id,
    t.name as tournament_name,
    r.id as round_id,
    r.round_date,
    r.submitted_at,
    r.status as round_status
  from entered_players ep
  join public.tournaments t
    on t.id = ep.tournament_id
  join public.rounds r
    on r.tournament_id = ep.tournament_id
  join public.round_players rp
    on rp.round_id = r.id
   and rp.user_id = ep.user_id
  where r.submitted_at is not null
    and (t.start_date is null or r.round_date >= t.start_date)
    and (t.end_date is null or r.round_date <= t.end_date)
),
scored_holes as (
  select
    er.tournament_id,
    er.tournament_name,
    er.tournament_add_on_id,
    er.birdie_pot_enabled,
    er.buy_in_amount,
    er.tournament_add_on_entry_id,
    er.tournament_player_id,
    er.user_id,
    er.round_id,
    er.round_date,
    er.submitted_at,
    er.round_status,
    hs.hole_number,
    hs.strokes,
    p.par,
    case
      when hs.strokes is not null and hs.strokes = p.par - 1 then true
      else false
    end as is_birdie
  from eligible_rounds er
  join public.hole_scores hs
    on hs.round_id = er.round_id
   and hs.user_id = er.user_id
  join pars p
    on p.hole_number = hs.hole_number
)
select
  sh.tournament_id,
  sh.tournament_name,
  sh.tournament_add_on_id,
  sh.birdie_pot_enabled,
  sh.buy_in_amount,
  sh.tournament_add_on_entry_id,
  sh.tournament_player_id,
  sh.user_id,
  sh.round_id,
  sh.round_date,
  sh.submitted_at,
  sh.round_status,
  sh.hole_number,
  sh.strokes,
  sh.par,
  sh.is_birdie
from scored_holes sh;

comment on view public.v_tournament_birdie_pot_eligible_holes is
  'Submitted tournament hole scores for active Birdie Pot entrants. Birdies are detected when a player''s actual hole strokes equal par minus one.';

create or replace view public.v_tournament_birdie_pot_results as
with add_on_base as (
  select
    t.id as tournament_id,
    t.name as tournament_name,
    coalesce(ta.enabled, false) as birdie_pot_enabled,
    ta.id as tournament_add_on_id,
    ta.buy_in_amount
  from public.tournaments t
  left join public.tournament_add_ons ta
    on ta.tournament_id = t.id
   and ta.add_on_type = 'birdie_pot'::public.tournament_add_on_type
),
entered_players as (
  select
    ab.tournament_id,
    ab.tournament_name,
    ab.birdie_pot_enabled,
    ab.tournament_add_on_id,
    ab.buy_in_amount,
    tp.id as tournament_player_id,
    tp.user_id,
    tae.id as tournament_add_on_entry_id
  from add_on_base ab
  join public.tournament_players tp
    on tp.tournament_id = ab.tournament_id
   and tp.is_active = true
  join public.tournament_add_on_entries tae
    on tae.tournament_add_on_id = ab.tournament_add_on_id
   and tae.tournament_player_id = tp.id
   and tae.is_active = true
),
birdie_counts as (
  select
    bh.tournament_id,
    bh.user_id,
    count(*) filter (where bh.is_birdie) as birdie_count
  from public.v_tournament_birdie_pot_eligible_holes bh
  group by bh.tournament_id, bh.user_id
)
select
  ep.tournament_id,
  ep.tournament_name,
  ep.birdie_pot_enabled,
  ep.tournament_add_on_id,
  ep.buy_in_amount,
  ep.tournament_player_id,
  ep.user_id,
  ep.tournament_add_on_entry_id,
  coalesce(bc.birdie_count, 0) as birdie_count,
  coalesce(bc.birdie_count, 0) > 0 as is_winner_group
from entered_players ep
left join birdie_counts bc
  on bc.tournament_id = ep.tournament_id
 and bc.user_id = ep.user_id;

comment on view public.v_tournament_birdie_pot_results is
  'Birdie Pot v1 entered-player results. Any active entrant with at least one submitted birdie is in the shared-pot winner group.';
