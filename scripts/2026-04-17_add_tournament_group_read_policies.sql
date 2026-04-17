alter table public.play_groups enable row level security;

alter table public.play_group_members enable row level security;

drop policy if exists "play_groups_select_for_members_and_owners" on public.play_groups;

create policy "play_groups_select_for_members_and_owners"
on public.play_groups
for select
to authenticated
using (
  owner_user_id = auth.uid()
  or exists (
    select 1
    from public.tournaments t
    where t.id = play_groups.tournament_id
      and t.owner_user_id = auth.uid()
  )
  or exists (
    select 1
    from public.tournament_players tp
    where tp.tournament_id = play_groups.tournament_id
      and tp.user_id = auth.uid()
      and coalesce(tp.is_active, true)
  )
);

drop policy if exists "play_group_members_select_for_members_and_owners" on public.play_group_members;

create policy "play_group_members_select_for_members_and_owners"
on public.play_group_members
for select
to authenticated
using (
  user_id = auth.uid()
  or exists (
    select 1
    from public.play_groups pg
    join public.tournaments t
      on t.id = pg.tournament_id
    where pg.id = play_group_members.group_id
      and t.owner_user_id = auth.uid()
  )
  or exists (
    select 1
    from public.play_groups pg
    join public.tournament_players tp
      on tp.tournament_id = pg.tournament_id
    where pg.id = play_group_members.group_id
      and tp.user_id = auth.uid()
      and coalesce(tp.is_active, true)
  )
);
