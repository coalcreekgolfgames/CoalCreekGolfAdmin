import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

type LiveLeaderboardRow = {
  tournament_id: string
  entity_type?: string | null
  entity_id?: string | null
  user_id?: string | null
  team_id?: string | null
  first_name?: string | null
  last_name?: string | null
  display_name?: string | null
  flight_name?: string | null
  rounds_started?: number | null
  current_total_score?: number | null
  last_hole_entered?: number | null
  thru_label?: string | null
  leaderboard_status?: string | null
  overall_rank?: number | null
  flight_rank?: number | null
}

export type StablefordStandingsRow = {
  tournament_id: string
  user_id: string
  tournament_name?: string | null
  event_template?: string | null
  best_rounds_count?: number | null
  unlimited_rounds_allowed?: boolean | null
  first_name?: string | null
  last_name?: string | null
  display_name?: string | null
  submitted_rounds_count?: number | null
  counting_rounds_count?: number | null
  dropped_rounds_count?: number | null
  stableford_points_total?: number | null
  best_counting_round_total?: number | null
  overall_rank?: number | null
}

export type StablefordHoleTallyRow = {
  tournament_id: string
  user_id: string
  first_name?: string | null
  last_name?: string | null
  display_name?: string | null
  overall_rank?: number | null
  stableford_points_total?: number | null
  standing_counting_rounds_count?: number | null
  hole_number: number
  all_rounds_count?: number | null
  all_rounds_stroke_total?: number | null
  counting_rounds_count?: number | null
  counting_rounds_stroke_total?: number | null
}

type AvailablePlayerRow = {
  id: string
  first_name: string | null
  last_name: string | null
  email: string | null
  flight: string | null
  handicap: number | null
  member_status: string | null
  phone_number: string | null
  notes: string | null
  is_active: boolean
}

type LoaderDebugEntry = {
  query: string
  ok: boolean
  message: string
}

export type TournamentDetailsFields = {
  course_name?: string | null
  format_label?: string | null
  rules?: string | null
  check_in_info?: string | null
  prizing_notes?: string | null
  sponsor_notes?: string | null
  public_notes?: string | null
}

export type TournamentStablefordFields = {
  scoring_format?: string | null
  stableford_mode?: string | null
  stableford_modified_preset?: string | null
  handicap_enabled?: boolean | null
  hole_count?: number | null
  unlimited_rounds_allowed?: boolean | null
  best_rounds_count?: number | null
  reveal_special_hole_tallies_after_event?: boolean | null
}

export type StablefordHoleTalliesVisibilityResult = {
  is_visible: boolean
  hidden_reason: string | null
  hole_number: number
  tallies: StablefordHoleTallyRow[]
}

// TODO(db-migration): add Tournament Details columns to public.tournaments:
// course_name, format_label, rules, check_in_info, prizing_notes, sponsor_notes, public_notes.
// TODO(db-migration): add Stableford scaffolding to public.tournaments and
// public.tournament_special_hole_rules before relying on Stableford config in production.
// TODO(db-migration): add stableford_modified_preset to public.tournaments before
// relying on Modified Stableford preset selection in production.

function errorMessage(error: unknown) {
  if (!error) return 'Unknown error.'
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message
  if (typeof error === 'object' && 'message' in error) return String((error as any).message)
  return 'Unknown error.'
}

async function listAllAuthUsers(adminSupabase: ReturnType<typeof createAdminClient>) {
  const users: any[] = []
  let page = 1
  const perPage = 200

  while (true) {
    const { data, error } = await adminSupabase.auth.admin.listUsers({ page, perPage })
    if (error) throw error
    const batch = data?.users ?? []
    users.push(...batch)
    if (batch.length < perPage) break
    page += 1
  }

  return users
}

