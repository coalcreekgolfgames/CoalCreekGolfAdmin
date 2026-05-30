alter table public.round_games
  add column if not exists skins_putt_off_winner_participant_id text null,
  add column if not exists skins_putt_off_awarded_skin_count integer null,
  add column if not exists skins_putt_off_resolved_at timestamptz null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'round_games_skins_putt_off_awarded_skin_count_positive'
  ) then
    alter table public.round_games
      add constraint round_games_skins_putt_off_awarded_skin_count_positive
      check (
        skins_putt_off_awarded_skin_count is null
        or skins_putt_off_awarded_skin_count > 0
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'round_games_skins_putt_off_resolution_consistency'
  ) then
    alter table public.round_games
      add constraint round_games_skins_putt_off_resolution_consistency
      check (
        (
          skins_putt_off_winner_participant_id is null
          and skins_putt_off_awarded_skin_count is null
          and skins_putt_off_resolved_at is null
        )
        or (
          skins_putt_off_winner_participant_id is not null
          and skins_putt_off_awarded_skin_count is not null
          and skins_putt_off_resolved_at is not null
        )
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'round_games_skins_putt_off_winner_fkey'
  ) then
    alter table public.round_games
      add constraint round_games_skins_putt_off_winner_fkey
      foreign key (id, skins_putt_off_winner_participant_id)
      references public.round_game_participants(round_game_id, participant_id);
  end if;
end $$;

comment on column public.round_games.skins_putt_off_winner_participant_id is
  'Optional Skins-only round-level winner used to resolve a final-hole carryover by house-rule putt-off.';

comment on column public.round_games.skins_putt_off_awarded_skin_count is
  'Optional Skins-only round-level skin count awarded to the putt-off winner when the final hole carryover is resolved outside the normal hole engine.';

comment on column public.round_games.skins_putt_off_resolved_at is
  'UTC timestamp when a Skins final-hole carryover was resolved by putt-off.';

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
    rg.config_json,
    rg.skins_putt_off_winner_participant_id,
    rg.skins_putt_off_awarded_skin_count,
    rg.skins_putt_off_resolved_at
  from public.round_games rg
  where rg.game_type = 'skins'
),
active_participant_counts as (
  select
    gp.round_game_id,
    count(*) filter (where gp.is_active = true) as active_player_count
  from public.round_game_participants gp
  group by gp.round_game_id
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
),
game_skin_totals as (
  select
    sg.round_game_id,
    coalesce(sum(sh.awarded_skin_count), 0) as hole_awarded_skin_count,
    coalesce(
      max(sh.carryover_skin_count) filter (where sh.hole_number = 18 and sh.is_push = true),
      0
    ) as final_hole_carryover_skin_count
  from skins_games sg
  left join public.round_game_skins_holes sh
    on sh.round_game_id = sg.round_game_id
  group by sg.round_game_id
),
game_financials as (
  select
    sg.round_game_id,
    coalesce(apc.active_player_count, 0) as active_player_count,
    coalesce(sg.buy_in_cents, 0) * coalesce(apc.active_player_count, 0) as total_pot_cents,
    gst.hole_awarded_skin_count,
    coalesce(sg.skins_putt_off_awarded_skin_count, 0) as putt_off_awarded_skin_count,
    case
      when gst.final_hole_carryover_skin_count > 0
        and sg.skins_putt_off_winner_participant_id is null
      then gst.final_hole_carryover_skin_count
      else 0
    end as unresolved_final_carryover_skin_count,
    gst.hole_awarded_skin_count + coalesce(sg.skins_putt_off_awarded_skin_count, 0) as total_awarded_skin_count
  from skins_games sg
  left join active_participant_counts apc
    on apc.round_game_id = sg.round_game_id
  left join game_skin_totals gst
    on gst.round_game_id = sg.round_game_id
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
  coalesce(st.total_skin_count_won, 0)
    + case
        when sg.skins_putt_off_winner_participant_id = gp.participant_id
        then coalesce(sg.skins_putt_off_awarded_skin_count, 0)
        else 0
      end as total_skin_count_won,
  coalesce(sc.gross_total, 0) as gross_total,
  gf.active_player_count,
  gf.total_pot_cents,
  gf.total_awarded_skin_count,
  gf.unresolved_final_carryover_skin_count,
  sg.skins_putt_off_winner_participant_id,
  putt_off_participant.display_name as skins_putt_off_winner_display_name,
  sg.skins_putt_off_awarded_skin_count,
  sg.skins_putt_off_resolved_at,
  case
    when gf.unresolved_final_carryover_skin_count > 0 or gf.total_awarded_skin_count <= 0
      then null::numeric
    else gf.total_pot_cents::numeric / gf.total_awarded_skin_count::numeric
  end as per_skin_value_cents,
  case
    when gf.unresolved_final_carryover_skin_count > 0 or gf.total_awarded_skin_count <= 0
      then null::numeric
    else (
      (
        coalesce(st.total_skin_count_won, 0)
        + case
            when sg.skins_putt_off_winner_participant_id = gp.participant_id
            then coalesce(sg.skins_putt_off_awarded_skin_count, 0)
            else 0
          end
      )::numeric * (gf.total_pot_cents::numeric / gf.total_awarded_skin_count::numeric)
    )
  end as player_winnings_cents,
  row_number() over (
    partition by sg.round_game_id
    order by
      (
        coalesce(st.total_skin_count_won, 0)
        + case
            when sg.skins_putt_off_winner_participant_id = gp.participant_id
            then coalesce(sg.skins_putt_off_awarded_skin_count, 0)
            else 0
          end
      ) desc,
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
 and sc.participant_id = gp.participant_id
left join game_financials gf
  on gf.round_game_id = gp.round_game_id
left join public.round_game_participants putt_off_participant
  on putt_off_participant.round_game_id = sg.round_game_id
 and putt_off_participant.participant_id = sg.skins_putt_off_winner_participant_id;

comment on view public.v_round_game_skins_live_standings is
  'Live and final gross Skins standings for a regular round, including skins won, total awarded skin count, final-hole putt-off resolution state, unresolved carryover, and winnings once all skins are resolved.';
