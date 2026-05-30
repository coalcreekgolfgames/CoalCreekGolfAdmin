create or replace function public.sync_standard_group_participant_hole_mirror(
  p_round_id uuid,
  p_hole_number integer
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_round record;
  v_mirrored_count integer := 0;
begin
  if p_round_id is null then
    raise exception 'Round id is required.';
  end if;

  if p_hole_number is null or p_hole_number < 1 or p_hole_number > 18 then
    raise exception 'Hole number must be between 1 and 18.';
  end if;

  if v_actor is null and auth.role() <> 'service_role' then
    raise exception 'Authentication required.';
  end if;

  select
    r.id,
    r.created_by_user_id,
    r.scoring_user_id
  into v_round
  from public.rounds r
  where r.id = p_round_id
    and public.is_regular_group_round(r.id)
    and not exists (
      select 1
      from public.round_games rg
      where rg.round_id = r.id
        and rg.game_type in ('bingo_bango_bongo', 'skins')
    );

  if not found then
    raise exception 'Standard regular group round not found.';
  end if;

  if auth.role() <> 'service_role' then
    if not (
      v_round.created_by_user_id = v_actor
      or v_round.scoring_user_id = v_actor
      or exists (
        select 1
        from public.group_round_live_progress glp
        where glp.round_id = p_round_id
          and glp.scoring_user_id = v_actor
      )
      or exists (
        select 1
        from public.round_participants rp
        where rp.round_id = p_round_id
          and rp.user_id = v_actor
          and rp.is_scorer = true
      )
    ) then
      raise exception 'Only the official scorekeeper can sync standard group participant hole mirrors.';
    end if;
  end if;

  with source_rows as (
    select
      rp.round_id,
      rp.id as round_participant_id,
      hs.hole_number,
      hs.strokes
    from public.hole_scores hs
    join public.round_participants rp
      on rp.round_id = hs.round_id
     and rp.user_id = hs.user_id
    where hs.round_id = p_round_id
      and hs.hole_number = p_hole_number
      and hs.user_id is not null
  ),
  upserted as (
    insert into public.round_participant_hole_scores (
      round_id,
      round_participant_id,
      hole_number,
      strokes
    )
    select
      sr.round_id,
      sr.round_participant_id,
      sr.hole_number,
      sr.strokes
    from source_rows sr
    on conflict (round_id, round_participant_id, hole_number)
    do update
      set strokes = excluded.strokes,
          updated_at = timezone('utc', now())
    returning 1
  )
  select count(*)::integer
  into v_mirrored_count
  from upserted;

  return coalesce(v_mirrored_count, 0);
end;
$$;

grant execute on function public.sync_standard_group_participant_hole_mirror(uuid, integer) to authenticated;
grant execute on function public.sync_standard_group_participant_hole_mirror(uuid, integer) to service_role;

comment on function public.sync_standard_group_participant_hole_mirror(uuid, integer) is
  'Scorekeeper-only mirror sync for standard regular group rounds. Copies official hole_scores into round_participant_hole_scores for one round and hole.';
