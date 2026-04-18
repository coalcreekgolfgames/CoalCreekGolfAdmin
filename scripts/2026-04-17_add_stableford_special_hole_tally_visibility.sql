alter table public.tournaments
  add column if not exists reveal_special_hole_tallies_after_event boolean;

update public.tournaments
set reveal_special_hole_tallies_after_event = false
where reveal_special_hole_tallies_after_event is null;

update public.tournaments
set reveal_special_hole_tallies_after_event = true
where event_template = 'stableford_7_day'::public.tournament_event_template;

alter table public.tournaments
  alter column reveal_special_hole_tallies_after_event set default false;

alter table public.tournaments
  alter column reveal_special_hole_tallies_after_event set not null;

comment on column public.tournaments.reveal_special_hole_tallies_after_event is
  'When true, special-hole tallies remain hidden until the tournament event window has ended.';
