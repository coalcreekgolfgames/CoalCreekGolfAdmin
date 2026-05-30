-- Shared live-progress support for regular group rounds.
--
-- Companion access needs two things that completed-hole-only surfaces cannot
-- provide:
-- 1. the parent round must exist and be joinable as soon as the scorekeeper
--    starts the group round
-- 2. participants need the scorekeeper's current active hole, not just the
--    last completed hole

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

create table if not exists public.group_round_live_progress (
  round_id uuid primary key references public.rounds(id) on delete cascade,
  current_official_hole integer not null default 1,
  completed_official_hole integer not null default 0,
  started_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint group_round_live_progress_current_hole_range check (current_official_hole between 1 and 18),
  constraint group_round_live_progress_completed_hole_range check (completed_official_hole between 0 and 18),
  constraint group_round_live_progress_completed_before_current check (completed_official_hole <= current_official_hole)
);

comment on table public.group_round_live_progress is
  'Shared live-progress state for regular group rounds. Tracks the scorekeeper current active hole plus the last completed official hole for participant companion access.';

comment on column public.group_round_live_progress.current_official_hole is
  'The scorekeeper active hole that participants may currently enter, capped at 18.';

comment on column public.group_round_live_progress.completed_official_hole is
  'The highest official hole already saved by the scorekeeper.';

drop trigger if exists set_group_round_live_progress_updated_at on public.group_round_live_progress;
create trigger set_group_round_live_progress_updated_at
before update on public.group_round_live_progress
for each row
execute function public.set_row_updated_at();

