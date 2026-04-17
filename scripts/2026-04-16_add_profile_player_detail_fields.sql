begin;

alter table public.profiles
  add column if not exists flight text,
  add column if not exists handicap numeric(4,1),
  add column if not exists member_status text,
  add column if not exists phone_number text,
  add column if not exists notes text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_member_status_check'
  ) then
    alter table public.profiles
      add constraint profiles_member_status_check
      check (
        member_status is null
        or member_status in ('member', 'guest', 'sub', 'league')
      );
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_handicap_range_check'
  ) then
    alter table public.profiles
      add constraint profiles_handicap_range_check
      check (
        handicap is null
        or (handicap >= -10.0 and handicap <= 54.0)
      );
  end if;
end $$;

commit;
