-- Phase 2 companion support: post-round mismatch review and correction.
--
-- Participant cross-card scores remain separate during the round. This adds a
-- shared review surface and a scorer-owned resolution/correction path after the
-- official group round is complete.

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

create table if not exists public.round_participant_score_mismatch_resolutions (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  round_participant_id uuid not null references public.round_participants(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  hole_number integer not null,
  resolution_status text not null,
  official_strokes_at_review integer null,
  participant_strokes_at_review integer null,
  corrected_strokes integer null,
  reviewed_by_user_id uuid not null references public.profiles(id) on delete restrict,
  notes text null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint round_participant_score_mismatch_resolutions_status_check check (
    resolution_status in ('reviewed', 'corrected', 'accepted_as_official')
  ),
  constraint round_participant_score_mismatch_resolutions_hole_range check (hole_number between 1 and 18),
  constraint round_participant_score_mismatch_resolutions_official_positive check (
    official_strokes_at_review is null or official_strokes_at_review > 0
  ),
  constraint round_participant_score_mismatch_resolutions_participant_positive check (
    participant_strokes_at_review is null or participant_strokes_at_review > 0
  ),
  constraint round_participant_score_mismatch_resolutions_corrected_positive check (
    corrected_strokes is null or corrected_strokes > 0
  ),
  constraint round_participant_score_mismatch_resolutions_notes_not_blank check (
    notes is null or length(trim(notes)) > 0
  ),
  constraint round_participant_score_mismatch_resolutions_unique unique (round_id, round_participant_id, hole_number)
);

create index if not exists round_participant_score_mismatch_resolutions_round_idx
  on public.round_participant_score_mismatch_resolutions(round_id);

create index if not exists round_participant_score_mismatch_resolutions_user_round_idx
  on public.round_participant_score_mismatch_resolutions(user_id, round_id);

create index if not exists round_participant_score_mismatch_resolutions_reviewer_idx
  on public.round_participant_score_mismatch_resolutions(reviewed_by_user_id);

comment on table public.round_participant_score_mismatch_resolutions is
  'Post-round review state for companion cross-card score mismatches. Records review outcome without making companion scores official automatically.';

comment on column public.round_participant_score_mismatch_resolutions.resolution_status is
  'Reviewed outcome: reviewed, corrected, or accepted_as_official. no_mismatch and mismatch_exists are derived in the mismatch view.';

comment on index public.round_participant_score_mismatch_resolutions_unique is
  'Retry-safe resolution upsert target by round participant and hole.';

create or replace function public.validate_round_participant_score_mismatch_resolution()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  participant_record record;
begin
  select
    rp.round_id,
    rp.user_id,
    r.round_mode
  into participant_record
  from public.round_participants rp
  join public.rounds r
    on r.id = rp.round_id
  where rp.id = new.round_participant_id;

  if not found then
    raise exception 'Round participant not found for mismatch resolution.';
  end if;

  if participant_record.round_id <> new.round_id then
    raise exception 'Resolution round_id must match round participant round_id.';
  end if;

  if participant_record.user_id is null or participant_record.user_id <> new.user_id then
    raise exception 'Resolution user_id must match the app-user round participant.';
  end if;

  if participant_record.round_mode <> 'casual_group' then
    raise exception 'Mismatch review is only supported for regular group rounds.';
  end if;

  if new.resolution_status = 'corrected' and new.corrected_strokes is null then
    raise exception 'corrected_strokes is required when resolution_status is corrected.';
  end if;

  return new;
end;
$$;

drop trigger if exists validate_round_participant_score_mismatch_resolutions
  on public.round_participant_score_mismatch_resolutions;
create trigger validate_round_participant_score_mismatch_resolutions
before insert or update on public.round_participant_score_mismatch_resolutions
for each row
execute function public.validate_round_participant_score_mismatch_resolution();

drop trigger if exists set_round_participant_score_mismatch_resolutions_updated_at
  on public.round_participant_score_mismatch_resolutions;
create trigger set_round_participant_score_mismatch_resolutions_updated_at
before update on public.round_participant_score_mismatch_resolutions
for each row
execute function public.set_row_updated_at();

create or replace view public.v_group_round_participant_score_mismatch_review
with (security_invoker = true)
as
with official_scores as (
  select
    hs.round_id,
    rp.id as round_participant_id,
    hs.user_id,
    hs.hole_number,
    hs.strokes as official_strokes,
    'standard'::text as official_score_source,
    hs.id as official_score_record_id,
    null::uuid as round_game_id
  from public.hole_scores hs
  join public.round_participants rp
    on rp.round_id = hs.round_id
   and rp.user_id = hs.user_id
  where hs.user_id is not null

  union all

  select
    rg.round_id,
    rp.id as round_participant_id,
    rgp.user_id,
    bbb_hole.hole_number,
    bbb_score.score as official_strokes,
    'bingo_bango_bongo'::text as official_score_source,
    bbb_score.id as official_score_record_id,
    rg.id as round_game_id
  from public.round_games rg
  join public.round_game_participants rgp
    on rgp.round_game_id = rg.id
  join public.round_participants rp
    on rp.round_id = rg.round_id
   and rp.user_id = rgp.user_id
  join public.round_game_bbb_holes bbb_hole
    on bbb_hole.round_game_id = rg.id
  join public.round_game_bbb_hole_scores bbb_score
    on bbb_score.round_game_bbb_hole_id = bbb_hole.id
   and bbb_score.participant_id = rgp.participant_id
  where rg.game_type = 'bingo_bango_bongo'
    and rgp.user_id is not null

  union all

  select
    rg.round_id,
    rp.id as round_participant_id,
    rgp.user_id,
    skins_hole.hole_number,
    skins_score.score as official_strokes,
    'skins'::text as official_score_source,
    skins_score.id as official_score_record_id,
    rg.id as round_game_id
  from public.round_games rg
  join public.round_game_participants rgp
    on rgp.round_game_id = rg.id
  join public.round_participants rp
    on rp.round_id = rg.round_id
   and rp.user_id = rgp.user_id
  join public.round_game_skins_holes skins_hole
    on skins_hole.round_game_id = rg.id
  join public.round_game_skins_hole_scores skins_score
    on skins_score.round_game_skins_hole_id = skins_hole.id
   and skins_score.participant_id = rgp.participant_id
  where rg.game_type = 'skins'
    and rgp.user_id is not null
)
select
  rpcs.id as cross_card_score_id,
  rpcs.companion_id,
  rpcs.round_id,
  rpcs.round_participant_id,
  rpcs.user_id,
  coalesce(
    nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
    nullif(trim(concat_ws(' ', rp.guest_first_name, rp.guest_last_name)), ''),
    'Player'
  ) as display_name,
  rp.participant_order,
  rpcs.hole_number,
  os.official_strokes,
  rpcs.strokes as participant_strokes,
  os.official_score_source,
  os.official_score_record_id,
  os.round_game_id,
  case
    when os.official_strokes is null then null
    else rpcs.strokes - os.official_strokes
  end as score_delta,
  (os.official_strokes is distinct from rpcs.strokes) as mismatch_exists,
  res.id as resolution_id,
  case
    when os.official_strokes is not distinct from rpcs.strokes then 'no_mismatch'
    when res.resolution_status is not null then res.resolution_status
    else 'mismatch_exists'
  end as review_status,
  res.resolution_status,
  res.official_strokes_at_review,
  res.participant_strokes_at_review,
  res.corrected_strokes,
  res.reviewed_by_user_id,
  res.notes as resolution_notes,
  res.created_at as resolution_created_at,
  res.updated_at as resolution_updated_at,
  rpcs.notes as participant_notes,
  rpcs.created_at as participant_score_created_at,
  rpcs.updated_at as participant_score_updated_at
from public.round_participant_cross_card_scores rpcs
join public.round_participants rp
  on rp.id = rpcs.round_participant_id
left join public.profiles p
  on p.id = rpcs.user_id
left join official_scores os
  on os.round_id = rpcs.round_id
 and os.round_participant_id = rpcs.round_participant_id
 and os.user_id = rpcs.user_id
 and os.hole_number = rpcs.hole_number
left join public.round_participant_score_mismatch_resolutions res
  on res.round_id = rpcs.round_id
 and res.round_participant_id = rpcs.round_participant_id
 and res.hole_number = rpcs.hole_number;

comment on view public.v_group_round_participant_score_mismatch_review is
  'Post-round companion review surface comparing official group scores to participant cross-card scores across standard, BBB, and Skins rounds.';

create or replace function public.resolve_group_round_participant_score_mismatch(
  p_round_id uuid,
  p_round_participant_id uuid,
  p_hole_number integer,
  p_resolution_status text,
  p_corrected_strokes integer default null,
  p_notes text default null,
  p_apply_official_correction boolean default true
)
returns public.round_participant_score_mismatch_resolutions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_round record;
  v_participant record;
  v_cross_card record;
  v_official_source text := null;
  v_official_strokes integer := null;
  v_bbb record;
  v_skins record;
  v_resolution public.round_participant_score_mismatch_resolutions;
begin
  if v_actor is null then
    raise exception 'Authentication required.';
  end if;

  if p_resolution_status not in ('reviewed', 'corrected', 'accepted_as_official') then
    raise exception 'Invalid resolution status.';
  end if;

  if p_hole_number < 1 or p_hole_number > 18 then
    raise exception 'Hole number must be between 1 and 18.';
  end if;

  if p_resolution_status = 'corrected' and (p_corrected_strokes is null or p_corrected_strokes <= 0) then
    raise exception 'A positive corrected score is required.';
  end if;

  select id, created_by_user_id, scoring_user_id, round_mode, status, submitted_at
  into v_round
  from public.rounds
  where id = p_round_id;

  if not found or v_round.round_mode <> 'casual_group' then
    raise exception 'Regular group round not found.';
  end if;

  if v_round.created_by_user_id <> v_actor and coalesce(v_round.scoring_user_id, v_round.created_by_user_id) <> v_actor then
    raise exception 'Only the official scorekeeper can resolve companion score mismatches.';
  end if;

  if coalesce(v_round.status, '') not in ('completed', 'confirmed', 'finalized', 'submitted')
    and v_round.submitted_at is null then
    raise exception 'Companion mismatch review is only available after the round is completed.';
  end if;

  select id, round_id, user_id
  into v_participant
  from public.round_participants
  where id = p_round_participant_id
    and round_id = p_round_id
    and user_id is not null;

  if not found then
    raise exception 'Registered round participant not found.';
  end if;

  select id, strokes
  into v_cross_card
  from public.round_participant_cross_card_scores
  where round_id = p_round_id
    and round_participant_id = p_round_participant_id
    and user_id = v_participant.user_id
    and hole_number = p_hole_number;

  if not found then
    raise exception 'Participant cross-card score not found for this hole.';
  end if;

  select hs.strokes
  into v_official_strokes
  from public.hole_scores hs
  where hs.round_id = p_round_id
    and hs.user_id = v_participant.user_id
    and hs.hole_number = p_hole_number;

  if found then
    v_official_source := 'standard';
  else
    if not exists (
      select 1
      from public.round_games rg
      where rg.round_id = p_round_id
        and rg.game_type in ('bingo_bango_bongo', 'skins')
    ) then
      v_official_source := 'standard';
    end if;

    select
      bh.id as hole_id,
      hs.id as score_id,
      hs.score,
      rgp.participant_id
    into v_bbb
    from public.round_games rg
    join public.round_game_participants rgp
      on rgp.round_game_id = rg.id
     and rgp.user_id = v_participant.user_id
    join public.round_game_bbb_holes bh
      on bh.round_game_id = rg.id
     and bh.hole_number = p_hole_number
    left join public.round_game_bbb_hole_scores hs
      on hs.round_game_bbb_hole_id = bh.id
     and hs.participant_id = rgp.participant_id
    where rg.round_id = p_round_id
      and rg.game_type = 'bingo_bango_bongo'
    limit 1;

    if found then
      v_official_source := 'bingo_bango_bongo';
      v_official_strokes := v_bbb.score;
    else
      select
        sh.id as hole_id,
        hs.id as score_id,
        hs.score,
        rgp.participant_id
      into v_skins
      from public.round_games rg
      join public.round_game_participants rgp
        on rgp.round_game_id = rg.id
       and rgp.user_id = v_participant.user_id
      join public.round_game_skins_holes sh
        on sh.round_game_id = rg.id
       and sh.hole_number = p_hole_number
      left join public.round_game_skins_hole_scores hs
        on hs.round_game_skins_hole_id = sh.id
       and hs.participant_id = rgp.participant_id
      where rg.round_id = p_round_id
        and rg.game_type = 'skins'
      limit 1;

      if found then
        v_official_source := 'skins';
        v_official_strokes := v_skins.score;
      end if;
    end if;
  end if;

  if p_resolution_status = 'corrected' and p_apply_official_correction then
    if v_official_source = 'standard' then
      insert into public.hole_scores (
        round_id,
        user_id,
        hole_number,
        strokes
      )
      values (
        p_round_id,
        v_participant.user_id,
        p_hole_number,
        p_corrected_strokes
      )
      on conflict (round_id, user_id, hole_number)
      do update set strokes = excluded.strokes;
    elsif v_official_source = 'bingo_bango_bongo' then
      insert into public.round_game_bbb_hole_scores (
        round_game_bbb_hole_id,
        participant_id,
        score
      )
      values (
        v_bbb.hole_id,
        v_bbb.participant_id,
        p_corrected_strokes
      )
      on conflict (round_game_bbb_hole_id, participant_id)
      do update set score = excluded.score;
    elsif v_official_source = 'skins' then
      insert into public.round_game_skins_hole_scores (
        round_game_skins_hole_id,
        participant_id,
        score
      )
      values (
        v_skins.hole_id,
        v_skins.participant_id,
        p_corrected_strokes
      )
      on conflict (round_game_skins_hole_id, participant_id)
      do update set score = excluded.score;
    else
      raise exception 'Official score source not found for this participant and hole.';
    end if;
  end if;

  insert into public.round_participant_score_mismatch_resolutions (
    round_id,
    round_participant_id,
    user_id,
    hole_number,
    resolution_status,
    official_strokes_at_review,
    participant_strokes_at_review,
    corrected_strokes,
    reviewed_by_user_id,
    notes
  )
  values (
    p_round_id,
    p_round_participant_id,
    v_participant.user_id,
    p_hole_number,
    p_resolution_status,
    v_official_strokes,
    v_cross_card.strokes,
    case when p_resolution_status = 'corrected' then p_corrected_strokes else null end,
    v_actor,
    p_notes
  )
  on conflict (round_id, round_participant_id, hole_number)
  do update set
    resolution_status = excluded.resolution_status,
    official_strokes_at_review = excluded.official_strokes_at_review,
    participant_strokes_at_review = excluded.participant_strokes_at_review,
    corrected_strokes = excluded.corrected_strokes,
    reviewed_by_user_id = excluded.reviewed_by_user_id,
    notes = excluded.notes
  returning * into v_resolution;

  return v_resolution;
end;
$$;

comment on function public.resolve_group_round_participant_score_mismatch(
  uuid,
  uuid,
  integer,
  text,
  integer,
  text,
  boolean
) is
  'Scorekeeper-owned post-round companion mismatch resolver. Can mark reviewed/accepted/corrected and, when corrected, apply the official score update to standard, BBB, or Skins score tables.';

alter table public.round_participant_score_mismatch_resolutions enable row level security;

drop policy if exists "round_participant_score_mismatch_resolutions_select_own_or_scorekeeper"
  on public.round_participant_score_mismatch_resolutions;
create policy "round_participant_score_mismatch_resolutions_select_own_or_scorekeeper"
on public.round_participant_score_mismatch_resolutions
for select
to authenticated
using (
  user_id = auth.uid()
  or exists (
    select 1
    from public.rounds r
    where r.id = round_participant_score_mismatch_resolutions.round_id
      and (r.created_by_user_id = auth.uid() or r.scoring_user_id = auth.uid())
  )
);

drop policy if exists "round_participant_score_mismatch_resolutions_insert_scorekeeper"
  on public.round_participant_score_mismatch_resolutions;
create policy "round_participant_score_mismatch_resolutions_insert_scorekeeper"
on public.round_participant_score_mismatch_resolutions
for insert
to authenticated
with check (
  reviewed_by_user_id = auth.uid()
  and exists (
    select 1
    from public.rounds r
    where r.id = round_participant_score_mismatch_resolutions.round_id
      and (r.created_by_user_id = auth.uid() or r.scoring_user_id = auth.uid())
  )
);

drop policy if exists "round_participant_score_mismatch_resolutions_update_scorekeeper"
  on public.round_participant_score_mismatch_resolutions;
create policy "round_participant_score_mismatch_resolutions_update_scorekeeper"
on public.round_participant_score_mismatch_resolutions
for update
to authenticated
using (
  exists (
    select 1
    from public.rounds r
    where r.id = round_participant_score_mismatch_resolutions.round_id
      and (r.created_by_user_id = auth.uid() or r.scoring_user_id = auth.uid())
  )
)
with check (
  reviewed_by_user_id = auth.uid()
  and exists (
    select 1
    from public.rounds r
    where r.id = round_participant_score_mismatch_resolutions.round_id
      and (r.created_by_user_id = auth.uid() or r.scoring_user_id = auth.uid())
  )
);
