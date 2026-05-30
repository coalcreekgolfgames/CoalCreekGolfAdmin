-- Saved recurring groups for regular-round setup.
--
-- This shared model is intentionally independent from round_games and
-- tournament add-ons. Expo can reuse these groups for standard casual group
-- rounds, BBB, Skins, and future non-tournament round game flows.

do $$
begin
  if not exists (
    select 1
    from pg_proc
    where proname = 'set_row_updated_at'
      and pronamespace = 'public'::regnamespace
  ) then
    create function public.set_row_updated_at()
    returns trigger
    language plpgsql
    as $fn$
    begin
      new.updated_at = timezone('utc', now());
      return new;
    end;
    $fn$;
  end if;
end
$$;

create table if not exists public.recurring_round_groups (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint recurring_round_groups_name_not_blank check (length(trim(name)) > 0)
);

create table if not exists public.recurring_round_group_members (
  id uuid primary key default gen_random_uuid(),
  recurring_group_id uuid not null references public.recurring_round_groups(id) on delete cascade,
  seat_order integer not null,
  user_id uuid null references public.profiles(id) on delete restrict,
  guest_profile_id uuid null references public.user_guest_profiles(id) on delete restrict,
  display_name text null,
  created_at timestamptz not null default timezone('utc', now()),
  constraint recurring_round_group_members_one_player_source check (
    (user_id is not null and guest_profile_id is null)
    or (user_id is null and guest_profile_id is not null)
  ),
  constraint recurring_round_group_members_seat_order_positive check (seat_order > 0),
  constraint recurring_round_group_members_display_name_not_blank check (
    display_name is null or length(trim(display_name)) > 0
  ),
  constraint recurring_round_group_members_group_seat_unique unique (recurring_group_id, seat_order)
);

create index if not exists recurring_round_groups_owner_user_id_idx
  on public.recurring_round_groups(owner_user_id);

create index if not exists recurring_round_groups_owner_active_updated_idx
  on public.recurring_round_groups(owner_user_id, is_active, updated_at desc);

create unique index if not exists recurring_round_groups_owner_active_name_uidx
  on public.recurring_round_groups(owner_user_id, lower(trim(name)))
  where is_active = true;

create index if not exists recurring_round_group_members_group_seat_idx
  on public.recurring_round_group_members(recurring_group_id, seat_order);

create unique index if not exists recurring_round_group_members_group_user_uidx
  on public.recurring_round_group_members(recurring_group_id, user_id)
  where user_id is not null;

create unique index if not exists recurring_round_group_members_group_guest_uidx
  on public.recurring_round_group_members(recurring_group_id, guest_profile_id)
  where guest_profile_id is not null;

comment on table public.recurring_round_groups is
  'User-owned saved recurring groups for regular-round setup. Reusable by standard casual groups, BBB, Skins, and future non-tournament games.';

comment on table public.recurring_round_group_members is
  'Seat-ordered members for saved recurring regular-round groups. Each member is either an app user or an owner guest profile.';

comment on column public.recurring_round_group_members.display_name is
  'Optional display-name snapshot from creation time for stable Expo rendering.';

comment on index public.recurring_round_groups_owner_active_name_uidx is
  'Prevents duplicate active saved group names per owner and supports retry-safe creation by owner/name.';

comment on index public.recurring_round_group_members_group_user_uidx is
  'Prevents duplicate app users in the same saved recurring group and supports retry-safe member upserts.';

comment on index public.recurring_round_group_members_group_guest_uidx is
  'Prevents duplicate guest profiles in the same saved recurring group and supports retry-safe member upserts.';

drop trigger if exists set_recurring_round_groups_updated_at on public.recurring_round_groups;
create trigger set_recurring_round_groups_updated_at
before update on public.recurring_round_groups
for each row
execute function public.set_row_updated_at();

alter table public.recurring_round_groups enable row level security;
alter table public.recurring_round_group_members enable row level security;

drop policy if exists "recurring_round_groups_select_own" on public.recurring_round_groups;
create policy "recurring_round_groups_select_own"
on public.recurring_round_groups
for select
to authenticated
using (owner_user_id = auth.uid());

drop policy if exists "recurring_round_groups_insert_own" on public.recurring_round_groups;
create policy "recurring_round_groups_insert_own"
on public.recurring_round_groups
for insert
to authenticated
with check (owner_user_id = auth.uid());

drop policy if exists "recurring_round_groups_update_own" on public.recurring_round_groups;
create policy "recurring_round_groups_update_own"
on public.recurring_round_groups
for update
to authenticated
using (owner_user_id = auth.uid())
with check (owner_user_id = auth.uid());

drop policy if exists "recurring_round_groups_delete_own" on public.recurring_round_groups;
create policy "recurring_round_groups_delete_own"
on public.recurring_round_groups
for delete
to authenticated
using (owner_user_id = auth.uid());

drop policy if exists "recurring_round_group_members_select_own_group" on public.recurring_round_group_members;
create policy "recurring_round_group_members_select_own_group"
on public.recurring_round_group_members
for select
to authenticated
using (
  exists (
    select 1
    from public.recurring_round_groups rrg
    where rrg.id = recurring_round_group_members.recurring_group_id
      and rrg.owner_user_id = auth.uid()
  )
);

drop policy if exists "recurring_round_group_members_insert_own_group" on public.recurring_round_group_members;
create policy "recurring_round_group_members_insert_own_group"
on public.recurring_round_group_members
for insert
to authenticated
with check (
  exists (
    select 1
    from public.recurring_round_groups rrg
    where rrg.id = recurring_round_group_members.recurring_group_id
      and rrg.owner_user_id = auth.uid()
  )
  and (
    guest_profile_id is null
    or exists (
      select 1
      from public.user_guest_profiles ugp
      where ugp.id = recurring_round_group_members.guest_profile_id
        and ugp.owner_user_id = auth.uid()
    )
  )
);

drop policy if exists "recurring_round_group_members_update_own_group" on public.recurring_round_group_members;
create policy "recurring_round_group_members_update_own_group"
on public.recurring_round_group_members
for update
to authenticated
using (
  exists (
    select 1
    from public.recurring_round_groups rrg
    where rrg.id = recurring_round_group_members.recurring_group_id
      and rrg.owner_user_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.recurring_round_groups rrg
    where rrg.id = recurring_round_group_members.recurring_group_id
      and rrg.owner_user_id = auth.uid()
  )
  and (
    guest_profile_id is null
    or exists (
      select 1
      from public.user_guest_profiles ugp
      where ugp.id = recurring_round_group_members.guest_profile_id
        and ugp.owner_user_id = auth.uid()
    )
  )
);

drop policy if exists "recurring_round_group_members_delete_own_group" on public.recurring_round_group_members;
create policy "recurring_round_group_members_delete_own_group"
on public.recurring_round_group_members
for delete
to authenticated
using (
  exists (
    select 1
    from public.recurring_round_groups rrg
    where rrg.id = recurring_round_group_members.recurring_group_id
      and rrg.owner_user_id = auth.uid()
  )
);
