alter table public.tournaments
  add column if not exists course_name text;

alter table public.tournaments
  add column if not exists format_label text;

alter table public.tournaments
  add column if not exists rules text;

alter table public.tournaments
  add column if not exists check_in_info text;

alter table public.tournaments
  add column if not exists prizing_notes text;

alter table public.tournaments
  add column if not exists sponsor_notes text;

alter table public.tournaments
  add column if not exists public_notes text;

alter table public.tournaments
  alter column course_name set default 'Coal Creek Golf Resort';

update public.tournaments
set course_name = 'Coal Creek Golf Resort'
where course_name is null
   or btrim(course_name) = '';
