alter table public.round_games
  add column if not exists buy_in_cents integer null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'round_games_buy_in_cents_nonnegative'
  ) then
    alter table public.round_games
      add constraint round_games_buy_in_cents_nonnegative
      check (buy_in_cents is null or buy_in_cents >= 0);
  end if;
end $$;

comment on column public.round_games.buy_in_cents is
  'Optional generic buy-in amount in cents for regular-round games such as Skins, Nassau, or Wolf.';

create or replace view public.v_round_game_bbb_live_standings as
with bbb_games as (
  select
    rg.id as round_game_id,
    rg.round_id,
    rg.status,
    rg.created_by_user_id,
    rg.name,
    rg.buy_in_amount,
    rg.buy_in_cents,
    rg.config_json
  from public.round_games rg
  where rg.game_type = 'bingo_bango_bongo'
),
score_totals as (
  select
    bh.round_game_id,
    hs.participant_id,
    sum(hs.score) as stroke_total
  from public.round_game_bbb_holes bh
  join public.round_game_bbb_hole_scores hs
    on hs.round_game_bbb_hole_id = bh.id
  group by bh.round_game_id, hs.participant_id
),
point_totals as (
  select
    bh.round_game_id,
    gp.participant_id,
    count(*) filter (where bh.bingo_winner_participant_id = gp.participant_id) as bingo_count,
    count(*) filter (where bh.bango_winner_participant_id = gp.participant_id) as bango_count,
    count(*) filter (where bh.bongo_winner_participant_id = gp.participant_id) as bongo_count
  from public.round_game_bbb_holes bh
  join public.round_game_participants gp
    on gp.round_game_id = bh.round_game_id
  group by bh.round_game_id, gp.participant_id
)
select
  bg.round_game_id,
  bg.round_id,
  bg.status,
  bg.created_by_user_id,
  bg.name,
  bg.buy_in_amount,
  bg.buy_in_cents,
  bg.config_json,
  gp.id as round_game_participant_id,
  gp.participant_id,
  gp.user_id,
  gp.display_name,
  gp.seat_order,
  gp.is_active,
  coalesce(pt.bingo_count, 0) as bingo_count,
  coalesce(pt.bango_count, 0) as bango_count,
  coalesce(pt.bongo_count, 0) as bongo_count,
  coalesce(pt.bingo_count, 0) + coalesce(pt.bango_count, 0) + coalesce(pt.bongo_count, 0) as total_bbb_points,
  coalesce(st.stroke_total, 0) as stroke_total,
  row_number() over (
    partition by bg.round_game_id
    order by
      (coalesce(pt.bingo_count, 0) + coalesce(pt.bango_count, 0) + coalesce(pt.bongo_count, 0)) desc,
      coalesce(st.stroke_total, 0) asc,
      gp.seat_order asc nulls last,
      gp.display_name asc,
      gp.participant_id asc
  ) as standing_rank
from bbb_games bg
join public.round_game_participants gp
  on gp.round_game_id = bg.round_game_id
 and gp.is_active = true
left join point_totals pt
  on pt.round_game_id = gp.round_game_id
 and pt.participant_id = gp.participant_id
left join score_totals st
  on st.round_game_id = gp.round_game_id
 and st.participant_id = gp.participant_id;

create or replace view public.v_round_game_skins_live_standings as
with skins_games as (
  select
    rg.id as round_game_id,
    rg.round_id,
    rg.status,
    rg.created_by_user_id,
    rg.name,
    rg.buy_in_amount,
    rg.buy_in_cents,
    rg.config_json
  from public.round_games rg
  where rg.game_type = 'skins'
),
score_totals as (
  select
    sh.round_game_id,
    hs.participant_id,
    sum(hs.score) as gross_total
  from public.round_game_skins_holes sh
  join public.round_game_skins_hole_scores hs
    on hs.round_game_skins_hole_id = sh.id
  group by sh.round_game_id, hs.participant_id
),
skins_totals as (
  select
    sh.round_game_id,
    sh.winner_participant_id as participant_id,
    count(*) filter (where sh.winner_participant_id is not null and sh.awarded_skin_count > 0) as holes_won,
    sum(sh.awarded_skin_count) filter (where sh.winner_participant_id is not null) as total_skin_count_won
  from public.round_game_skins_holes sh
  group by sh.round_game_id, sh.winner_participant_id
)
select
  sg.round_game_id,
  sg.round_id,
  sg.status,
  sg.created_by_user_id,
  sg.name,
  sg.buy_in_amount,
  sg.buy_in_cents,
  sg.config_json,
  gp.id as round_game_participant_id,
  gp.participant_id,
  gp.user_id,
  gp.display_name,
  gp.seat_order,
  gp.is_active,
  coalesce(st.holes_won, 0) as skins_won,
  coalesce(st.total_skin_count_won, 0) as total_skin_count_won,
  coalesce(sc.gross_total, 0) as gross_total,
  row_number() over (
    partition by sg.round_game_id
    order by
      coalesce(st.total_skin_count_won, 0) desc,
      coalesce(st.holes_won, 0) desc,
      coalesce(sc.gross_total, 0) asc,
      gp.seat_order asc nulls last,
      gp.display_name asc,
      gp.participant_id asc
  ) as standing_rank
from skins_games sg
join public.round_game_participants gp
  on gp.round_game_id = sg.round_game_id
 and gp.is_active = true
left join skins_totals st
  on st.round_game_id = gp.round_game_id
 and st.participant_id = gp.participant_id
left join score_totals sc
  on sc.round_game_id = gp.round_game_id
 and sc.participant_id = gp.participant_id;