create or replace function public.compute_group_round_completed_hole(p_round_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  with round_context as (
    select
      r.id as round_id,
      case
        when coalesce(rp_counts.total_round_participants, 0) > 0 then rp_counts.total_round_participants
        else coalesce(r.player_count, 0)
      end as total_participants,
      rp_counts.total_round_participants,
      rp_counts.app_user_participants,
      rp_counts.distinct_app_user_ids
    from public.rounds r
    left join lateral (
      select
        count(*) as total_round_participants,
        count(*) filter (where rp.user_id is not null) as app_user_participants,
        count(distinct rp.user_id) filter (where rp.user_id is not null) as distinct_app_user_ids
      from public.round_participants rp
      where rp.round_id = r.id
    ) rp_counts on true
    where r.id = p_round_id
  ),
  standard_completed_holes as (
    select rphs.hole_number
    from public.round_participant_hole_scores rphs
    join round_context rc
      on rc.round_id = rphs.round_id
    group by rphs.hole_number, rc.total_participants
    having rc.total_participants > 0
      and count(distinct rphs.round_participant_id) >= rc.total_participants

    union

    select hs.hole_number
    from public.hole_scores hs
    join round_context rc
      on rc.round_id = hs.round_id
    group by hs.hole_number, rc.total_participants, rc.total_round_participants, rc.app_user_participants, rc.distinct_app_user_ids
    having rc.app_user_participants > 0
      and count(distinct hs.user_id) >= coalesce(nullif(rc.distinct_app_user_ids, 0), rc.app_user_participants)
      and (
        rc.total_round_participants = 0
        or rc.total_round_participants = rc.app_user_participants
      )
  ),
  game_completed_holes as (
    select bh.hole_number
    from public.round_games rg
    join public.round_game_bbb_holes bh
      on bh.round_game_id = rg.id
    where rg.round_id = p_round_id
      and rg.game_type = 'bingo_bango_bongo'

    union all

    select sh.hole_number
    from public.round_games rg
    join public.round_game_skins_holes sh
      on sh.round_game_id = rg.id
    where rg.round_id = p_round_id
      and rg.game_type = 'skins'
  ),
  completed_holes as (
    select sch.hole_number
    from standard_completed_holes sch

    union all

    select gch.hole_number
    from game_completed_holes gch
  )
  select greatest(0, least(18, coalesce(max(hole_number), 0)))
  from completed_holes;
$$;

comment on function public.compute_group_round_completed_hole(uuid) is
  'Returns the highest completed official hole for a regular group round by requiring full standard-group participant coverage per hole, while preserving BBB and Skins hole completion detection.';

create or replace function public.recompute_group_round_live_progress(p_round_id uuid)
returns public.group_round_live_progress
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round record;
  v_completed integer;
  v_current integer;
  v_row public.group_round_live_progress%rowtype;
begin
  select
    r.id,
    r.status
  into v_round
  from public.rounds r
  where r.id = p_round_id;

  if not found then
    raise exception 'Round not found for live progress.';
  end if;

  if not public.is_regular_group_round(p_round_id) then
    raise exception 'Live progress is only supported for regular group rounds.';
  end if;

  v_completed := public.compute_group_round_completed_hole(p_round_id);

  if coalesce(v_round.status, 'draft') in ('submitted', 'completed', 'cancelled') then
    v_current := greatest(1, v_completed);
  else
    v_current := least(18, greatest(1, v_completed + 1));
  end if;

  insert into public.group_round_live_progress (
    round_id,
    current_official_hole,
    completed_official_hole
  )
  values (
    p_round_id,
    v_current,
    v_completed
  )
  on conflict (round_id) do update
  set
    current_official_hole = excluded.current_official_hole,
    completed_official_hole = excluded.completed_official_hole,
    updated_at = timezone('utc', now())
  returning *
  into v_row;

  return v_row;
end;
$$;

comment on function public.recompute_group_round_live_progress(uuid) is
  'Recomputes current and completed official hole state for a regular group round from persisted standard, BBB, or Skins hole records.';

create or replace function public.set_group_round_live_progress(
  p_round_id uuid,
  p_current_official_hole integer,
  p_completed_official_hole integer default null
)
returns public.group_round_live_progress
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_round record;
  v_completed integer;
  v_current integer;
  v_row public.group_round_live_progress%rowtype;
begin
  if v_actor is null then
    raise exception 'Authentication required.';
  end if;

  select
    r.id,
    r.created_by_user_id,
    coalesce(r.scoring_user_id, r.created_by_user_id) as scoring_user_id
  into v_round
  from public.rounds r
  where r.id = p_round_id;

  if not found or not public.is_regular_group_round(p_round_id) then
    raise exception 'Regular group round not found.';
  end if;

  if v_round.created_by_user_id <> v_actor and v_round.scoring_user_id <> v_actor then
    raise exception 'Only the scorekeeper can update live group-round progress.';
  end if;

  v_completed := greatest(
    0,
    least(
      18,
      coalesce(
        p_completed_official_hole,
        (
          select glp.completed_official_hole
          from public.group_round_live_progress glp
          where glp.round_id = p_round_id
        ),
        0
      )
    )
  );
  v_current := greatest(v_completed, least(18, greatest(1, coalesce(p_current_official_hole, 1))));

  insert into public.group_round_live_progress (
    round_id,
    current_official_hole,
    completed_official_hole
  )
  values (
    p_round_id,
    v_current,
    v_completed
  )
  on conflict (round_id) do update
  set
    current_official_hole = excluded.current_official_hole,
    completed_official_hole = excluded.completed_official_hole,
    updated_at = timezone('utc', now())
  returning *
  into v_row;

  return v_row;
end;
$$;

comment on function public.set_group_round_live_progress(uuid, integer, integer) is
  'Scorekeeper-only write surface for explicitly setting the current active hole and completed official hole for a regular group round.';

create or replace function public.create_group_round_live_progress_on_round_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.round_mode is distinct from 'tournament'
    and coalesce(new.player_count, 0) > 1 then
    insert into public.group_round_live_progress (
      round_id,
      current_official_hole,
      completed_official_hole
    )
    values (
      new.id,
      1,
      0
    )
    on conflict (round_id) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists create_group_round_live_progress_on_round_insert on public.rounds;
create trigger create_group_round_live_progress_on_round_insert
after insert on public.rounds
for each row
execute function public.create_group_round_live_progress_on_round_insert();

create or replace function public.touch_group_round_live_progress_from_round()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_regular_group_round(new.id) then
    perform public.recompute_group_round_live_progress(new.id);
  end if;

  return new;
end;
$$;

drop trigger if exists touch_group_round_live_progress_from_round on public.rounds;
create trigger touch_group_round_live_progress_from_round
after update of status on public.rounds
for each row
execute function public.touch_group_round_live_progress_from_round();

create or replace function public.touch_group_round_live_progress_from_standard_scores()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round_id uuid := coalesce(new.round_id, old.round_id);
begin
  if v_round_id is not null and public.is_regular_group_round(v_round_id) then
    perform public.recompute_group_round_live_progress(v_round_id);
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists touch_group_round_live_progress_from_standard_scores on public.round_participant_hole_scores;
create trigger touch_group_round_live_progress_from_standard_scores
after insert or update or delete on public.round_participant_hole_scores
for each row
execute function public.touch_group_round_live_progress_from_standard_scores();

drop trigger if exists touch_group_round_live_progress_from_legacy_standard_scores on public.hole_scores;
create trigger touch_group_round_live_progress_from_legacy_standard_scores
after insert or update or delete on public.hole_scores
for each row
execute function public.touch_group_round_live_progress_from_standard_scores();

create or replace function public.touch_group_round_live_progress_from_bbb_holes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round_game_id uuid := coalesce(new.round_game_id, old.round_game_id);
  v_round_id uuid;
begin
  select rg.round_id
  into v_round_id
  from public.round_games rg
  where rg.id = v_round_game_id;

  if v_round_id is not null and public.is_regular_group_round(v_round_id) then
    perform public.recompute_group_round_live_progress(v_round_id);
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists touch_group_round_live_progress_from_bbb_holes on public.round_game_bbb_holes;
create trigger touch_group_round_live_progress_from_bbb_holes
after insert or update or delete on public.round_game_bbb_holes
for each row
execute function public.touch_group_round_live_progress_from_bbb_holes();

create or replace function public.touch_group_round_live_progress_from_bbb_hole_scores()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round_game_bbb_hole_id uuid := coalesce(new.round_game_bbb_hole_id, old.round_game_bbb_hole_id);
  v_round_id uuid;
begin
  select rg.round_id
  into v_round_id
  from public.round_game_bbb_holes bh
  join public.round_games rg
    on rg.id = bh.round_game_id
  where bh.id = v_round_game_bbb_hole_id;

  if v_round_id is not null and public.is_regular_group_round(v_round_id) then
    perform public.recompute_group_round_live_progress(v_round_id);
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists touch_group_round_live_progress_from_bbb_hole_scores on public.round_game_bbb_hole_scores;
create trigger touch_group_round_live_progress_from_bbb_hole_scores
after insert or update or delete on public.round_game_bbb_hole_scores
for each row
execute function public.touch_group_round_live_progress_from_bbb_hole_scores();

create or replace function public.touch_group_round_live_progress_from_skins_holes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round_game_id uuid := coalesce(new.round_game_id, old.round_game_id);
  v_round_id uuid;
begin
  select rg.round_id
  into v_round_id
  from public.round_games rg
  where rg.id = v_round_game_id;

  if v_round_id is not null and public.is_regular_group_round(v_round_id) then
    perform public.recompute_group_round_live_progress(v_round_id);
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists touch_group_round_live_progress_from_skins_holes on public.round_game_skins_holes;
create trigger touch_group_round_live_progress_from_skins_holes
after insert or update or delete on public.round_game_skins_holes
for each row
execute function public.touch_group_round_live_progress_from_skins_holes();

create or replace function public.touch_group_round_live_progress_from_skins_hole_scores()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round_game_skins_hole_id uuid := coalesce(new.round_game_skins_hole_id, old.round_game_skins_hole_id);
  v_round_id uuid;
begin
  select rg.round_id
  into v_round_id
  from public.round_game_skins_holes sh
  join public.round_games rg
    on rg.id = sh.round_game_id
  where sh.id = v_round_game_skins_hole_id;

  if v_round_id is not null and public.is_regular_group_round(v_round_id) then
    perform public.recompute_group_round_live_progress(v_round_id);
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists touch_group_round_live_progress_from_skins_hole_scores on public.round_game_skins_hole_scores;
create trigger touch_group_round_live_progress_from_skins_hole_scores
after insert or update or delete on public.round_game_skins_hole_scores
for each row
execute function public.touch_group_round_live_progress_from_skins_hole_scores();

create or replace function public.start_regular_group_round(
  p_round_date date,
  p_course_name text default null,
  p_participants jsonb default '[]'::jsonb,
  p_game_type text default 'standard',
  p_game_name text default null,
  p_buy_in_cents integer default null
)
returns table (
  round_id uuid,
  round_game_id uuid,
  current_official_hole integer,
  completed_official_hole integer
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_variable
declare
  v_actor uuid := auth.uid();
  v_new_round_id uuid;
  v_new_round_game_id uuid := null;
  v_participant jsonb;
  v_participant_order integer := 0;
  v_participant_count integer := 0;
  v_scorekeeper_count integer := 0;
  v_scorekeeper_user_id uuid := null;
  v_progress public.group_round_live_progress%rowtype;
begin
  if v_actor is null then
    raise exception 'Authentication required.';
  end if;

  if jsonb_typeof(coalesce(p_participants, '[]'::jsonb)) <> 'array' then
    raise exception 'Participants must be a JSON array.';
  end if;

  if p_game_type not in ('standard', 'bingo_bango_bongo', 'skins') then
    raise exception 'Unsupported regular group game type.';
  end if;

  for v_participant in
    select value
    from jsonb_array_elements(coalesce(p_participants, '[]'::jsonb))
  loop
    v_participant_count := v_participant_count + 1;
    if coalesce((v_participant ->> 'is_scorer')::boolean, false) then
      v_scorekeeper_count := v_scorekeeper_count + 1;
      v_scorekeeper_user_id := nullif(v_participant ->> 'user_id', '')::uuid;
    end if;
  end loop;

  if v_participant_count < 2 then
    raise exception 'Regular group rounds need at least two participants.';
  end if;

  if v_scorekeeper_count <> 1 then
    raise exception 'Regular group rounds need exactly one scorekeeper participant.';
  end if;

  if v_scorekeeper_user_id is distinct from v_actor then
    raise exception 'The signed-in user must be the scorekeeper when starting the group round.';
  end if;

  insert into public.rounds (
    course_name,
    round_date,
    tournament_id,
    created_by_user_id,
    scoring_user_id,
    round_mode,
    player_count,
    status
  )
  values (
    coalesce(nullif(trim(p_course_name), ''), 'Coal Creek'),
    coalesce(p_round_date, current_date),
    null,
    v_actor,
    v_actor,
    'solo',
    v_participant_count,
    'draft'
  )
  returning id
  into v_new_round_id;

  v_participant_order := 0;
  for v_participant in
    select value
    from jsonb_array_elements(coalesce(p_participants, '[]'::jsonb))
  loop
    v_participant_order := v_participant_order + 1;

    insert into public.round_participants (
      round_id,
      user_id,
      guest_profile_id,
      guest_first_name,
      guest_last_name,
      participant_order,
      is_scorer
    )
    values (
      v_new_round_id,
      nullif(v_participant ->> 'user_id', '')::uuid,
      nullif(v_participant ->> 'guest_profile_id', '')::uuid,
      nullif(v_participant ->> 'guest_first_name', ''),
      nullif(v_participant ->> 'guest_last_name', ''),
      coalesce((v_participant ->> 'participant_order')::integer, v_participant_order),
      coalesce((v_participant ->> 'is_scorer')::boolean, false)
    );

    if nullif(v_participant ->> 'user_id', '') is not null then
      insert into public.round_players (
        round_id,
        user_id,
        player_order,
        gross_total,
        is_scorer
      )
      values (
        v_new_round_id,
        nullif(v_participant ->> 'user_id', '')::uuid,
        coalesce((v_participant ->> 'participant_order')::integer, v_participant_order),
        0,
        coalesce((v_participant ->> 'is_scorer')::boolean, false)
      )
      on conflict on constraint round_players_round_id_user_id_key do update
      set
        player_order = excluded.player_order,
        is_scorer = excluded.is_scorer;
    end if;
  end loop;

  if p_game_type in ('bingo_bango_bongo', 'skins') then
    insert into public.round_games (
      round_id,
      game_type,
      status,
      created_by_user_id,
      name,
      buy_in_cents,
      config_json
    )
    values (
      v_new_round_id,
      p_game_type,
      'active',
      v_actor,
      coalesce(
        nullif(trim(p_game_name), ''),
        case
          when p_game_type = 'bingo_bango_bongo' then 'Group BBB'
          when p_game_type = 'skins' then 'Group Skins'
          else 'Group Round'
        end
      ),
      coalesce(p_buy_in_cents, 0),
      jsonb_build_object(
        'participant_count', v_participant_count,
        'source', 'start_regular_group_round'
      )
    )
    returning id
    into v_new_round_game_id;

    v_participant_order := 0;
    for v_participant in
      select value
      from jsonb_array_elements(coalesce(p_participants, '[]'::jsonb))
    loop
      v_participant_order := v_participant_order + 1;

      insert into public.round_game_participants (
        round_game_id,
        participant_id,
        user_id,
        display_name,
        seat_order,
        is_active
      )
      values (
        v_new_round_game_id,
        coalesce(nullif(v_participant ->> 'participant_id', ''), format('participant-%s', v_participant_order)),
        nullif(v_participant ->> 'user_id', '')::uuid,
        coalesce(
          nullif(v_participant ->> 'display_name', ''),
          nullif(trim(concat_ws(' ', v_participant ->> 'guest_first_name', v_participant ->> 'guest_last_name')), ''),
          'Player'
        ),
        coalesce((v_participant ->> 'participant_order')::integer, v_participant_order),
        true
      )
      on conflict on constraint round_game_participants_unique do update
      set
        user_id = excluded.user_id,
        display_name = excluded.display_name,
        seat_order = excluded.seat_order,
        is_active = excluded.is_active;
    end loop;
  end if;

  select *
  into v_progress
  from public.group_round_live_progress glp
  where glp.round_id = v_new_round_id;

  if not found then
    select *
    into v_progress
    from public.recompute_group_round_live_progress(v_new_round_id);
  end if;

  round_id := v_new_round_id;
  round_game_id := v_new_round_game_id;
  current_official_hole := v_progress.current_official_hole;
  completed_official_hole := v_progress.completed_official_hole;

  return next;
  return;
end;
$$;

comment on function public.start_regular_group_round(date, text, jsonb, text, text, integer) is
  'Scorekeeper-only start RPC for regular live group rounds. Creates the parent round, seated participants, optional BBB/Skins game row, and initial live progress so companion participants are joinable immediately.';

create or replace view public.v_group_round_live_progress as
select
  r.id as round_id,
  r.created_by_user_id,
  r.scoring_user_id,
  r.status,
  glp.current_official_hole,
  glp.completed_official_hole,
  glp.started_at,
  glp.updated_at
from public.rounds r
join public.group_round_live_progress glp
  on glp.round_id = r.id
where public.is_regular_group_round(r.id)
  and (
    auth.role() = 'service_role'
    or exists (
      select 1
      from public.round_participants rp
      where rp.round_id = r.id
        and rp.user_id = auth.uid()
    )
    or r.created_by_user_id = auth.uid()
    or coalesce(r.scoring_user_id, r.created_by_user_id) = auth.uid()
  );

comment on view public.v_group_round_live_progress is
  'Current-user live-progress surface for regular group rounds. Returns only the current participant or scorekeeper round state needed for companion entry gating.';

create or replace view public.v_group_round_participant_companion_access
as
select
  r.id as round_id,
  r.created_by_user_id,
  r.scoring_user_id,
  r.round_date,
  r.course_name,
  r.status,
  rp.id as round_participant_id,
  rp.user_id,
  rp.guest_profile_id,
  coalesce(
    nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
    nullif(trim(concat_ws(' ', ugp.first_name, ugp.last_name)), ''),
    nullif(trim(concat_ws(' ', rp.guest_first_name, rp.guest_last_name)), ''),
    'Player'
  ) as display_name,
  rp.participant_order,
  rp.is_scorer,
  rpc.id as companion_id,
  coalesce(rpc.wants_score_entry, false) as wants_score_entry,
  coalesce(rpc.wants_stats_entry, false) as wants_stats_entry,
  coalesce(rpc.watch_only, true) as watch_only,
  rpc.created_at as companion_created_at,
  rpc.updated_at as companion_updated_at,
  glp.current_official_hole as official_current_hole,
  glp.completed_official_hole as official_completed_hole,
  glp.started_at as live_progress_started_at,
  glp.updated_at as live_progress_updated_at
from public.rounds r
join public.round_participants rp
  on rp.round_id = r.id
left join public.round_participant_companions rpc
  on rpc.round_participant_id = rp.id
left join public.profiles p
  on p.id = rp.user_id
left join public.user_guest_profiles ugp
  on ugp.id = rp.guest_profile_id
left join public.group_round_live_progress glp
  on glp.round_id = r.id
where public.is_regular_group_round(r.id)
  and (
    auth.uid() = rp.user_id
    or auth.role() = 'service_role'
  )
  and rp.user_id is not null;

comment on view public.v_group_round_participant_companion_access is
  'Current-user companion access surface for regular group rounds, including participant mode selection plus current and completed official hole progress.';

alter table public.group_round_live_progress enable row level security;

drop policy if exists "group_round_live_progress_select_participants_or_scorekeeper" on public.group_round_live_progress;
create policy "group_round_live_progress_select_participants_or_scorekeeper"
on public.group_round_live_progress
for select
to authenticated
using (
  exists (
    select 1
    from public.round_participants rp
    where rp.round_id = group_round_live_progress.round_id
      and rp.user_id = auth.uid()
  )
  or exists (
    select 1
    from public.rounds r
    where r.id = group_round_live_progress.round_id
      and (r.created_by_user_id = auth.uid() or coalesce(r.scoring_user_id, r.created_by_user_id) = auth.uid())
  )
);

drop policy if exists "group_round_live_progress_insert_scorekeeper" on public.group_round_live_progress;
create policy "group_round_live_progress_insert_scorekeeper"
on public.group_round_live_progress
for insert
to authenticated
with check (
  exists (
    select 1
    from public.rounds r
    where r.id = group_round_live_progress.round_id
      and (r.created_by_user_id = auth.uid() or coalesce(r.scoring_user_id, r.created_by_user_id) = auth.uid())
  )
);

drop policy if exists "group_round_live_progress_update_scorekeeper" on public.group_round_live_progress;
create policy "group_round_live_progress_update_scorekeeper"
on public.group_round_live_progress
for update
to authenticated
using (
  exists (
    select 1
    from public.rounds r
    where r.id = group_round_live_progress.round_id
      and (r.created_by_user_id = auth.uid() or coalesce(r.scoring_user_id, r.created_by_user_id) = auth.uid())
  )
)
with check (
  exists (
    select 1
    from public.rounds r
    where r.id = group_round_live_progress.round_id
      and (r.created_by_user_id = auth.uid() or coalesce(r.scoring_user_id, r.created_by_user_id) = auth.uid())
  )
);

drop policy if exists "group_round_live_progress_delete_scorekeeper" on public.group_round_live_progress;
create policy "group_round_live_progress_delete_scorekeeper"
on public.group_round_live_progress
for delete
to authenticated
using (
  exists (
    select 1
    from public.rounds r
    where r.id = group_round_live_progress.round_id
      and (r.created_by_user_id = auth.uid() or coalesce(r.scoring_user_id, r.created_by_user_id) = auth.uid())
  )
);
