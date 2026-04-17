alter table public.play_groups
  add column if not exists starting_hole integer;

alter table public.play_groups
  add column if not exists tee_time time without time zone;

alter table public.play_groups
  add column if not exists display_order integer;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'play_groups_starting_hole_range'
      and conrelid = 'public.play_groups'::regclass
  ) then
    alter table public.play_groups
      add constraint play_groups_starting_hole_range
      check (starting_hole is null or starting_hole between 1 and 18);
  end if;
end
$$;

alter table public.play_group_members
  add column if not exists cross_card_target_user_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'play_group_members_cross_card_target_user_id_fkey'
      and conrelid = 'public.play_group_members'::regclass
  ) then
    alter table public.play_group_members
      add constraint play_group_members_cross_card_target_user_id_fkey
      foreign key (cross_card_target_user_id)
      references public.profiles(id)
      on delete set null;
  end if;
end
$$;
