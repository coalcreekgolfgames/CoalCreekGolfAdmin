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

create table if not exists public.round_games (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  game_type text not null,
  status text not null default 'active',
  created_by_user_id uuid not null,
  name text null,
  buy_in_amount numeric(10,2) null,
  config_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint round_games_game_type_not_blank check (length(trim(game_type)) > 0),
  constraint round_games_status_not_blank check (length(trim(status)) > 0),
  constraint round_games_buy_in_amount_nonnegative check (buy_in_amount is null or buy_in_amount >= 0)
);

create index if not exists round_games_round_id_idx
  on public.round_games(round_id);

create index if not exists round_games_round_id_game_type_idx
  on public.round_games(round_id, game_type);

comment on table public.round_games is
  'Shared parent table for regular-round side games such as Bingo Bango Bongo.';

comment on column public.round_games.game_type is
  'Shared game type key. v1 uses bingo_bango_bongo for regular-round BBB persistence.';

comment on column public.round_games.config_json is
  'Shared per-game configuration payload for regular-round games.';

create table if not exists public.round_game_participants (
  id uuid primary key default gen_random_uuid(),
  round_game_id uuid not null references public.round_games(id) on delete cascade,
  participant_id text not null,
  user_id uuid null,
  display_name text not null,
  seat_order integer null,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint round_game_participants_participant_id_not_blank check (length(trim(participant_id)) > 0),
  constraint round_game_participants_display_name_not_blank check (length(trim(display_name)) > 0),
  constraint round_game_participants_seat_order_range check (seat_order is null or seat_order between 1 and 4),
  constraint round_game_participants_unique unique (round_game_id, participant_id)
);

create index if not exists round_game_participants_round_game_id_idx
  on public.round_game_participants(round_game_id);

create index if not exists round_game_participants_round_game_id_active_idx
  on public.round_game_participants(round_game_id, is_active);

comment on table public.round_game_participants is
  'Shared participant rows for regular-round games, preserving local Expo participant ids plus optional app user ids.';

create table if not exists public.round_game_bbb_holes (
  id uuid primary key default gen_random_uuid(),
  round_game_id uuid not null references public.round_games(id) on delete cascade,
  hole_number integer not null,
  bingo_winner_participant_id text null,
  bango_winner_participant_id text null,
  bongo_winner_participant_id text null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint round_game_bbb_holes_hole_number_range check (hole_number between 1 and 18),
  constraint round_game_bbb_holes_unique unique (round_game_id, hole_number),
  constraint round_game_bbb_holes_bingo_winner_fkey
    foreign key (round_game_id, bingo_winner_participant_id)
    references public.round_game_participants(round_game_id, participant_id)
    on delete cascade,
  constraint round_game_bbb_holes_bango_winner_fkey
    foreign key (round_game_id, bango_winner_participant_id)
    references public.round_game_participants(round_game_id, participant_id)
    on delete cascade,
  constraint round_game_bbb_holes_bongo_winner_fkey
    foreign key (round_game_id, bongo_winner_participant_id)
    references public.round_game_participants(round_game_id, participant_id)
    on delete cascade
);

create index if not exists round_game_bbb_holes_round_game_id_idx
  on public.round_game_bbb_holes(round_game_id);

comment on table public.round_game_bbb_holes is
  'Bingo Bango Bongo per-hole winner selections for a round_game_id. The same participant may win one, two, or all three categories on a hole.';

create table if not exists public.round_game_bbb_hole_scores (
  id uuid primary key default gen_random_uuid(),
  round_game_bbb_hole_id uuid not null references public.round_game_bbb_holes(id) on delete cascade,
  participant_id text not null,
  score integer not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint round_game_bbb_hole_scores_participant_id_not_blank check (length(trim(participant_id)) > 0),
  constraint round_game_bbb_hole_scores_score_positive check (score > 0),
  constraint round_game_bbb_hole_scores_unique unique (round_game_bbb_hole_id, participant_id)
);

create index if not exists round_game_bbb_hole_scores_hole_id_idx
  on public.round_game_bbb_hole_scores(round_game_bbb_hole_id);

comment on table public.round_game_bbb_hole_scores is
  'Per-hole BBB stroke totals for every participant. This exists because regular-round group player hole scores are not yet persisted elsewhere in a shared backend model.';

drop trigger if exists set_round_games_updated_at on public.round_games;
create trigger set_round_games_updated_at
before update on public.round_games
for each row
execute function public.set_row_updated_at();

drop trigger if exists set_round_game_participants_updated_at on public.round_game_participants;
create trigger set_round_game_participants_updated_at
before update on public.round_game_participants
for each row
execute function public.set_row_updated_at();

drop trigger if exists set_round_game_bbb_holes_updated_at on public.round_game_bbb_holes;
create trigger set_round_game_bbb_holes_updated_at
before update on public.round_game_bbb_holes
for each row
execute function public.set_row_updated_at();

drop trigger if exists set_round_game_bbb_hole_scores_updated_at on public.round_game_bbb_hole_scores;
create trigger set_round_game_bbb_hole_scores_updated_at
before update on public.round_game_bbb_hole_scores
for each row
execute function public.set_row_updated_at();

create or replace view public.v_round_game_bbb_live_standings as
with bbb_games as (
  select
    rg.id as round_game_id,
    rg.round_id,
    rg.status,
    rg.created_by_user_id,
    rg.name,
    rg.buy_in_amount,
    rg.config_json,
    rg.created_at,
    rg.updated_at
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
      coalesce(pt.bingo_count, 0) + coalesce(pt.bango_count, 0) + coalesce(pt.bongo_count, 0) desc,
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

comment on view public.v_round_game_bbb_live_standings is
  'Live and final Bingo Bango Bongo standings for a regular round, including Bingo/Bango/Bongo counts, total BBB points, and stroke totals.';

create or replace view public.v_round_game_bbb_hole_history as
select
  rg.round_id,
  rg.id as round_game_id,
  rg.status,
  rg.created_by_user_id,
  rg.name,
  bh.id as round_game_bbb_hole_id,
  bh.hole_number,
  bh.bingo_winner_participant_id,
  bh.bango_winner_participant_id,
  bh.bongo_winner_participant_id,
  bingo_participant.display_name as bingo_winner_display_name,
  bango_participant.display_name as bango_winner_display_name,
  bongo_participant.display_name as bongo_winner_display_name,
  hs.participant_id,
  score_participant.user_id,
  score_participant.display_name as participant_display_name,
  score_participant.seat_order,
  hs.score
from public.round_games rg
join public.round_game_bbb_holes bh
  on bh.round_game_id = rg.id
left join public.round_game_participants bingo_participant
  on bingo_participant.round_game_id = rg.id
 and bingo_participant.participant_id = bh.bingo_winner_participant_id
left join public.round_game_participants bango_participant
  on bango_participant.round_game_id = rg.id
 and bango_participant.participant_id = bh.bango_winner_participant_id
left join public.round_game_participants bongo_participant
  on bongo_participant.round_game_id = rg.id
 and bongo_participant.participant_id = bh.bongo_winner_participant_id
left join public.round_game_bbb_hole_scores hs
  on hs.round_game_bbb_hole_id = bh.id
left join public.round_game_participants score_participant
  on score_participant.round_game_id = rg.id
 and score_participant.participant_id = hs.participant_id
where rg.game_type = 'bingo_bango_bongo';

comment on view public.v_round_game_bbb_hole_history is
  'BBB hole-by-hole detail rows, including every saved participant score plus the Bingo, Bango, and Bongo winners for the hole.';
