-- Durable SQL fix for v_tournament_live_leaderboard team rows and ranking.
--
-- No SQL migration or view-definition file exists in the current repos, so this
-- file captures the exact branch that needs to be added/replaced in the DB view.
--
-- Goal:
-- - Keep individual stroke play unchanged.
-- - Keep Scramble unchanged.
-- - For team formats, rank by score-to-par, not raw strokes.
-- - For ironman_team_scramble, emit BOTH paired teams natively:
--   - scoring team row from round_team_hole_scores.team_score
--   - paired opponent team row from round_team_hole_scores.opponent_score
--
-- Apply this by replacing the team-format branch inside the view definition for
-- public.v_tournament_live_leaderboard.

-- 1. Add or replace the team metadata CTE used by the live leaderboard view.
team_identity as (
  select
    tt.id as team_id,
    tt.tournament_id,
    coalesce(tt.name, 'Team') as display_name,
    coalesce(team_flight.flight_name, 'Overall') as flight_name
  from tournament_teams tt
  left join lateral (
    select tp.flight_name
    from tournament_team_members ttm
    join tournament_players tp
      on tp.tournament_id = tt.tournament_id
     and tp.user_id = ttm.user_id
     and tp.is_active = true
    where ttm.team_id = tt.id
      and ttm.is_active = true
    order by ttm.member_order asc nulls last, ttm.id asc
    limit 1
  ) as team_flight on true
),

-- 2. Add or replace the team hole aggregation CTE.
team_round_hole_totals as (
  select
    r.id as round_id,
    r.tournament_id,
    t.format_type,
    r.status as round_status,
    r.team_id as scoring_team_id,
    r.pairing_id,
    sum(rths.team_score) filter (where rths.team_score is not null) as team_current_total_score,
    max(rths.hole_number) filter (where rths.team_score is not null) as team_last_hole_entered,
    sum(rths.opponent_score) filter (where rths.opponent_score is not null) as opponent_current_total_score,
    max(rths.hole_number) filter (where rths.opponent_score is not null) as opponent_last_hole_entered
  from rounds r
  join tournaments t
    on t.id = r.tournament_id
  left join round_team_hole_scores rths
    on rths.round_id = r.id
  where r.team_id is not null
    and t.format_type in ('scramble', 'ironman_team_scramble')
  group by
    r.id,
    r.tournament_id,
    t.format_type,
    r.status,
    r.team_id,
    r.pairing_id
),

-- 3. Replace the existing team live rows CTE/UNION branch with this one.
team_live_rows as (
  -- Scramble stays single-row-per-team and uses team_score only.
  select
    trht.tournament_id,
    'team'::text as entity_type,
    trht.scoring_team_id as entity_id,
    null::uuid as user_id,
    trht.scoring_team_id as team_id,
    null::text as first_name,
    null::text as last_name,
    ti.display_name,
    ti.flight_name,
    case
      when trht.team_last_hole_entered is null then 0
      else 1
    end as rounds_started,
    trht.team_current_total_score as current_total_score,
    trht.team_last_hole_entered as last_hole_entered,
    case
      when trht.team_last_hole_entered is null then 'No holes yet'
      when trht.team_last_hole_entered >= 18 then 'Final'
      else 'Through ' || trht.team_last_hole_entered::text
    end as thru_label,
    case
      when trht.team_last_hole_entered is null then 'Not Started'
      when trht.round_status = 'disputed' then 'Disputed'
      when trht.round_status = 'pending_confirmation' then 'Pending Confirmation'
      when trht.round_status = 'confirmed' or trht.team_last_hole_entered >= 18 then 'Final'
      else 'In Progress'
    end as leaderboard_status
  from team_round_hole_totals trht
  join team_identity ti
    on ti.team_id = trht.scoring_team_id
  where trht.format_type = 'scramble'

  union all

  -- Ironman scoring-team row uses team_score.
  select
    trht.tournament_id,
    'team'::text as entity_type,
    trht.scoring_team_id as entity_id,
    null::uuid as user_id,
    trht.scoring_team_id as team_id,
    null::text as first_name,
    null::text as last_name,
    ti.display_name,
    ti.flight_name,
    case
      when trht.team_last_hole_entered is null then 0
      else 1
    end as rounds_started,
    trht.team_current_total_score as current_total_score,
    trht.team_last_hole_entered as last_hole_entered,
    case
      when trht.team_last_hole_entered is null then 'No holes yet'
      when trht.team_last_hole_entered >= 18 then 'Final'
      else 'Through ' || trht.team_last_hole_entered::text
    end as thru_label,
    case
      when trht.team_last_hole_entered is null then 'Not Started'
      when trht.round_status = 'disputed' then 'Disputed'
      when trht.round_status = 'pending_confirmation' then 'Pending Confirmation'
      when trht.round_status = 'confirmed' or trht.team_last_hole_entered >= 18 then 'Final'
      else 'In Progress'
    end as leaderboard_status
  from team_round_hole_totals trht
  join team_identity ti
    on ti.team_id = trht.scoring_team_id
  where trht.format_type = 'ironman_team_scramble'

  union all

  -- Ironman paired-opponent row uses opponent_score from the SAME round.
  select
    trht.tournament_id,
    'team'::text as entity_type,
    case
      when tp.team_a_id = trht.scoring_team_id then tp.team_b_id
      else tp.team_a_id
    end as entity_id,
    null::uuid as user_id,
    case
      when tp.team_a_id = trht.scoring_team_id then tp.team_b_id
      else tp.team_a_id
    end as team_id,
    null::text as first_name,
    null::text as last_name,
    ti_opp.display_name,
    ti_opp.flight_name,
    case
      when trht.opponent_last_hole_entered is null then 0
      else 1
    end as rounds_started,
    trht.opponent_current_total_score as current_total_score,
    trht.opponent_last_hole_entered as last_hole_entered,
    case
      when trht.opponent_last_hole_entered is null then 'No holes yet'
      when trht.opponent_last_hole_entered >= 18 then 'Final'
      else 'Through ' || trht.opponent_last_hole_entered::text
    end as thru_label,
    case
      when trht.opponent_last_hole_entered is null then 'Not Started'
      when trht.round_status = 'disputed' then 'Disputed'
      when trht.round_status = 'pending_confirmation' then 'Pending Confirmation'
      when trht.round_status = 'confirmed' or trht.opponent_last_hole_entered >= 18 then 'Final'
      else 'In Progress'
    end as leaderboard_status
  from team_round_hole_totals trht
  join tournament_pairings tp
    on tp.id = trht.pairing_id
  join team_identity ti_opp
    on ti_opp.team_id = case
      when tp.team_a_id = trht.scoring_team_id then tp.team_b_id
      else tp.team_a_id
    end
  where trht.format_type = 'ironman_team_scramble'
    and trht.pairing_id is not null
    and trht.opponent_last_hole_entered is not null
),

