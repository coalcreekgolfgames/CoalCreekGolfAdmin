alter table public.tournaments
drop constraint if exists tournaments_format_type_check;

alter table public.tournaments
add constraint tournaments_format_type_check
check (
  format_type in (
    'individual_stroke_play',
    'scramble',
    'ironman_team_scramble',
    'singles_match_play',
    'match_play_bracket',
    'stroke_play',
    'stableford',
    'standard',
    'standard_stroke',
    'stroke',
    'individual_stroke',
    'modified_stableford'
  )
);

notify pgrst, 'reload schema';
