update public.tournament_competitions
set competition_key = 'stroke_gross'
where competition_key = 'main_low_gross';

update public.tournament_competitions
set competition_key = 'stroke_net'
where competition_key = 'main_low_net';

notify pgrst, 'reload schema';
