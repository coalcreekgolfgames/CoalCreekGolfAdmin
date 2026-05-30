do $$
begin
  if exists (
    select 1
    from pg_type
    where typname = 'tournament_add_on_type'
      and typnamespace = 'public'::regnamespace
  ) then
    alter type public.tournament_add_on_type add value if not exists 'closest_to_pin_prize';
    alter type public.tournament_add_on_type add value if not exists 'closest_to_pin_pot';
    alter type public.tournament_add_on_type add value if not exists 'longest_drive';
    alter type public.tournament_add_on_type add value if not exists 'ball_in_sand';
    alter type public.tournament_add_on_type add value if not exists 'ball_in_water';
    alter type public.tournament_add_on_type add value if not exists 'hit_the_dozer';
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'tournament_add_on_result_mode'
      and typnamespace = 'public'::regnamespace
  ) then
    create type public.tournament_add_on_result_mode as enum (
      'score_detected',
      'manual_winner',
      'qualifier_draw',
      'qualifier_paid'
    );
  end if;
end
$$;

alter table public.tournament_add_ons
  add column if not exists result_mode public.tournament_add_on_result_mode;

alter table public.tournament_add_ons
  add column if not exists name text;

alter table public.tournament_add_ons
  add column if not exists display_order integer not null default 0;

update public.tournament_add_ons
set
  result_mode = case add_on_type
    when 'birdie_pot'::public.tournament_add_on_type then 'score_detected'::public.tournament_add_on_result_mode
    when 'ball_in_sand'::public.tournament_add_on_type then 'qualifier_draw'::public.tournament_add_on_result_mode
    when 'ball_in_water'::public.tournament_add_on_type then 'qualifier_draw'::public.tournament_add_on_result_mode
    when 'hit_the_dozer'::public.tournament_add_on_type then 'qualifier_paid'::public.tournament_add_on_result_mode
    else 'manual_winner'::public.tournament_add_on_result_mode
  end,
  name = case add_on_type
    when 'birdie_pot'::public.tournament_add_on_type then coalesce(name, 'Birdie Pot')
    when 'closest_to_pin_prize'::public.tournament_add_on_type then coalesce(name, 'Closest to the Pin Prize')
    when 'closest_to_pin_pot'::public.tournament_add_on_type then coalesce(name, 'Closest to the Pin Pot')
    when 'longest_drive'::public.tournament_add_on_type then coalesce(name, 'Longest Drive')
    when 'ball_in_sand'::public.tournament_add_on_type then coalesce(name, 'Ball in the Sand')
    when 'ball_in_water'::public.tournament_add_on_type then coalesce(name, 'Ball in the Water')
    when 'hit_the_dozer'::public.tournament_add_on_type then coalesce(name, 'Hit the Dozer')
    else name
  end,
  display_order = case add_on_type
    when 'birdie_pot'::public.tournament_add_on_type then 10
    when 'closest_to_pin_prize'::public.tournament_add_on_type then 20
    when 'closest_to_pin_pot'::public.tournament_add_on_type then 30
    when 'longest_drive'::public.tournament_add_on_type then 40
    when 'ball_in_sand'::public.tournament_add_on_type then 50
    when 'ball_in_water'::public.tournament_add_on_type then 60
    when 'hit_the_dozer'::public.tournament_add_on_type then 70
    else display_order
  end,
  config_json = case add_on_type
    when 'birdie_pot'::public.tournament_add_on_type then
      coalesce(config_json, '{}'::jsonb)
      || jsonb_build_object(
        'hole_numbers',
        coalesce(config_json->'hole_numbers', '[3,7,12,16]'::jsonb),
        'birdie_rule',
        coalesce(config_json->'birdie_rule', '"exact_birdie_only"'::jsonb),
        'supports_player_entries',
        true
      )
    else coalesce(config_json, '{}'::jsonb)
  end
where result_mode is null
   or name is null
   or (add_on_type = 'birdie_pot'::public.tournament_add_on_type and not (coalesce(config_json, '{}'::jsonb) ? 'hole_numbers'));

alter table public.tournament_add_ons
  alter column result_mode set default 'manual_winner'::public.tournament_add_on_result_mode;

update public.tournament_add_ons
set result_mode = 'manual_winner'::public.tournament_add_on_result_mode
where result_mode is null;

alter table public.tournament_add_ons
  alter column result_mode set not null;

create table if not exists public.tournament_add_on_qualifiers (
  id uuid primary key default gen_random_uuid(),
  tournament_add_on_id uuid not null references public.tournament_add_ons(id) on delete cascade,
  tournament_player_id uuid not null references public.tournament_players(id) on delete cascade,
  user_id uuid not null,
  notes text,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  updated_at timestamp with time zone not null default timezone('utc'::text, now())
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournament_add_on_qualifiers_add_on_player_unique'
      and conrelid = 'public.tournament_add_on_qualifiers'::regclass
  ) then
    alter table public.tournament_add_on_qualifiers
      add constraint tournament_add_on_qualifiers_add_on_player_unique
      unique (tournament_add_on_id, tournament_player_id);
  end if;
end
$$;

create index if not exists tournament_add_on_qualifiers_add_on_idx
  on public.tournament_add_on_qualifiers (tournament_add_on_id);

create table if not exists public.tournament_add_on_winners (
  id uuid primary key default gen_random_uuid(),
  tournament_add_on_id uuid not null references public.tournament_add_ons(id) on delete cascade,
  tournament_player_id uuid not null references public.tournament_players(id) on delete cascade,
  user_id uuid not null,
  source_qualifier_id uuid references public.tournament_add_on_qualifiers(id) on delete set null,
  placement integer not null default 1,
  payout_amount numeric(10,2),
  notes text,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  updated_at timestamp with time zone not null default timezone('utc'::text, now())
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournament_add_on_winners_add_on_player_unique'
      and conrelid = 'public.tournament_add_on_winners'::regclass
  ) then
    alter table public.tournament_add_on_winners
      add constraint tournament_add_on_winners_add_on_player_unique
      unique (tournament_add_on_id, tournament_player_id);
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournament_add_on_winners_payout_amount_nonnegative'
      and conrelid = 'public.tournament_add_on_winners'::regclass
  ) then
    alter table public.tournament_add_on_winners
      add constraint tournament_add_on_winners_payout_amount_nonnegative
      check (payout_amount is null or payout_amount >= 0);
  end if;
end
$$;

create index if not exists tournament_add_on_winners_add_on_idx
  on public.tournament_add_on_winners (tournament_add_on_id);

comment on column public.tournament_add_ons.result_mode is
  'Shared result workflow for event add-ons: score_detected, manual_winner, qualifier_draw, or qualifier_paid.';

comment on table public.tournament_add_on_qualifiers is
  'Admin-recorded qualifier pool for qualifier-based event add-ons such as Ball in the Sand and Ball in the Water.';

comment on table public.tournament_add_on_winners is
  'Admin-recorded winner rows for manual, drawn, or paid-entry event add-ons.';