async function getAvailablePlayerDirectory(adminSupabase: ReturnType<typeof createAdminClient>) {
  const profilesRes = await adminSupabase
    .from('profiles')
    .select('id, first_name, last_name, email, flight, handicap, member_status, phone_number, notes, is_active')
    .order('last_name', { ascending: true })
    .order('first_name', { ascending: true })

  let authUsers: any[] = []
  let authUsersError: string | null = null

  try {
    authUsers = await listAllAuthUsers(adminSupabase)
  } catch (error) {
    authUsersError = error instanceof Error ? error.message : 'Auth user directory lookup failed.'
  }

  const profiles = profilesRes.data ?? []
  const profilesById = new Map(profiles.map((profile: any) => [profile.id, profile]))
  const rowsById = new Map<string, AvailablePlayerRow>()

  for (const authUser of authUsers) {
    const profile = profilesById.get(authUser.id)
    const email = String(profile?.email ?? authUser.email ?? '').trim() || null
    const firstName = profile?.first_name ?? authUser.user_metadata?.first_name ?? null
    const lastName = profile?.last_name ?? authUser.user_metadata?.last_name ?? null

    rowsById.set(authUser.id, {
      id: authUser.id,
      first_name: firstName,
      last_name: lastName,
      email,
      flight: profile?.flight ?? null,
      handicap: profile?.handicap ?? null,
      member_status: profile?.member_status ?? null,
      phone_number: profile?.phone_number ?? null,
      notes: profile?.notes ?? null,
      is_active: profile?.is_active ?? true,
    })
  }

  for (const profile of profiles) {
    if (rowsById.has(profile.id)) continue
    rowsById.set(profile.id, {
      id: profile.id,
      first_name: profile.first_name ?? null,
      last_name: profile.last_name ?? null,
      email: profile.email ?? null,
      flight: profile.flight ?? null,
      handicap: profile.handicap ?? null,
      member_status: profile.member_status ?? null,
      phone_number: profile.phone_number ?? null,
      notes: profile.notes ?? null,
      is_active: profile.is_active ?? true,
    })
  }

  const sourceParts = [
    authUsersError ? null : 'auth.admin.listUsers',
    profilesRes.error ? null : 'profiles',
  ].filter(Boolean)

  const errorParts = [
    authUsersError ? `Auth directory: ${authUsersError}` : null,
    profilesRes.error ? `Profiles: ${profilesRes.error.message}` : null,
  ].filter(Boolean)

  return {
    rows: Array.from(rowsById.values()).sort((a, b) =>
      `${a.last_name ?? ''}|${a.first_name ?? ''}|${a.email ?? ''}`.localeCompare(
        `${b.last_name ?? ''}|${b.first_name ?? ''}|${b.email ?? ''}`,
      ),
    ),
    sourceLabel: sourceParts.length > 0 ? sourceParts.join(' + ') : 'no player directory source',
    errorMessage: errorParts.length > 0 ? errorParts.join(' | ') : null,
  }
}

export async function getOwnedTournaments(ownerUserId: string) {
  const supabase = await createClient()

  // Keep the tournaments list query limited to stable core columns so `/tournaments`
  // continues working before Tournament Details migrations are applied everywhere.
  const { data, error } = await supabase
    .from('tournaments')
    .select(`
      id,
      owner_user_id,
      name,
      description,
      invite_code,
      start_date,
      end_date,
      status,
      confirmation_rule,
      created_at,
      event_category,
      event_template,
      format_type,
      start_mode,
      visibility,
      max_active_players,
      is_recurring,
      recurrence_rule,
      invite_code_active,
      allow_direct_add,
      birdie_pot_enabled,
      birdie_pot_share_mode,
      birdie_pot_amount,
      round_acceptance_rule,
      live_scoring_mode,
      leaderboard_visibility,
      skins_enabled,
      carry_balances_enabled,
      default_payout_mode
    `)
    .eq('owner_user_id', ownerUserId)
    .order('start_date', { ascending: false })

  if (error) throw error
  return data ?? []
}

