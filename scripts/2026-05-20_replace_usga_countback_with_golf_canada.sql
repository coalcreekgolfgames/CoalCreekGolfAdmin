update public.tournament_competitions
set tiebreaker_mode = 'golf_canada_countback'
where tiebreaker_mode = 'usga_countback';

update public.tournament_competitions
set config_json = replace(config_json::text, '"usga_countback"', '"golf_canada_countback"')::jsonb
where config_json::text like '%usga_countback%';

notify pgrst, 'reload schema';
