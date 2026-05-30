-- Align companion mismatch resolution eligibility with actual persisted regular
-- round completion, not only parent round status text.
--
-- BBB history can be visible from saved game data even when the parent
-- `rounds.status` has not yet been promoted to a completed/submitted state.
-- Companion mismatch resolution should allow review once the official scoring
-- data for the round is truly complete.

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
  v_is_reviewable boolean := false;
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

  v_is_reviewable := (
    coalesce(v_round.status, '') in ('completed', 'confirmed', 'finalized', 'submitted')
    or v_round.submitted_at is not null
    or public.compute_group_round_completed_hole(p_round_id) >= 18
  );

  if not v_is_reviewable then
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
  'Scorekeeper-owned post-round companion mismatch resolver. Review is allowed once the round is marked complete/submitted or official persisted scoring shows all 18 holes complete for standard, BBB, or Skins.';