export async function getOwnedTournamentById(ownerUserId: string, tournamentId: string) {
  const supabase = await createClient()

  // TODO(db-migration): Tournament Details view depends on these extra columns in
  // public.tournaments: course_name, format_label, rules, check_in_info,
  // prizing_notes, sponsor_notes, public_notes.
  const { data, error } = await supabase
    .from('tournaments')
    .select(`
      id,
      owner_user_id,
      name,
      description,
      invite_code,
      start_date,
      end_date,
      status,
      confirmation_rule,
      created_at,
      event_category,
      event_template,
      format_type,
      start_mode,
      visibility,
      max_active_players,
      is_recurring,
      recurrence_rule,
      invite_code_active,
      allow_direct_add,
      birdie_pot_enabled,
      birdie_pot_share_mode,
      birdie_pot_amount,
      round_acceptance_rule,
      live_scoring_mode,
      leaderboard_visibility,
      skins_enabled,
      carry_balances_enabled,
      default_payout_mode
      ,
      course_name,
      format_label,
      rules,
      check_in_info,
      prizing_notes,
      sponsor_notes,
      public_notes,
      scoring_format,
      stableford_mode,
      stableford_modified_preset,
      handicap_enabled,
      hole_count,
      unlimited_rounds_allowed,
      best_rounds_count,
      reveal_special_hole_tallies_after_event
    `)
    .eq('owner_user_id', ownerUserId)
    .eq('id', tournamentId)
    .single()

  if (error) throw error
  return data
}

export async function getOwnedTournamentBuilderData(ownerUserId: string, tournamentId: string) {
  const supabase = await createClient()
  const tournament = await getOwnedTournamentById(ownerUserId, tournamentId)

  const [teamsRes, pairingsRes] = await Promise.all([
    supabase
      .from('tournament_teams')
      .select('id, name, starting_hole')
      .eq('tournament_id', tournamentId)
      .order('name', { ascending: true }),
    supabase
      .from('tournament_pairings')
      .select('id, name, team_a_id, team_b_id, starting_hole')
      .eq('tournament_id', tournamentId)
      .order('id', { ascending: true }),
  ])

  if (teamsRes.error) throw teamsRes.error
  if (pairingsRes.error) throw pairingsRes.error

  return {
    tournament,
    teams: teamsRes.data ?? [],
    pairings: pairingsRes.data ?? [],
  }
}

async function arrayResultOrEmpty<T>(query: any): Promise<T[]> {
  const result = (await query) as { data: T[] | null; error: any }
  if (result.error) return [] as T[]
  return result.data ?? []
}

async function safeArrayQuery<T>(label: string, query: any) {
  try {
    const result = (await query) as { data: T[] | null; error: any }
    if (result.error) {
      return {
        data: [] as T[],
        debug: { query: label, ok: false, message: errorMessage(result.error) } satisfies LoaderDebugEntry,
      }
    }

    return {
      data: result.data ?? ([] as T[]),
      debug: { query: label, ok: true, message: `${(result.data ?? []).length} rows` } satisfies LoaderDebugEntry,
    }
  } catch (error) {
    return {
      data: [] as T[],
      debug: { query: label, ok: false, message: errorMessage(error) } satisfies LoaderDebugEntry,
    }
  }
}

