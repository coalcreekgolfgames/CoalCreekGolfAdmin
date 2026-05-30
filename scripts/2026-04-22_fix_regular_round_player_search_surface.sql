-- Canonical backend search surface for Expo regular-round group setup.
--
-- This RPC is shared by standard casual group rounds, BBB, and Skins. Keep the
-- returned columns stable for Expo and keep Golf/tournament add-on concepts out
-- of this search surface.

create or replace function public.search_regular_round_players(
  p_owner_user_id uuid,
  p_search text default null,
  p_limit integer default 25
)
returns table (
  source_type text,
  source_priority integer,
  user_id uuid,
  guest_profile_id uuid,
  display_name text,
  first_name text,
  last_name text,
  is_guest boolean
)
language sql
stable
security invoker
as $fn$
  with params as (
    select
      p_owner_user_id as owner_user_id,
      nullif(lower(trim(coalesce(p_search, ''))), '') as normalized_search,
      greatest(1, least(coalesce(p_limit, 25), 100)) as normalized_limit
  ),
  candidate_players as (
    -- Saved backend guests owned by the signed-in user are the primary guest source.
    select
      'guest_profile'::text as source_type,
      10 as source_priority,
      null::uuid as user_id,
      ugp.id as guest_profile_id,
      nullif(trim(concat_ws(' ', ugp.first_name, ugp.last_name)), '') as display_name,
      nullif(trim(coalesce(ugp.first_name, '')), '') as first_name,
      nullif(trim(coalesce(ugp.last_name, '')), '') as last_name,
      true as is_guest
    from public.user_guest_profiles ugp
    cross join params prm
    where ugp.owner_user_id = prm.owner_user_id
      and coalesce(ugp.is_active, true) = true

    union all

    -- Prior non-tournament round participants from rounds owned/scored by this user.
    select
      case when rp.user_id is not null then 'round_participant' else 'round_participant_guest' end as source_type,
      20 as source_priority,
      rp.user_id,
      rp.guest_profile_id,
      case
        when rp.user_id is not null then nullif(trim(concat_ws(' ', p.first_name, p.last_name)), '')
        else coalesce(
          nullif(trim(concat_ws(' ', ugp.first_name, ugp.last_name)), ''),
          nullif(trim(concat_ws(' ', rp.guest_first_name, rp.guest_last_name)), '')
        )
      end as display_name,
      case
        when rp.user_id is not null then nullif(trim(coalesce(p.first_name, '')), '')
        else coalesce(nullif(trim(coalesce(ugp.first_name, '')), ''), nullif(trim(coalesce(rp.guest_first_name, '')), ''))
      end as first_name,
      case
        when rp.user_id is not null then nullif(trim(coalesce(p.last_name, '')), '')
        else coalesce(nullif(trim(coalesce(ugp.last_name, '')), ''), nullif(trim(coalesce(rp.guest_last_name, '')), ''))
      end as last_name,
      rp.user_id is null as is_guest
    from public.round_participants rp
    join public.rounds r
      on r.id = rp.round_id
    cross join params prm
    left join public.profiles p
      on p.id = rp.user_id
    left join public.user_guest_profiles ugp
      on ugp.id = rp.guest_profile_id
     and ugp.owner_user_id = prm.owner_user_id
    where r.round_mode is distinct from 'tournament'
      and (r.created_by_user_id = prm.owner_user_id or r.scoring_user_id = prm.owner_user_id)
      and (
        rp.user_id is not null
        or rp.guest_profile_id is not null
        or nullif(trim(coalesce(rp.guest_first_name, '')), '') is not null
        or nullif(trim(coalesce(rp.guest_last_name, '')), '') is not null
      )

    union all

    -- App users are available as existing players by name.
    select
      'profile'::text as source_type,
      30 as source_priority,
      p.id as user_id,
      null::uuid as guest_profile_id,
      nullif(trim(concat_ws(' ', p.first_name, p.last_name)), '') as display_name,
      nullif(trim(coalesce(p.first_name, '')), '') as first_name,
      nullif(trim(coalesce(p.last_name, '')), '') as last_name,
      false as is_guest
    from public.profiles p
    where nullif(trim(coalesce(p.first_name, '')), '') is not null
       or nullif(trim(coalesce(p.last_name, '')), '') is not null

    union all

    -- App users seen through active tournament rosters remain searchable by name,
    -- but this does not expose or mutate tournament add-ons.
    select
      'tournament_player'::text as source_type,
      40 as source_priority,
      tp.user_id,
      null::uuid as guest_profile_id,
      nullif(trim(concat_ws(' ', p.first_name, p.last_name)), '') as display_name,
      nullif(trim(coalesce(p.first_name, '')), '') as first_name,
      nullif(trim(coalesce(p.last_name, '')), '') as last_name,
      false as is_guest
    from public.tournament_players tp
    join public.profiles p
      on p.id = tp.user_id
    where coalesce(tp.is_active, true) = true
  ),
  normalized_candidates as (
    select
      cp.source_type,
      cp.source_priority,
      cp.user_id,
      cp.guest_profile_id,
      coalesce(
        cp.display_name,
        nullif(trim(concat_ws(' ', cp.first_name, cp.last_name)), ''),
        'Player'
      ) as display_name,
      coalesce(
        cp.first_name,
        nullif(split_part(coalesce(cp.display_name, ''), ' ', 1), ''),
        'Player'
      ) as first_name,
      coalesce(
        cp.last_name,
        nullif(trim(substr(coalesce(cp.display_name, ''), length(split_part(coalesce(cp.display_name, ''), ' ', 1)) + 1)), ''),
        ''
      ) as last_name,
      cp.is_guest,
      lower(trim(coalesce(cp.first_name, ''))) as normalized_first_name,
      lower(trim(coalesce(cp.last_name, ''))) as normalized_last_name,
      lower(trim(coalesce(cp.display_name, nullif(trim(concat_ws(' ', cp.first_name, cp.last_name)), ''), ''))) as normalized_display_name
    from candidate_players cp
    where cp.display_name is not null
       or cp.first_name is not null
       or cp.last_name is not null
  ),
  filtered_candidates as (
    select
      nc.*,
      row_number() over (
        partition by
          case
            when nc.user_id is not null then 'user:' || nc.user_id::text
            when nc.guest_profile_id is not null then 'guest:' || nc.guest_profile_id::text
            else 'name:' || nc.normalized_first_name || '|' || nc.normalized_last_name
          end
        order by
          nc.source_priority asc,
          nc.display_name asc,
          coalesce(nc.user_id::text, nc.guest_profile_id::text, '') asc
      ) as dedupe_rank
    from normalized_candidates nc
    cross join params prm
    where prm.normalized_search is null
       or nc.normalized_first_name like '%' || prm.normalized_search || '%'
       or nc.normalized_last_name like '%' || prm.normalized_search || '%'
       or nc.normalized_display_name like '%' || prm.normalized_search || '%'
  )
  select
    fc.source_type,
    fc.source_priority,
    fc.user_id,
    fc.guest_profile_id,
    fc.display_name,
    fc.first_name,
    fc.last_name,
    fc.is_guest
  from filtered_candidates fc
  where fc.dedupe_rank = 1
  order by
    fc.source_priority asc,
    fc.display_name asc,
    fc.first_name asc,
    fc.last_name asc
  limit (select normalized_limit from params);
$fn$;

comment on function public.search_regular_round_players(uuid, text, integer) is
  'Shared backend-first player search for Expo regular-round group setup: standard casual group, BBB, and Skins. Returns app users, owner saved guest profiles, and prior non-tournament round participants in one stable snake_case model.';
