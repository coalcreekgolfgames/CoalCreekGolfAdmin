create table if not exists public.round_game_skins_holes (
  id uuid primary key default gen_random_uuid(),
  round_game_id uuid not null references public.round_games(id) on delete cascade,
  hole_number integer not null,
  winner_participant_id text null,
  winning_score integer null,
  is_push boolean not null default false,
  carryover_skin_count integer not null default 1,
  awarded_skin_count integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint round_game_skins_holes_hole_number_range check (hole_number between 1 and 18),
  constraint round_game_skins_holes_unique unique (round_game_id, hole_number),
  constraint round_game_skins_holes_winning_score_positive check (winning_score is null or winning_score > 0),
  constraint round_game_skins_holes_carryover_positive check (carryover_skin_count >= 1),
  constraint round_game_skins_holes_awarded_nonnegative check (awarded_skin_count >= 0),
  constraint round_game_skins_holes_push_award_consistency check (
    (is_push = true and winner_participant_id is null and awarded_skin_count = 0)
    or (is_push = false)
  ),
  constraint round_game_skins_holes_winner_fkey
    foreign key (round_game_id, winner_participant_id)
    references public.round_game_participants(round_game_id, participant_id)
    on delete cascade
);

create index if not exists round_game_skins_holes_round_game_id_idx
  on public.round_game_skins_holes(round_game_id);

comment on table public.round_game_skins_holes is
  'Per-hole gross Skins state for a regular round game, including push/carryover and the awarded skins count when a hole finally has a unique low score.';

create table if not exists public.round_game_skins_hole_scores (
  id uuid primary key default gen_random_uuid(),
  round_game_skins_hole_id uuid not null references public.round_game_skins_holes(id) on delete cascade,
  participant_id text not null,
  score integer not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint round_game_skins_hole_scores_participant_id_not_blank check (length(trim(participant_id)) > 0),
  constraint round_game_skins_hole_scores_score_positive check (score > 0),
  constraint round_game_skins_hole_scores_unique unique (round_game_skins_hole_id, participant_id)
);

create index if not exists round_game_skins_hole_scores_hole_id_idx
  on public.round_game_skins_hole_scores(round_game_skins_hole_id);

comment on table public.round_game_skins_hole_scores is
  'Per-hole gross scores for every participant in a Skins round. This exists because regular-round group hole scores are not yet persisted in a shared generic score table.';

drop trigger if exists set_round_game_skins_holes_updated_at on public.round_game_skins_holes;
create trigger set_round_game_skins_holes_updated_at
before update on public.round_game_skins_holes
for each row
execute function public.set_row_updated_at();

drop trigger if exists set_round_game_skins_hole_scores_updated_at on public.round_game_skins_hole_scores;
create trigger set_round_game_skins_hole_scores_updated_at
before update on public.round_game_skins_hole_scores
for each row
execute function public.set_row_updated_at();

create or replace view public.v_round_game_skins_live_standings as
with skins_games as (
  select
    rg.id as round_game_id,
    rg.round_id,
    rg.status,
    rg.created_by_user_id,
    rg.name,
    rg.buy_in_amount,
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

comment on view public.v_round_game_skins_live_standings is
  'Live and final gross Skins standings for a regular round, including skins won, total awarded skin count, and gross totals for display tie-break context.';

create or replace view public.v_round_game_skins_hole_history as
select
  rg.round_id,
  rg.id as round_game_id,
  rg.status,
  rg.created_by_user_id,
  rg.name,
  sh.id as round_game_skins_hole_id,
  sh.hole_number,
  sh.winner_participant_id,
  sh.winning_score,
  sh.is_push,
  sh.carryover_skin_count,
  sh.awarded_skin_count,
  winner_participant.display_name as winner_display_name,
  hs.participant_id,
  score_participant.user_id,
  score_participant.display_name as participant_display_name,
  score_participant.seat_order,
  hs.score
from public.round_games rg
join public.round_game_skins_holes sh
  on sh.round_game_id = rg.id
left join public.round_game_participants winner_participant
  on winner_participant.round_game_id = rg.id
 and winner_participant.participant_id = sh.winner_participant_id
left join public.round_game_skins_hole_scores hs
  on hs.round_game_skins_hole_id = sh.id
left join public.round_game_participants score_participant
  on score_participant.round_game_id = rg.id
 and score_participant.participant_id = hs.participant_id
where rg.game_type = 'skins';

comment on view public.v_round_game_skins_hole_history is
  'Skins hole-by-hole detail rows, including each participant gross score, whether the hole pushed, carryover count, winner, and the number of skins awarded on the hole.';