export async function getTournamentControlCenterData(ownerUserId: string, tournamentId: string) {
  const tournament = await getOwnedTournamentById(ownerUserId, tournamentId)
  const adminSupabase = createAdminClient()

  const debug: LoaderDebugEntry[] = [
    { query: 'tournament basics', ok: true, message: `Tournament ${tournament.id} loaded` },
  ]

  const [tournamentPlayersResult, availableDirectoryResult, teamsResult, pairingsResult, playGroupsResult, stablefordRulesResult] = await Promise.all([
    safeArrayQuery(
      'roster',
      adminSupabase
        .from('tournament_players')
        .select('id, tournament_id, user_id, joined_at, is_active')
        .eq('tournament_id', tournamentId)
        .order('joined_at', { ascending: true }),
    ),
    (async () => {
      try {
        const result = await getAvailablePlayerDirectory(adminSupabase)
        return {
          data: result,
          debug: {
            query: 'available player directory',
            ok: !result.errorMessage,
            message: result.errorMessage ?? `${result.rows.length} rows from ${result.sourceLabel}`,
          } satisfies LoaderDebugEntry,
        }
      } catch (error) {
        return {
          data: {
            rows: [] as AvailablePlayerRow[],
            sourceLabel: 'available player directory failed',
            errorMessage: errorMessage(error),
          },
          debug: {
            query: 'available player directory',
            ok: false,
            message: errorMessage(error),
          } satisfies LoaderDebugEntry,
        }
      }
    })(),
    safeArrayQuery(
      'teams',
      adminSupabase
        .from('tournament_teams')
        .select('id, tournament_id, name, starting_hole')
        .eq('tournament_id', tournamentId)
        .order('starting_hole', { ascending: true })
        .order('name', { ascending: true }),
    ),
    safeArrayQuery(
      'pairings',
      adminSupabase
        .from('tournament_pairings')
        .select('id, tournament_id, team_a_id, team_b_id, starting_hole')
        .eq('tournament_id', tournamentId)
        .order('starting_hole', { ascending: true }),
    ),
    safeArrayQuery(
      'play groups',
      adminSupabase
        .from('play_groups')
        .select('id, owner_user_id, tournament_id, name, group_type, default_size, is_active, created_at, tee_time, starting_hole, display_order')
        .eq('tournament_id', tournamentId)
        .order('display_order', { ascending: true, nullsFirst: false })
        .order('tee_time', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: true }),
    ),
    safeArrayQuery(
      'stableford special hole rules',
      adminSupabase
        .from('tournament_special_hole_rules')
        .select('id, tournament_id, hole_number, must_hole_out, track_stroke_tally, created_at, updated_at')
        .eq('tournament_id', tournamentId)
        .order('hole_number', { ascending: true }),
    ),
  ])

  debug.push(
    tournamentPlayersResult.debug,
    availableDirectoryResult.debug,
    teamsResult.debug,
    pairingsResult.debug,
    playGroupsResult.debug,
    stablefordRulesResult.debug,
  )

  const tournamentPlayers = tournamentPlayersResult.data
  const availablePlayerDirectory = availableDirectoryResult.data
  const availableProfiles = availablePlayerDirectory.rows
  const teamsBase = teamsResult.data
  const pairings = pairingsResult.data
  const playGroupsBase = playGroupsResult.data
  const stablefordSpecialHoleRules = stablefordRulesResult.data

  const teamIds = teamsBase.map((team: any) => team.id)
  const playGroupIds = playGroupsBase.map((group: any) => group.id)

  const [teamMembersResult, playGroupMembersResult] = await Promise.all([
    teamIds.length > 0
      ? safeArrayQuery(
          'team members',
          adminSupabase
            .from('tournament_team_members')
            .select('id, team_id, user_id, member_order, is_active, role')
            .in('team_id', teamIds),
        )
      : Promise.resolve({
          data: [] as any[],
          debug: { query: 'team members', ok: true, message: 'Skipped because no teams exist' } satisfies LoaderDebugEntry,
        }),
    playGroupIds.length > 0
      ? safeArrayQuery(
          'play group members',
          adminSupabase
            .from('play_group_members')
            .select('id, group_id, user_id, guest_profile_id, guest_first_name, guest_last_name, seat_order, role, is_active, cross_card_target_user_id')
            .in('group_id', playGroupIds),
        )
      : Promise.resolve({
          data: [] as any[],
          debug: { query: 'play group members', ok: true, message: 'Skipped because no play groups exist' } satisfies LoaderDebugEntry,
        }),
  ])

  debug.push(teamMembersResult.debug, playGroupMembersResult.debug)

  const teamMembers = teamMembersResult.data
  const playGroupMembers = playGroupMembersResult.data

  const profilesById = new Map(availableProfiles.map((profile: any) => [profile.id, profile]))

  const roster = tournamentPlayers
    .map((row: any) => ({
      ...row,
      profile: row.profiles ?? profilesById.get(row.user_id) ?? null,
    }))
    .sort((a, b) => {
      const aLast = a.profile?.last_name ?? ''
      const bLast = b.profile?.last_name ?? ''
      const aFirst = a.profile?.first_name ?? ''
      const bFirst = b.profile?.first_name ?? ''
      return `${aLast}|${aFirst}`.localeCompare(`${bLast}|${bFirst}`)
    })

  const teamMembersByTeam = new Map<string, any[]>()
  for (const member of teamMembers as any[]) {
    const next = teamMembersByTeam.get(member.team_id) ?? []
    next.push({
      ...member,
      profile: profilesById.get(member.user_id) ?? null,
    })
    teamMembersByTeam.set(member.team_id, next)
  }

  const teams = teamsBase.map((team: any) => ({
    ...team,
    members: (teamMembersByTeam.get(team.id) ?? []).sort((a, b) => (a.member_order ?? 999) - (b.member_order ?? 999)),
  }))

  const playGroupMembersByGroup = new Map<string, any[]>()
  for (const member of playGroupMembers as any[]) {
    const next = playGroupMembersByGroup.get(member.group_id) ?? []
    next.push({
      ...member,
      profile: member.user_id ? profilesById.get(member.user_id) ?? null : null,
      crossCardTargetProfile: member.cross_card_target_user_id
        ? profilesById.get(member.cross_card_target_user_id) ?? null
        : null,
    })
    playGroupMembersByGroup.set(member.group_id, next)
  }

  const playGroups = playGroupsBase.map((group: any) => ({
    ...group,
    members: (playGroupMembersByGroup.get(group.id) ?? []).sort((a, b) => (a.seat_order ?? 999) - (b.seat_order ?? 999)),
  }))

  const teamAssignmentByUserId = new Map<string, string>()
  for (const team of teams) {
    const members = team.members ?? []
    for (const member of members) {
      if (!member.user_id || teamAssignmentByUserId.has(member.user_id)) continue
      const holeLabel = team.starting_hole ? `Hole ${team.starting_hole}` : 'No hole'
      teamAssignmentByUserId.set(member.user_id, `${team.name} (${holeLabel})`)
    }
  }

  const playGroupAssignmentByUserId = new Map<string, string>()
  for (const group of playGroups) {
    const members = group.members ?? []
    for (const member of members) {
      if (!member.user_id || playGroupAssignmentByUserId.has(member.user_id)) continue
      const teeLabel = group.tee_time ? String(group.tee_time).slice(0, 5) : 'No tee time'
      playGroupAssignmentByUserId.set(member.user_id, `${group.name} (${teeLabel})`)
    }
  }

  const rosterWithAssignments = roster.map((row) => {
    const assignmentLabel = tournament.format_type === 'individual_stroke_play'
      ? playGroupAssignmentByUserId.get(row.user_id) ?? null
      : teamAssignmentByUserId.get(row.user_id) ?? null

    return {
      ...row,
      isAssigned: Boolean(assignmentLabel),
      assignmentLabel,
    }
  })

  return {
    tournament,
    roster: rosterWithAssignments,
    availableProfiles,
    availableProfilesError: availablePlayerDirectory.errorMessage,
    availableProfilesSource: availablePlayerDirectory.sourceLabel,
    loaderDebug: debug,
    teams,
    pairings,
    playGroups,
    stablefordSpecialHoleRules,
  }
}

