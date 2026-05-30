do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'tournament_add_on_type'
      and typnamespace = 'public'::regnamespace
  ) then
    create type public.tournament_add_on_type as enum (
      'birdie_pot'
    );
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'tournament_add_on_participation_mode'
      and typnamespace = 'public'::regnamespace
  ) then
    create type public.tournament_add_on_participation_mode as enum (
      'admin_managed_player_inclusion'
    );
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'tournament_add_on_payout_mode'
      and typnamespace = 'public'::regnamespace
  ) then
    create type public.tournament_add_on_payout_mode as enum (
      'shared_pot_all_eligible'
    );
  end if;
end
$$;

create table if not exists public.tournament_add_ons (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  add_on_type public.tournament_add_on_type not null,
  enabled boolean not null default false,
  participation_mode public.tournament_add_on_participation_mode not null default 'admin_managed_player_inclusion',
  payout_mode public.tournament_add_on_payout_mode not null default 'shared_pot_all_eligible',
  buy_in_amount numeric(10,2),
  config_json jsonb not null default '{}'::jsonb,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  updated_at timestamp with time zone not null default timezone('utc'::text, now())
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournament_add_ons_tournament_type_unique'
      and conrelid = 'public.tournament_add_ons'::regclass
  ) then
    alter table public.tournament_add_ons
      add constraint tournament_add_ons_tournament_type_unique
      unique (tournament_id, add_on_type);
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournament_add_ons_buy_in_amount_nonnegative'
      and conrelid = 'public.tournament_add_ons'::regclass
  ) then
    alter table public.tournament_add_ons
      add constraint tournament_add_ons_buy_in_amount_nonnegative
      check (buy_in_amount is null or buy_in_amount >= 0);
  end if;
end
$$;

create index if not exists tournament_add_ons_tournament_id_idx
  on public.tournament_add_ons (tournament_id);

create table if not exists public.tournament_add_on_entries (
  id uuid primary key default gen_random_uuid(),
  tournament_add_on_id uuid not null references public.tournament_add_ons(id) on delete cascade,
  tournament_player_id uuid not null references public.tournament_players(id) on delete cascade,
  user_id uuid not null,
  is_active boolean not null default true,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  updated_at timestamp with time zone not null default timezone('utc'::text, now())
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tournament_add_on_entries_add_on_player_unique'
      and conrelid = 'public.tournament_add_on_entries'::regclass
  ) then
    alter table public.tournament_add_on_entries
      add constraint tournament_add_on_entries_add_on_player_unique
      unique (tournament_add_on_id, tournament_player_id);
  end if;
end
$$;

create index if not exists tournament_add_on_entries_add_on_active_idx
  on public.tournament_add_on_entries (tournament_add_on_id, is_active);

create index if not exists tournament_add_on_entries_user_id_idx
  on public.tournament_add_on_entries (user_id);

insert into public.tournament_add_ons (
  tournament_id,
  add_on_type,
  enabled,
  participation_mode,
  payout_mode,
  buy_in_amount,
  config_json
)
select
  t.id,
  'birdie_pot'::public.tournament_add_on_type,
  coalesce(t.birdie_pot_enabled, false),
  'admin_managed_player_inclusion'::public.tournament_add_on_participation_mode,
  'shared_pot_all_eligible'::public.tournament_add_on_payout_mode,
  case
    when coalesce(t.birdie_pot_amount, 0) > 0 then t.birdie_pot_amount::numeric(10,2)
    else null
  end,
  jsonb_build_object(
    'legacy_share_mode',
    coalesce(t.birdie_pot_share_mode, 'single_share')
  )
from public.tournaments t
on conflict (tournament_id, add_on_type) do update
set
  enabled = excluded.enabled,
  participation_mode = excluded.participation_mode,
  payout_mode = excluded.payout_mode,
  buy_in_amount = excluded.buy_in_amount,
  config_json = excluded.config_json,
  updated_at = timezone('utc'::text, now());
