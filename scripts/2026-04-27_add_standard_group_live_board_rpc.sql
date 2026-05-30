create or replace function public.get_standard_group_live_board(p_round_id uuid)
returns table (
  round_id uuid,
  round_participant_id uuid,
  user_id uuid,
  guest_profile_id uuid,
  display_name text,
  participant_order integer,
  is_scorer boolean,
  holes_completed integer,
  gross_total integer,
  hole_score_row_count integer,
  standing_rank integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_round record;
begin
  if p_round_id is null then
    raise exception 'Round id is required.';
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
    and public.is_regular_group_round(r.id);

  if not found then
    raise exception 'Regular group round not found.';
  end if;

  if auth.role() <> 'service_role' then
    if not (
      v_round.created_by_user_id = v_actor
      or v_round.scoring_user_id = v_actor
      or exists (
        select 1
        from public.round_participants rp
        where rp.round_id = p_round_id
          and rp.user_id = v_actor
      )
      or exists (
        select 1
        from public.v_group_round_participant_companion_access access
        where access.round_id = p_round_id
          and access.user_id = v_actor
      )
    ) then
      raise exception 'Not allowed to view this standard group live board.';
    end if;
  end if;

  return query
  with score_totals as (
    select count(*)::integer as hole_score_row_count
    from public.hole_scores hs
    where hs.round_id = p_round_id
  ),
  participant_scores as (
    select
      hs.round_id,
      hs.user_id,
      count(distinct hs.hole_number)::integer as holes_completed,
      sum(hs.strokes)::integer as gross_total
    from public.hole_scores hs
    where hs.round_id = p_round_id
    group by hs.round_id, hs.user_id
  ),
  participant_rows as (
    select
      rp.round_id,
      rp.id as round_participant_id,
      rp.user_id,
      rp.guest_profile_id,
      coalesce(
        nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
        nullif(trim(concat_ws(' ', ugp.first_name, ugp.last_name)), ''),
        nullif(trim(concat_ws(' ', rp.guest_first_name, rp.guest_last_name)), ''),
        'Player'
      ) as display_name,
      rp.participant_order::integer as participant_order,
      rp.is_scorer,
      coalesce(ps.holes_completed, 0) as holes_completed,
      coalesce(ps.gross_total, 0) as gross_total
    from public.round_participants rp
    left join participant_scores ps
      on ps.round_id = rp.round_id
     and ps.user_id = rp.user_id
    left join public.profiles p
      on p.id = rp.user_id
    left join public.user_guest_profiles ugp
      on ugp.id = rp.guest_profile_id
    where rp.round_id = p_round_id
  )
  select
    pr.round_id,
    pr.round_participant_id,
    pr.user_id,
    pr.guest_profile_id,
    pr.display_name,
      pr.participant_order,
      pr.is_scorer,
      pr.holes_completed,
      pr.gross_total,
      st.hole_score_row_count,
      row_number() over (
        order by
          pr.holes_completed desc,
        pr.gross_total asc,
        pr.participant_order asc,
        pr.display_name asc
    )::integer as standing_rank
  from participant_rows pr
  cross join score_totals st
  order by
    standing_rank asc;
end;
$$;

grant execute on function public.get_standard_group_live_board(uuid) to authenticated;
grant execute on function public.get_standard_group_live_board(uuid) to service_role;

comment on function public.get_standard_group_live_board(uuid) is
  'Participant-safe standard casual group live board surface. Returns seated round_participants plus official hole_scores for a regular group round when the current user is the scorekeeper, round creator, or a seated app-user participant.';
