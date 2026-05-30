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
as $fn$
  with params as (
    select
      nullif(lower(trim(coalesce(p_search, ''))), '') as normalized_search,
      greatest(1, least(coalesce(p_limit, 25), 100)) as normalized_limit
  ),
  candidate_players as (
    select
      'profile'::text as source_type,
      1 as source_priority,
      p.id as user_id,
      null::uuid as guest_profile_id,
      nullif(trim(concat(coalesce(p.first_name, ''), ' ', coalesce(p.last_name, ''))), '') as display_name,
      nullif(trim(coalesce(p.first_name, '')), '') as first_name,
      nullif(trim(coalesce(p.last_name, '')), '') as last_name,
      false as is_guest
    from public.profiles p
    where nullif(trim(coalesce(p.first_name, '')), '') is not null
       or nullif(trim(coalesce(p.last_name, '')), '') is not null

    union all

    select
      'tournament_player'::text as source_type,
      2 as source_priority,
      tp.user_id,
      null::uuid as guest_profile_id,
      nullif(trim(concat(coalesce(p.first_name, ''), ' ', coalesce(p.last_name, ''))), '') as display_name,
      nullif(trim(coalesce(p.first_name, '')), '') as first_name,
      nullif(trim(coalesce(p.last_name, '')), '') as last_name,
      false as is_guest
    from public.tournament_players tp
    join public.profiles p
      on p.id = tp.user_id
    where coalesce(tp.is_active, true) = true

    union all

    select
      case when rp.user_id is not null then 'round_participant' else 'round_participant_guest' end as source_type,
      3 as source_priority,
      rp.user_id,
      rp.guest_profile_id,
      case
        when rp.user_id is not null then nullif(trim(concat(coalesce(p.first_name, ''), ' ', coalesce(p.last_name, ''))), '')
        else nullif(trim(concat(coalesce(rp.guest_first_name, ''), ' ', coalesce(rp.guest_last_name, ''))), '')
      end as display_name,
      case
        when rp.user_id is not null then nullif(trim(coalesce(p.first_name, '')), '')
        else nullif(trim(coalesce(rp.guest_first_name, '')), '')
      end as first_name,
      case
        when rp.user_id is not null then nullif(trim(coalesce(p.last_name, '')), '')
        else nullif(trim(coalesce(rp.guest_last_name, '')), '')
      end as last_name,
      rp.user_id is null as is_guest
    from public.round_participants rp
    left join public.profiles p
      on p.id = rp.user_id
    where (
      rp.user_id is not null
      or nullif(trim(coalesce(rp.guest_first_name, '')), '') is not null
      or nullif(trim(coalesce(rp.guest_last_name, '')), '') is not null
    )

    union all

    select
      'guest_profile'::text as source_type,
      4 as source_priority,
      null::uuid as user_id,
      ugp.id as guest_profile_id,
      nullif(trim(concat(coalesce(ugp.first_name, ''), ' ', coalesce(ugp.last_name, ''))), '') as display_name,
      nullif(trim(coalesce(ugp.first_name, '')), '') as first_name,
      nullif(trim(coalesce(ugp.last_name, '')), '') as last_name,
      true as is_guest
    from public.user_guest_profiles ugp
    where ugp.owner_user_id = p_owner_user_id
      and coalesce(ugp.is_active, true) = true
  ),
  normalized_candidates as (
    select
      cp.source_type,
      cp.source_priority,
      cp.user_id,
      cp.guest_profile_id,
      coalesce(
        cp.display_name,
        nullif(trim(concat(coalesce(cp.first_name, ''), ' ', coalesce(cp.last_name, ''))), ''),
        'Player'
      ) as display_name,
      coalesce(cp.first_name, split_part(coalesce(cp.display_name, ''), ' ', 1), 'Player') as first_name,
      coalesce(cp.last_name, nullif(trim(substr(coalesce(cp.display_name, ''), length(split_part(coalesce(cp.display_name, ''), ' ', 1)) + 1)), ''), '') as last_name,
      cp.is_guest,
      lower(trim(coalesce(cp.first_name, ''))) as normalized_first_name,
      lower(trim(coalesce(cp.last_name, ''))) as normalized_last_name,
      lower(trim(coalesce(cp.display_name, ''))) as normalized_display_name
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
  cross join params prm
  where fc.dedupe_rank = 1
  order by
    fc.source_priority asc,
    fc.display_name asc,
    fc.first_name asc,
    fc.last_name asc
  limit (select normalized_limit from params);
$fn$;

comment on function public.search_regular_round_players(uuid, text, integer) is
  'Unified backend player search for regular rounds and future side games. Searches profiles first, then prior tournament players, then prior regular-round participants, then owner guest profiles.';