export async function getDashboardCounts(ownerUserId: string) {
  const supabase = await createClient()

  const { data: tournaments, error: tournamentsError } = await supabase
    .from('tournaments')
    .select('id, status')
    .eq('owner_user_id', ownerUserId)

  if (tournamentsError) throw tournamentsError

  const tournamentIds = (tournaments ?? []).map((t) => t.id)
  const activeTournaments = (tournaments ?? []).filter((t) => t.status === 'active').length

  if (tournamentIds.length === 0) {
    return {
      activeTournaments: 0,
      pendingRounds: 0,
      disputedRounds: 0,
    }
  }

  const [pendingRes, disputesRes] = await Promise.all([
    supabase
      .from('rounds')
      .select('id', { count: 'exact', head: true })
      .in('tournament_id', tournamentIds)
      .eq('status', 'pending_confirmation'),
    supabase
      .from('rounds')
      .select('id', { count: 'exact', head: true })
      .in('tournament_id', tournamentIds)
      .eq('status', 'disputed'),
  ])

  if (pendingRes.error) throw pendingRes.error
  if (disputesRes.error) throw disputesRes.error

  return {
    activeTournaments,
    pendingRounds: pendingRes.count ?? 0,
    disputedRounds: disputesRes.count ?? 0,
  }
}

