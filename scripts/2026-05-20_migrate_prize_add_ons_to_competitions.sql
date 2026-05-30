insert into public.tournament_competitions (
  tournament_id,
  name,
  description,
  competition_key,
  scoring_format,
  competition_scope,
  team_size,
  balls_to_count,
  holes_mode,
  hole_start,
  hole_end,
  handicap_mode,
  handicap_allowance,
  tiebreaker_mode,
  points_mode,
  purse_mode,
  leaderboard_limit,
  config_json,
  sort_order,
  is_active,
  created_at,
  updated_at
)
select
  ta.tournament_id,
  coalesce(ta.name,
    case ta.add_on_type
      when 'closest_to_pin_prize' then 'Closest to the Pin - Prize'
      when 'closest_to_pin_pot' then 'Closest to the Pin - Pot'
      when 'longest_drive' then 'Longest Drive'
      when 'ball_in_sand' then 'Ball in the Sand'
      when 'ball_in_water' then 'Ball in the Water'
      when 'hit_the_dozer' then 'Hit the Dozer'
      else ta.add_on_type::text
    end
  ) as name,
  null as description,
  ta.add_on_type::text as competition_key,
  'user_scored' as scoring_format,
  'player_field' as competition_scope,
  null as team_size,
  null as balls_to_count,
  'all_18' as holes_mode,
  null as hole_start,
  null as hole_end,
  'gross' as handicap_mode,
  null as handicap_allowance,
  'none' as tiebreaker_mode,
  'none' as points_mode,
  'none' as purse_mode,
  null as leaderboard_limit,
  coalesce(ta.config_json, '{}'::jsonb) as config_json,
  100 + row_number() over (partition by ta.tournament_id order by ta.display_order nulls last, ta.add_on_type::text) * 10 as sort_order,
  coalesce(ta.enabled, true) as is_active,
  timezone('utc'::text, now()) as created_at,
  timezone('utc'::text, now()) as updated_at
from public.tournament_add_ons ta
where ta.add_on_type in (
  'longest_drive',
  'closest_to_pin_prize',
  'closest_to_pin_pot',
  'ball_in_sand',
  'ball_in_water',
  'hit_the_dozer'
)
and not exists (
  select 1
  from public.tournament_competitions tc
  where tc.tournament_id = ta.tournament_id
    and tc.competition_key = ta.add_on_type::text
);

notify pgrst, 'reload schema';