-- 4. In the final UNION that feeds the view output, keep the existing
--    individual stroke-play branch unchanged and UNION ALL the team_live_rows
--    CTE above instead of the old team-format branch.
--
--    Example shape:
--
--    all_live_rows as (
--      select * from individual_live_rows
--      union all
--      select * from team_live_rows
--    )
--
-- 5. Leave the existing overall_rank / flight_rank windowing logic in place
--    after this UNION only for individual stroke play.
--
--    For team formats, replace the existing ranking window logic with a
--    score_to_par-based ranking block like the one below.
--
--    The key fixes here are:
--      - Ironman now produces two native rows from one entered scorecard.
--      - Scramble and Ironman team ranking uses score_to_par instead of raw
--        current_total_score.
--
--      Team score_to_par:
--        live row  = current_total_score - par_thru(last_hole_entered)
--        final row = current_total_score - 72
--
--    Add these CTEs after all_live_rows / team_live_rows:
--
--    ranked_live_rows as (
--      select
--        alr.*,
--        case
--          when t.format_type in ('scramble', 'ironman_team_scramble') then
--            alr.current_total_score
--            - case
--                when coalesce(alr.last_hole_entered, 0) >= 18
--                  or lower(coalesce(alr.leaderboard_status, '')) = 'final'
--                  then 72
--                when coalesce(alr.last_hole_entered, 0) <= 0
--                  then 0
--                else (
--                  select sum(h.par)
--                  from (
--                    values
--                      (1,4),(2,4),(3,3),(4,5),(5,4),(6,4),(7,3),(8,5),(9,4),
--                      (10,4),(11,5),(12,3),(13,4),(14,4),(15,4),(16,3),(17,5),(18,4)
--                  ) as h(hole_number, par)
--                  where h.hole_number <= alr.last_hole_entered
--                )
--              end
--          else null
--        end as score_to_par
--      from all_live_rows alr
--      join tournaments t
--        on t.id = alr.tournament_id
--    ),
--
--    final_ranked_rows as (
--      select
--        rlr.*,
--        case
--          when t.format_type in ('scramble', 'ironman_team_scramble') then
--            row_number() over (
--              partition by rlr.tournament_id
--              order by rlr.score_to_par asc nulls last,
--                       rlr.current_total_score asc nulls last,
--                       rlr.display_name asc nulls last
--            )
--          else
--            row_number() over (
--              partition by rlr.tournament_id
--              order by rlr.current_total_score asc nulls last,
--                       rlr.display_name asc nulls last
--            )
--        end as overall_rank,
--        case
--          when t.format_type in ('scramble', 'ironman_team_scramble') then
--            row_number() over (
--              partition by rlr.tournament_id, coalesce(rlr.flight_name, 'Overall')
--              order by rlr.score_to_par asc nulls last,
--                       rlr.current_total_score asc nulls last,
--                       rlr.display_name asc nulls last
--            )
--          else
--            row_number() over (
--              partition by rlr.tournament_id, coalesce(rlr.flight_name, 'Overall')
--              order by rlr.current_total_score asc nulls last,
--                       rlr.display_name asc nulls last
--            )
--        end as flight_rank
--      from ranked_live_rows rlr
--      join tournaments t
--        on t.id = rlr.tournament_id
--    )
--
--    Then have the final SELECT read from final_ranked_rows.
--
--    This preserves individual stroke play behavior while fixing native team
--    ordering for both the app and admin consumers.
--
--    Ironman still produces:
--    rows from one entered scorecard:
--      - scoring team from team_score
--      - paired opponent team from opponent_score