export async function getTournamentLiveLeaderboard(ownerUserId: string, tournamentId: string) {
  const supabase = await createClient()
  await getOwnedTournamentById(ownerUserId, tournamentId)

  const { data, error } = await supabase
    .from('v_tournament_live_leaderboard')
    .select(`
      tournament_id,
      entity_type,
      entity_id,
      user_id,
      team_id,
      first_name,
      last_name,
      display_name,
      flight_name,
      rounds_started,
      current_total_score,
      last_hole_entered,
      thru_label,
      leaderboard_status,
      overall_rank,
      flight_rank
    `)
    .eq('tournament_id', tournamentId)

  if (error) throw error
  return (data ?? []) as LiveLeaderboardRow[]
}

export async function getTournamentStablefordStandings(ownerUserId: string, tournamentId: string) {
  const supabase = await createClient()
  await getOwnedTournamentById(ownerUserId, tournamentId)

  const { data, error } = await supabase
    .from('v_tournament_stableford_standings')
    .select(`
      tournament_id,
      user_id,
      tournament_name,
      event_template,
      best_rounds_count,
      unlimited_rounds_allowed,
      first_name,
      last_name,
      display_name,
      submitted_rounds_count,
      counting_rounds_count,
      dropped_rounds_count,
      stableford_points_total,
      best_counting_round_total,
      overall_rank
    `)
    .eq('tournament_id', tournamentId)
    .order('overall_rank', { ascending: true })

  if (error) throw error
  return (data ?? []) as StablefordStandingsRow[]
}

export async function getTournamentStablefordHoleTallies(
  ownerUserId: string,
  tournamentId: string,
  holeNumber = 6,
) : Promise<StablefordHoleTalliesVisibilityResult> {
  const supabase = await createClient()
  const tournament = await getOwnedTournamentById(ownerUserId, tournamentId)

  const revealAfterEvent = tournament.reveal_special_hole_tallies_after_event === true
  const today = new Date()
  const eventEndDate = tournament.end_date ? new Date(`${tournament.end_date}T23:59:59.999Z`) : null
  const eventComplete = eventEndDate ? today.getTime() > eventEndDate.getTime() : false

  if (revealAfterEvent && !eventComplete) {
    return {
      is_visible: false,
      hidden_reason: 'Special-hole tallies are hidden until the event window has ended.',
      hole_number: holeNumber,
      tallies: [],
    }
  }

  const { data, error } = await supabase
    .from('v_tournament_stableford_hole_tallies')
    .select(`
      tournament_id,
      user_id,
      first_name,
      last_name,
      display_name,
      overall_rank,
      stableford_points_total,
      standing_counting_rounds_count,
      hole_number,
      all_rounds_count,
      all_rounds_stroke_total,
      counting_rounds_count,
      counting_rounds_stroke_total
    `)
    .eq('tournament_id', tournamentId)
    .eq('hole_number', holeNumber)
    .order('overall_rank', { ascending: true })

  if (error) throw error
  return {
    is_visible: true,
    hidden_reason: null,
    hole_number: holeNumber,
    tallies: (data ?? []) as StablefordHoleTallyRow[],
  }
}

export async function getOwnedRoundQueueByStatus(
  ownerUserId: string,
  status: 'pending_confirmation' | 'disputed',
) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('rounds')
    .select(`
      id,
      tournament_id,
      round_date,
      course_name,
      round_mode,
      status,
      player_count,
      submitted_at,
      updated_at,
      tournaments!inner(
        id,
        name,
        owner_user_id
      )
    `)
    .eq('tournaments.owner_user_id', ownerUserId)
    .eq('status', status)
    .order('round_date', { ascending: false })

  if (error) throw error
  return data ?? []
}
