import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  TOURNAMENT_ADD_ON_DEFINITIONS,
  TOURNAMENT_ADD_ON_ORDER,
  type TournamentAddOnResultMode,
  type TournamentAddOnType,
} from '@/lib/tournaments/add-ons'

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

export type TournamentListSummary = {
  id: string
  owner_user_id: string
  name: string
  description: string | null
  invite_code: string | null
  start_date: string | null
  end_date: string | null
  status: string
  confirmation_rule: string | null
  created_at: string | null
  event_category?: string | null
  event_template?: string | null
  format_type?: string | null
  start_mode?: string | null
  visibility?: string | null
  max_active_players?: number | null
  is_recurring?: boolean | null
  recurrence_rule?: string | null
  invite_code_active?: boolean | null
  allow_direct_add?: boolean | null
  birdie_pot_enabled?: boolean | null
  birdie_pot_share_mode?: string | null
  birdie_pot_amount?: number | null
  round_acceptance_rule?: string | null
  live_scoring_mode?: string | null
  leaderboard_visibility?: string | null
  skins_enabled?: boolean | null
  carry_balances_enabled?: boolean | null
  default_payout_mode?: string | null
  active_player_count: number
  round_count: number
  pending_round_count: number
  disputed_round_count: number
  recent_round_date: string | null
}

export type TournamentCalendarListItem = {
  id: string
  name: string
  status: string
  start_date: string | null
  end_date: string | null
  format_type?: string | null
  active_player_count: number
}

export type TournamentRoundSummary = {
  id: string
  tournament_id: string
  round_date: string | null
  course_name: string | null
  round_mode: string | null
  status: string | null
  player_count: number | null
  submitted_at: string | null
  updated_at: string | null
  created_at?: string | null
  scoring_user_id?: string | null
  created_by_user_id?: string | null
  team_id?: string | null
  pairing_id?: string | null
  has_score_data?: boolean | null
  has_yardage_data?: boolean | null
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

export type TournamentCompetition = {
  id: string
  tournament_id: string
  name: string
  description?: string | null
  competition_key: string
  scoring_format: string
  competition_scope: string
  competition_type?: string | null
  scope?: string | null
  team_size?: number | null
  balls_to_count?: number | null
  holes_mode: string
  hole_start?: number | null
  hole_end?: number | null
  handicap_mode: string
  handicap_allowance?: number | null
  tiebreaker_mode?: string | null
  points_mode?: string | null
  purse_mode?: string | null
  leaderboard_limit?: number | null
  config_json?: Record<string, any> | null
  sort_order: number
  is_active: boolean
  created_at?: string | null
  updated_at?: string | null
}

export type TournamentMatch = {
  id: string
  tournament_id: string
  bracket_round?: number | null
  bracket_position?: number | null
  match_type?: string | null
  status?: string | null
  player_a_participant_id?: string | null
  player_b_participant_id?: string | null
  player_a_playing_handicap?: number | null
  player_b_playing_handicap?: number | null
  scoring_mode?: string | null
  handicap_mode?: string | null
  tie_handling?: string | null
  winner_participant_id?: string | null
  current_leader_participant_id?: string | null
  current_margin?: number | null
  holes_remaining?: number | null
  final_result_label?: string | null
  saved_hole_count?: number | null
  created_at?: string | null
  updated_at?: string | null
}

export type RyderCupEvent = {
  id: string
  tournament_id: string
  name?: string | null
  status?: string | null
  created_at?: string | null
  updated_at?: string | null
}

export type RyderCupTeam = {
  id: string
  tournament_id?: string | null
  event_id?: string | null
  name: string
  team_key?: string | null
  display_order?: number | null
  created_at?: string | null
  updated_at?: string | null
}

export type RyderCupTeamMember = {
  id: string
  event_id?: string | null
  team_id: string
  tournament_player_id: string
  member_order?: number | null
  is_active?: boolean | null
  created_at?: string | null
  updated_at?: string | null
}

export type RyderCupSession = {
  id: string
  tournament_id?: string | null
  event_id?: string | null
  name: string
  session_order?: number | null
  match_format?: string | null
  session_type?: string | null
  scheduled_date?: string | null
  status?: string | null
  created_at?: string | null
  updated_at?: string | null
}

export type RyderCupMatch = {
  id: string
  tournament_id?: string | null
  event_id?: string | null
  session_id?: string | null
  tournament_match_id?: string | null
  match_format?: string | null
  status?: string | null
  team_a_id?: string | null
  team_b_id?: string | null
  team_a_player_id?: string | null
  team_b_player_id?: string | null
  team_a_player_1_id?: string | null
  team_b_player_1_id?: string | null
  team_a_points?: number | null
  team_b_points?: number | null
  match_order?: number | null
  created_at?: string | null
  updated_at?: string | null
}

export type RyderCupControlData = {
  event: RyderCupEvent | null
  teams: RyderCupTeam[]
  teamMembers: RyderCupTeamMember[]
  sessions: RyderCupSession[]
  matches: RyderCupMatch[]
}

const TOURNAMENT_COMPETITION_SELECT_COLUMNS = 'id, tournament_id, name, description, competition_key, scoring_format, competition_scope, team_size, balls_to_count, holes_mode, hole_start, hole_end, handicap_mode, handicap_allowance, tiebreaker_mode, points_mode, purse_mode, leaderboard_limit, config_json, sort_order, is_active, created_at, updated_at'

function normalizeTournamentCompetitionRow(row: any): TournamentCompetition {
  const scoringFormat = String(row?.scoring_format ?? row?.competition_type ?? '')
  const competitionScope = String(row?.competition_scope ?? row?.scope ?? '')

  return {
    id: String(row?.id ?? ''),
    tournament_id: String(row?.tournament_id ?? ''),
    name: String(row?.name ?? ''),
    description: typeof row?.description === 'string' ? row.description : null,
    competition_key: String(row?.competition_key ?? ''),
    scoring_format: scoringFormat,
    competition_scope: competitionScope,
    competition_type: scoringFormat || null,
    scope: competitionScope || null,
    team_size: typeof row?.team_size === 'number' ? row.team_size : null,
    balls_to_count: typeof row?.balls_to_count === 'number' ? row.balls_to_count : null,
    holes_mode: String(row?.holes_mode ?? 'full_round'),
    hole_start: typeof row?.hole_start === 'number' ? row.hole_start : null,
    hole_end: typeof row?.hole_end === 'number' ? row.hole_end : null,
    handicap_mode: String(row?.handicap_mode ?? 'none'),
    handicap_allowance: typeof row?.handicap_allowance === 'number' ? row.handicap_allowance : null,
    tiebreaker_mode: typeof row?.tiebreaker_mode === 'string' ? row.tiebreaker_mode : null,
    points_mode: typeof row?.points_mode === 'string' ? row.points_mode : null,
    purse_mode: typeof row?.purse_mode === 'string' ? row.purse_mode : null,
    leaderboard_limit: typeof row?.leaderboard_limit === 'number' ? row.leaderboard_limit : null,
    config_json: row?.config_json && typeof row.config_json === 'object' ? row.config_json : null,
    sort_order: typeof row?.sort_order === 'number' ? row.sort_order : 0,
    is_active: row?.is_active !== false,
    created_at: typeof row?.created_at === 'string' ? row.created_at : null,
    updated_at: typeof row?.updated_at === 'string' ? row.updated_at : null,
  }
}

type TournamentPlayerMetadataRow = {
  email?: string | null
  handicap?: number | null
  flight?: string | null
  member_status?: string | null
  phone_number?: string | null
  notes?: string | null
  claimed_at?: string | null
  claimed_by_user_id?: string | null
}

export type TournamentEventAddOn = {
  id?: string | null
  tournament_id: string
  add_on_type: TournamentAddOnType
  name: string
  enabled: boolean
  participation_mode: string
  payout_mode: string
  result_mode: TournamentAddOnResultMode
  buy_in_amount?: number | null
  config_json?: Record<string, any> | null
  entries: TournamentEventAddOnEntry[]
  qualifiers: TournamentEventAddOnQualifier[]
  winners: TournamentEventAddOnWinner[]
}

export type TournamentEventAddOnEntry = {
  id: string
  tournament_add_on_id: string
  tournament_player_id: string
  user_id: string
  is_active: boolean
  created_at?: string | null
  updated_at?: string | null
}

export type TournamentEventAddOnQualifier = {
  id: string
  tournament_add_on_id: string
  tournament_player_id: string
  user_id: string
  notes?: string | null
  metadata_json?: Record<string, any> | null
  created_at?: string | null
  updated_at?: string | null
  first_name?: string | null
  last_name?: string | null
  display_name?: string | null
}

export type TournamentEventAddOnWinner = {
  id: string
  tournament_add_on_id: string
  tournament_player_id: string
  user_id: string
  source_qualifier_id?: string | null
  placement?: number | null
  payout_amount?: number | null
  notes?: string | null
  metadata_json?: Record<string, any> | null
  created_at?: string | null
  updated_at?: string | null
  first_name?: string | null
  last_name?: string | null
  display_name?: string | null
}

export type StablefordHoleTalliesVisibilityResult = {
  is_visible: boolean
  hidden_reason: string | null
  hole_number: number
  tallies: StablefordHoleTallyRow[]
}

export type BirdiePotResultPlayerRow = {
  tournament_id: string
  tournament_name?: string | null
  birdie_pot_enabled: boolean
  tournament_add_on_id?: string | null
  buy_in_amount?: number | null
  tournament_player_id: string
  user_id: string
  tournament_add_on_entry_id?: string | null
  birdie_count?: number | null
  is_winner_group: boolean
  first_name?: string | null
  last_name?: string | null
  display_name?: string | null
}

export type BirdiePotResultsSummary = {
  enabled: boolean
  buy_in_amount: number
  entered_players_count: number
  total_pot_size: number
  entered_players: BirdiePotResultPlayerRow[]
  birdie_makers: BirdiePotResultPlayerRow[]
  winner_group: BirdiePotResultPlayerRow[]
}

// TODO(db-migration): add Tournament Details columns to public.tournaments:
// course_name, format_label, rules, check_in_info, prizing_notes, sponsor_notes, public_notes.
// TODO(db-migration): add Stableford scaffolding to public.tournaments and
// public.tournament_special_hole_rules before relying on Stableford config in production.
// TODO(db-migration): add stableford_modified_preset to public.tournaments before
// relying on Modified Stableford preset selection in production.
// TODO(db-migration): add tournament_add_ons and tournament_add_on_entries before
// relying on Birdie Pot v1 add-on management in production.
// TODO(db-migration): add Birdie Pot results views before relying on v1 detection:
// v_tournament_birdie_pot_eligible_holes and v_tournament_birdie_pot_results.

function errorMessage(error: unknown) {
  if (!error) return 'Unknown error.'
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message
  if (typeof error === 'object' && 'message' in error) return String((error as any).message)
  return 'Unknown error.'
}

function normalizeBirdiePotAmount(value: number | string | null | undefined) {
  const numeric = Number(value ?? 0)
  if (!Number.isFinite(numeric)) return 0
  return Number(numeric.toFixed(2))
}

function sortBirdiePotRows(rows: BirdiePotResultPlayerRow[]) {
  return [...rows].sort((a, b) => {
    const aName = `${a.last_name ?? ''}|${a.first_name ?? ''}|${a.display_name ?? ''}|${a.user_id}`
    const bName = `${b.last_name ?? ''}|${b.first_name ?? ''}|${b.display_name ?? ''}|${b.user_id}`
    return aName.localeCompare(bName)
  })
}

function defaultEventAddOnConfig(addOnType: TournamentAddOnType) {
  const definition = TOURNAMENT_ADD_ON_DEFINITIONS[addOnType]
  const config: Record<string, any> = {
    hole_numbers: definition.defaultHoleNumbers,
  }

  if (definition.type === 'birdie_pot') {
    config.birdie_rule = 'exact_birdie_only'
  }

  if (definition.supportsTargetDescription) {
    config.target_description = definition.defaultTargetDescription ?? null
  }

  return config
}

function displayNameFromProfile(profile: any) {
  const full = `${profile?.first_name ?? ''} ${profile?.last_name ?? ''}`.trim()
  return full || 'Player'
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

export async function getOwnedTournamentListSummaries(
  ownerUserId: string,
  statusFilter: 'all' | 'active' | 'draft' | 'closed' = 'all',
) {
  const tournaments = await getOwnedTournaments(ownerUserId)
  const filteredTournaments = statusFilter === 'all'
    ? tournaments
    : tournaments.filter((tournament: any) =>
      statusFilter === 'closed'
        ? tournament.status === 'closed' || tournament.status === 'completed'
        : tournament.status === statusFilter,
    )

  const tournamentIds = filteredTournaments.map((tournament: any) => tournament.id)
  if (tournamentIds.length === 0) return [] as TournamentListSummary[]

  const adminSupabase = createAdminClient()
  const [playerRows, roundRows] = await Promise.all([
    arrayResultOrEmpty<{ tournament_id: string }>(
      adminSupabase
        .from('tournament_players')
        .select('tournament_id')
        .in('tournament_id', tournamentIds)
        .eq('is_active', true),
    ),
    arrayResultOrEmpty<TournamentRoundSummary>(
      adminSupabase
        .from('rounds')
        .select('id, tournament_id, round_date, status')
        .in('tournament_id', tournamentIds)
        .order('round_date', { ascending: false }),
    ),
  ])

  const playerCounts = new Map<string, number>()
  for (const row of playerRows) {
    playerCounts.set(row.tournament_id, (playerCounts.get(row.tournament_id) ?? 0) + 1)
  }

  const roundMeta = new Map<string, {
    roundCount: number
    pendingRoundCount: number
    disputedRoundCount: number
    recentRoundDate: string | null
  }>()

  for (const row of roundRows) {
    const current = roundMeta.get(row.tournament_id) ?? {
      roundCount: 0,
      pendingRoundCount: 0,
      disputedRoundCount: 0,
      recentRoundDate: null,
    }

    current.roundCount += 1
    if (row.status === 'pending_confirmation') current.pendingRoundCount += 1
    if (row.status === 'disputed') current.disputedRoundCount += 1
    if (!current.recentRoundDate && row.round_date) current.recentRoundDate = row.round_date
    roundMeta.set(row.tournament_id, current)
  }

  return filteredTournaments.map((tournament: any) => {
    const counts = roundMeta.get(tournament.id)
    return {
      ...tournament,
      active_player_count: playerCounts.get(tournament.id) ?? 0,
      round_count: counts?.roundCount ?? 0,
      pending_round_count: counts?.pendingRoundCount ?? 0,
      disputed_round_count: counts?.disputedRoundCount ?? 0,
      recent_round_date: counts?.recentRoundDate ?? null,
    } satisfies TournamentListSummary
  })
}

export async function getOwnedTournamentCalendarItems(ownerUserId: string) {
  const tournaments = await getOwnedTournaments(ownerUserId)
  const tournamentIds = tournaments.map((tournament: any) => tournament.id)

  if (tournamentIds.length === 0) return [] as TournamentCalendarListItem[]

  const adminSupabase = createAdminClient()
  const playerRows = await arrayResultOrEmpty<{ tournament_id: string }>(
    adminSupabase
      .from('tournament_players')
      .select('tournament_id')
      .in('tournament_id', tournamentIds)
      .eq('is_active', true),
  )

  const playerCountsByTournament = playerRows.reduce((map, row) => {
    map.set(row.tournament_id, (map.get(row.tournament_id) ?? 0) + 1)
    return map
  }, new Map<string, number>())

  return tournaments.map((tournament: any) => ({
    id: tournament.id,
    name: tournament.name,
    status: tournament.status,
    start_date: tournament.start_date ?? null,
    end_date: tournament.end_date ?? null,
    format_type: tournament.format_type ?? null,
    active_player_count: playerCountsByTournament.get(tournament.id) ?? 0,
  })) as TournamentCalendarListItem[]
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

async function loadTournamentPlayersForControlCenter(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
) {
  const extended = await adminSupabase
    .from('tournament_players')
    .select('id, tournament_id, user_id, display_name, guest_name, email, handicap, flight, member_status, phone_number, notes, claimed_at, claimed_by_user_id, joined_at, is_active')
    .eq('tournament_id', tournamentId)
    .order('joined_at', { ascending: true })

  if (!extended.error) {
    return {
      data: (extended.data ?? []) as any[],
      debug: {
        query: 'roster',
        ok: true,
        message: `${(extended.data ?? []).length} rows (extended guest-player fields)`,
      } satisfies LoaderDebugEntry,
    }
  }

  const fallback = await adminSupabase
    .from('tournament_players')
    .select('id, tournament_id, user_id, display_name, guest_name, joined_at, is_active')
    .eq('tournament_id', tournamentId)
    .order('joined_at', { ascending: true })

  if (fallback.error) {
    return {
      data: [] as any[],
      debug: {
        query: 'roster',
        ok: false,
        message: `${errorMessage(extended.error)} | fallback failed: ${errorMessage(fallback.error)}`,
      } satisfies LoaderDebugEntry,
    }
  }

  return {
    data: (fallback.data ?? []).map((row: any) => ({
      ...row,
      email: null,
      handicap: null,
      flight: null,
      member_status: null,
      phone_number: null,
      notes: null,
      claimed_at: null,
      claimed_by_user_id: null,
    })),
    debug: {
      query: 'roster',
      ok: true,
      message: `${(fallback.data ?? []).length} rows (fallback roster fields; optional guest-player columns unavailable)`,
    } satisfies LoaderDebugEntry,
  }
}

function normalizeRyderCupNumber(value: unknown) {
  const numeric = Number(value ?? 0)
  return Number.isFinite(numeric) ? numeric : 0
}

function normalizeRyderCupEvent(row: any): RyderCupEvent {
  return {
    id: String(row?.id ?? ''),
    tournament_id: String(row?.tournament_id ?? ''),
    name: typeof row?.name === 'string' ? row.name : 'Ryder Cup',
    status: typeof row?.status === 'string' ? row.status : null,
    created_at: typeof row?.created_at === 'string' ? row.created_at : null,
    updated_at: typeof row?.updated_at === 'string' ? row.updated_at : null,
  }
}

function normalizeRyderCupTeam(row: any): RyderCupTeam {
  return {
    id: String(row?.id ?? ''),
    tournament_id: typeof row?.tournament_id === 'string' ? row.tournament_id : null,
    event_id: typeof row?.event_id === 'string' ? row.event_id : typeof row?.ryder_cup_event_id === 'string' ? row.ryder_cup_event_id : null,
    name: String(row?.name ?? row?.team_name ?? 'Team'),
    team_key: typeof row?.team_key === 'string' ? row.team_key : typeof row?.side === 'string' ? row.side : null,
    display_order: Number.isFinite(Number(row?.display_order)) ? Number(row?.display_order) : null,
    created_at: typeof row?.created_at === 'string' ? row.created_at : null,
    updated_at: typeof row?.updated_at === 'string' ? row.updated_at : null,
  }
}

function normalizeRyderCupTeamMember(row: any): RyderCupTeamMember {
  return {
    id: String(row?.id ?? ''),
    event_id: typeof row?.event_id === 'string' ? row.event_id : typeof row?.ryder_cup_event_id === 'string' ? row.ryder_cup_event_id : null,
    team_id: String(row?.team_id ?? row?.ryder_cup_team_id ?? ''),
    tournament_player_id: String(row?.tournament_player_id ?? row?.player_id ?? ''),
    member_order: Number.isFinite(Number(row?.member_order)) ? Number(row?.member_order) : null,
    is_active: row?.is_active === false ? false : true,
    created_at: typeof row?.created_at === 'string' ? row.created_at : null,
    updated_at: typeof row?.updated_at === 'string' ? row.updated_at : null,
  }
}

function normalizeRyderCupSession(row: any): RyderCupSession {
  return {
    id: String(row?.id ?? ''),
    tournament_id: typeof row?.tournament_id === 'string' ? row.tournament_id : null,
    event_id: typeof row?.event_id === 'string' ? row.event_id : typeof row?.ryder_cup_event_id === 'string' ? row.ryder_cup_event_id : null,
    name: String(row?.name ?? row?.session_name ?? 'Session'),
    session_order: Number.isFinite(Number(row?.display_order)) ? Number(row?.display_order) : null,
    match_format: typeof row?.default_match_format === 'string' ? row.default_match_format : typeof row?.match_format === 'string' ? row.match_format : typeof row?.session_type === 'string' ? row.session_type : null,
    session_type: typeof row?.default_match_format === 'string' ? row.default_match_format : typeof row?.session_type === 'string' ? row.session_type : typeof row?.match_format === 'string' ? row.match_format : null,
    scheduled_date: typeof row?.scheduled_date === 'string' ? row.scheduled_date : typeof row?.session_date === 'string' ? row.session_date : null,
    status: typeof row?.status === 'string' ? row.status : null,
    created_at: typeof row?.created_at === 'string' ? row.created_at : null,
    updated_at: typeof row?.updated_at === 'string' ? row.updated_at : null,
  }
}

function normalizeRyderCupMatch(row: any): RyderCupMatch {
  return {
    id: String(row?.id ?? ''),
    tournament_id: typeof row?.tournament_id === 'string' ? row.tournament_id : null,
    event_id: typeof row?.event_id === 'string' ? row.event_id : typeof row?.ryder_cup_event_id === 'string' ? row.ryder_cup_event_id : null,
    session_id: typeof row?.session_id === 'string' ? row.session_id : null,
    tournament_match_id: typeof row?.tournament_match_id === 'string' ? row.tournament_match_id : null,
    match_format: typeof row?.match_format === 'string' ? row.match_format : null,
    status: typeof row?.status === 'string' ? row.status : null,
    team_a_id: typeof row?.team_a_id === 'string' ? row.team_a_id : null,
    team_b_id: typeof row?.team_b_id === 'string' ? row.team_b_id : null,
    team_a_player_id: typeof row?.team_a_player_id === 'string' ? row.team_a_player_id : typeof row?.team_a_player_1_id === 'string' ? row.team_a_player_1_id : null,
    team_b_player_id: typeof row?.team_b_player_id === 'string' ? row.team_b_player_id : typeof row?.team_b_player_1_id === 'string' ? row.team_b_player_1_id : null,
    team_a_player_1_id: typeof row?.team_a_player_1_id === 'string' ? row.team_a_player_1_id : typeof row?.team_a_player_id === 'string' ? row.team_a_player_id : null,
    team_b_player_1_id: typeof row?.team_b_player_1_id === 'string' ? row.team_b_player_1_id : typeof row?.team_b_player_id === 'string' ? row.team_b_player_id : null,
    team_a_points: normalizeRyderCupNumber(row?.team_a_points),
    team_b_points: normalizeRyderCupNumber(row?.team_b_points),
    match_order: Number.isFinite(Number(row?.display_order)) ? Number(row?.display_order) : null,
    created_at: typeof row?.created_at === 'string' ? row.created_at : null,
    updated_at: typeof row?.updated_at === 'string' ? row.updated_at : null,
  }
}

async function ensureRyderCupDefaultTeams(
  adminSupabase: ReturnType<typeof createAdminClient>,
  ryderCupEventId: string,
  existingTeams: any[],
) {
  const normalizedNames = new Set(
    existingTeams.map((team) => String(team?.name ?? team?.team_name ?? '').trim().toLowerCase()),
  )
  const now = new Date().toISOString()
  const rows: Array<Record<string, any>> = []

  if (!normalizedNames.has('team a')) {
    rows.push({
      ryder_cup_event_id: ryderCupEventId,
      name: 'Team A',
      display_order: 1,
      created_at: now,
    })
  }

  if (!normalizedNames.has('team b')) {
    rows.push({
      ryder_cup_event_id: ryderCupEventId,
      name: 'Team B',
      display_order: 2,
      created_at: now,
    })
  }

  if (rows.length === 0) return existingTeams

  const { error } = await adminSupabase
    .from('tournament_ryder_cup_teams')
    .insert(rows)

  if (error) throw new Error(error.message || 'Failed to create default Ryder Cup teams.')

  const { data, error: reloadError } = await adminSupabase
    .from('tournament_ryder_cup_teams')
    .select('*')
    .eq('ryder_cup_event_id', ryderCupEventId)
    .order('display_order', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true })

  if (reloadError) throw new Error(reloadError.message || 'Failed to reload Ryder Cup teams.')
  return data ?? []
}

export async function getTournamentControlCenterData(ownerUserId: string, tournamentId: string) {
  const tournament = await getOwnedTournamentById(ownerUserId, tournamentId)
  const adminSupabase = createAdminClient()

  const debug: LoaderDebugEntry[] = [
    { query: 'tournament basics', ok: true, message: `Tournament ${tournament.id} loaded` },
  ]

  const [tournamentPlayersResult, availableDirectoryResult, teamsResult, pairingsResult, playGroupsResult, stablefordRulesResult, addOnsResult, competitionsResult, matchPlayMatchesResult, ryderCupEventsResult] = await Promise.all([
    loadTournamentPlayersForControlCenter(adminSupabase, tournamentId),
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
    safeArrayQuery(
      'tournament add-ons',
      adminSupabase
        .from('tournament_add_ons')
        .select('id, tournament_id, add_on_type, name, enabled, participation_mode, payout_mode, result_mode, buy_in_amount, display_order, config_json')
        .eq('tournament_id', tournamentId),
    ),
    safeArrayQuery(
      'tournament competitions',
      adminSupabase
        .from('tournament_competitions')
        .select(TOURNAMENT_COMPETITION_SELECT_COLUMNS)
        .eq('tournament_id', tournamentId)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
    ),
    safeArrayQuery(
      'tournament match play matches',
      adminSupabase
        .from('tournament_matches')
        .select('id, tournament_id, bracket_round, bracket_position, match_type, status, player_a_participant_id, player_b_participant_id, player_a_playing_handicap, player_b_playing_handicap, scoring_mode, handicap_mode, tie_handling, winner_participant_id, current_leader_participant_id, current_margin, holes_remaining, final_result_label, created_at, updated_at')
        .eq('tournament_id', tournamentId)
        .order('match_type', { ascending: true })
        .order('bracket_round', { ascending: true, nullsFirst: false })
        .order('bracket_position', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: true }),
    ),
    safeArrayQuery(
      'ryder cup events',
      adminSupabase
        .from('tournament_ryder_cup_events')
        .select('*')
        .eq('tournament_id', tournamentId)
        .order('created_at', { ascending: true }),
    ),
  ])

  debug.push(
    tournamentPlayersResult.debug,
    availableDirectoryResult.debug,
    teamsResult.debug,
    pairingsResult.debug,
    playGroupsResult.debug,
    stablefordRulesResult.debug,
    addOnsResult.debug,
    competitionsResult.debug,
    matchPlayMatchesResult.debug,
    ryderCupEventsResult.debug,
  )

  const tournamentPlayers = tournamentPlayersResult.data
  const availablePlayerDirectory = availableDirectoryResult.data
  const availableProfiles = availablePlayerDirectory.rows
  const teamsBase = teamsResult.data
  const pairings = pairingsResult.data
  const playGroupsBase = playGroupsResult.data
  const stablefordSpecialHoleRules = stablefordRulesResult.data
  const addOns = addOnsResult.data as any[]
  const rawCompetitions = competitionsResult.data as any[]
  const competitions = rawCompetitions.map(normalizeTournamentCompetitionRow)
  const rawMatchPlayMatches = matchPlayMatchesResult.data as TournamentMatch[]
  const ryderCupEvent = ((ryderCupEventsResult.data as any[])[0] ? normalizeRyderCupEvent((ryderCupEventsResult.data as any[])[0]) : null)
  const ryderCupEventId = ryderCupEvent?.id ?? null
  const matchIds = rawMatchPlayMatches.map((match: any) => match.id).filter(Boolean)
  const matchHoleCountsById = new Map<string, number>()

  console.info('[competition-schema-fallback-debug]', {
    tournamentId,
    selectedColumns: TOURNAMENT_COMPETITION_SELECT_COLUMNS.split(',').map((part) => part.trim()),
    rawCompetitionCount: rawCompetitions.length,
    mappedCompetitionCount: competitions.length,
    usedScoringFormatAsCompetitionType: true,
    usedCompetitionScope: true,
    error: competitionsResult.debug.ok ? null : competitionsResult.debug.message,
  })

  console.info('[match-schema-fallback-debug]', {
    tournamentId,
    competitionIdColumnMissing: true,
    loadedByTournamentId: true,
    rawMatchCount: rawMatchPlayMatches.length,
    renderedMatchCount: rawMatchPlayMatches.length,
    error: matchPlayMatchesResult.debug.ok ? null : matchPlayMatchesResult.debug.message,
  })

  if (matchIds.length > 0) {
    const { data: matchHoleRows, error: matchHoleError } = await adminSupabase
      .from('tournament_match_holes')
      .select('match_id')
      .in('match_id', matchIds)

    debug.push({
      query: 'tournament match play hole counts',
      ok: !matchHoleError,
      message: matchHoleError ? errorMessage(matchHoleError) : `Loaded ${matchHoleRows?.length ?? 0} match hole rows`,
    })

    if (!matchHoleError) {
      for (const row of (matchHoleRows ?? []) as Array<{ match_id?: string | null }>) {
        const matchId = String(row.match_id ?? '')
        if (!matchId) continue
        matchHoleCountsById.set(matchId, (matchHoleCountsById.get(matchId) ?? 0) + 1)
      }
    }
  } else {
    debug.push({
      query: 'tournament match play hole counts',
      ok: true,
      message: 'Skipped because no match play matches exist',
    })
  }

  const matchPlayMatches = rawMatchPlayMatches.map((match) => ({
    ...match,
    saved_hole_count: matchHoleCountsById.get(match.id) ?? 0,
  }))

  let ryderCupTeamsResult = ryderCupEventId
    ? await safeArrayQuery(
        'ryder cup teams',
        adminSupabase
          .from('tournament_ryder_cup_teams')
          .select('*')
          .eq('ryder_cup_event_id', ryderCupEventId)
          .order('display_order', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: true }),
      )
    : { data: [] as any[], debug: { query: 'ryder cup teams', ok: true, message: 'Skipped because no Ryder Cup event exists' } satisfies LoaderDebugEntry }

  if (ryderCupEventId && ryderCupTeamsResult.debug.ok && (ryderCupTeamsResult.data ?? []).length < 2) {
    try {
      const repairedTeams = await ensureRyderCupDefaultTeams(adminSupabase, ryderCupEventId, ryderCupTeamsResult.data ?? [])
      ryderCupTeamsResult = {
        data: repairedTeams,
        debug: {
          query: 'ryder cup teams',
          ok: true,
          message: `${repairedTeams.length} rows after default Team A / Team B repair`,
        } satisfies LoaderDebugEntry,
      }
    } catch (error) {
      ryderCupTeamsResult = {
        ...ryderCupTeamsResult,
        debug: {
          query: 'ryder cup teams',
          ok: false,
          message: error instanceof Error ? error.message : 'Failed to repair default Ryder Cup teams',
        } satisfies LoaderDebugEntry,
      }
    }
  }

  const ryderCupTeamIds = (ryderCupTeamsResult.data ?? []).map((team: any) => String(team.id ?? '')).filter(Boolean)

  const [ryderCupMembersResult, ryderCupSessionsResult, ryderCupMatchesResult] = ryderCupEventId
    ? await Promise.all([
        ryderCupTeamIds.length > 0
          ? safeArrayQuery(
              'ryder cup team members',
              adminSupabase
                .from('tournament_ryder_cup_team_members')
                .select('*')
                .in('ryder_cup_team_id', ryderCupTeamIds),
            )
          : Promise.resolve({ data: [] as any[], debug: { query: 'ryder cup team members', ok: true, message: 'Skipped because no Ryder Cup teams exist' } satisfies LoaderDebugEntry }),
        safeArrayQuery(
          'ryder cup sessions',
          adminSupabase
            .from('tournament_ryder_cup_sessions')
            .select('*')
            .eq('ryder_cup_event_id', ryderCupEventId)
            .order('display_order', { ascending: true, nullsFirst: false })
            .order('created_at', { ascending: true }),
        ),
        safeArrayQuery(
          'ryder cup matches',
          adminSupabase
            .from('tournament_ryder_cup_matches')
            .select('*')
            .eq('ryder_cup_event_id', ryderCupEventId)
            .order('display_order', { ascending: true, nullsFirst: false })
            .order('created_at', { ascending: true }),
        ),
      ])
    : [
        { data: [] as any[], debug: { query: 'ryder cup team members', ok: true, message: 'Skipped because no Ryder Cup event exists' } satisfies LoaderDebugEntry },
        { data: [] as any[], debug: { query: 'ryder cup sessions', ok: true, message: 'Skipped because no Ryder Cup event exists' } satisfies LoaderDebugEntry },
        { data: [] as any[], debug: { query: 'ryder cup matches', ok: true, message: 'Skipped because no Ryder Cup event exists' } satisfies LoaderDebugEntry },
      ]

  debug.push(
    ryderCupTeamsResult.debug,
    ryderCupMembersResult.debug,
    ryderCupSessionsResult.debug,
    ryderCupMatchesResult.debug,
  )

  const ryderCup: RyderCupControlData = {
    event: ryderCupEvent,
    teams: (ryderCupTeamsResult.data as any[]).map(normalizeRyderCupTeam).filter((row) => row.id),
    teamMembers: (ryderCupMembersResult.data as any[]).map(normalizeRyderCupTeamMember).filter((row) => row.id && row.team_id && row.tournament_player_id),
    sessions: (ryderCupSessionsResult.data as any[]).map(normalizeRyderCupSession).filter((row) => row.id),
    matches: (ryderCupMatchesResult.data as any[]).map(normalizeRyderCupMatch).filter((row) => row.id),
  }

  const teamIds = teamsBase.map((team: any) => team.id)
  const playGroupIds = playGroupsBase.map((group: any) => group.id)
  const addOnIds = addOns.map((addOn: any) => addOn.id).filter(Boolean)

  const [teamMembersResult, playGroupMembersResult, addOnEntriesResult, addOnQualifiersResult, addOnWinnersResult] = await Promise.all([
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
    addOnIds.length > 0
      ? safeArrayQuery(
          'tournament add-on entries',
          adminSupabase
            .from('tournament_add_on_entries')
            .select('id, tournament_add_on_id, tournament_player_id, user_id, is_active, created_at, updated_at')
            .in('tournament_add_on_id', addOnIds),
        )
      : Promise.resolve({
          data: [] as any[],
          debug: { query: 'tournament add-on entries', ok: true, message: 'Skipped because no add-on rows exist' } satisfies LoaderDebugEntry,
        }),
    addOnIds.length > 0
      ? safeArrayQuery(
          'tournament add-on qualifiers',
          adminSupabase
            .from('tournament_add_on_qualifiers')
            .select('id, tournament_add_on_id, tournament_player_id, user_id, notes, metadata_json, created_at, updated_at')
            .in('tournament_add_on_id', addOnIds),
        )
      : Promise.resolve({
          data: [] as any[],
          debug: { query: 'tournament add-on qualifiers', ok: true, message: 'Skipped because no add-on rows exist' } satisfies LoaderDebugEntry,
        }),
    addOnIds.length > 0
      ? safeArrayQuery(
          'tournament add-on winners',
          adminSupabase
            .from('tournament_add_on_winners')
            .select('id, tournament_add_on_id, tournament_player_id, user_id, source_qualifier_id, placement, payout_amount, notes, metadata_json, created_at, updated_at')
            .in('tournament_add_on_id', addOnIds),
        )
      : Promise.resolve({
          data: [] as any[],
          debug: { query: 'tournament add-on winners', ok: true, message: 'Skipped because no add-on rows exist' } satisfies LoaderDebugEntry,
        }),
  ])

  debug.push(
    teamMembersResult.debug,
    playGroupMembersResult.debug,
    addOnEntriesResult.debug,
    addOnQualifiersResult.debug,
    addOnWinnersResult.debug,
  )

  const teamMembers = teamMembersResult.data
  const playGroupMembers = playGroupMembersResult.data
  const addOnEntries = addOnEntriesResult.data
  const addOnQualifiers = addOnQualifiersResult.data
  const addOnWinners = addOnWinnersResult.data

  const profilesById = new Map(availableProfiles.map((profile: any) => [profile.id, profile]))

  const addOnEntriesByAddOnId = new Map<string, TournamentEventAddOnEntry[]>()
  for (const entry of addOnEntries as any[]) {
    const next = addOnEntriesByAddOnId.get(entry.tournament_add_on_id) ?? []
    next.push(entry)
    addOnEntriesByAddOnId.set(entry.tournament_add_on_id, next)
  }

  const qualifiersByAddOnId = new Map<string, TournamentEventAddOnQualifier[]>()
  for (const qualifier of addOnQualifiers as any[]) {
    const profile = profilesById.get(qualifier.user_id) ?? null
    const next = qualifiersByAddOnId.get(qualifier.tournament_add_on_id) ?? []
    next.push({
      ...qualifier,
      first_name: profile?.first_name ?? null,
      last_name: profile?.last_name ?? null,
      display_name: displayNameFromProfile(profile),
    })
    qualifiersByAddOnId.set(qualifier.tournament_add_on_id, next)
  }

  const winnersByAddOnId = new Map<string, TournamentEventAddOnWinner[]>()
  for (const winner of addOnWinners as any[]) {
    const profile = profilesById.get(winner.user_id) ?? null
    const next = winnersByAddOnId.get(winner.tournament_add_on_id) ?? []
    next.push({
      ...winner,
      first_name: profile?.first_name ?? null,
      last_name: profile?.last_name ?? null,
      display_name: displayNameFromProfile(profile),
    })
    winnersByAddOnId.set(winner.tournament_add_on_id, next)
  }

  const addOnEntryByTypeAndTournamentPlayerId = new Map<string, TournamentEventAddOnEntry>()
  for (const addOn of addOns) {
    const type = addOn.add_on_type as TournamentAddOnType
    for (const entry of addOnEntriesByAddOnId.get(addOn.id) ?? []) {
      addOnEntryByTypeAndTournamentPlayerId.set(`${type}:${entry.tournament_player_id}`, entry)
    }
  }

  const roster = (tournamentPlayers as Array<any & TournamentPlayerMetadataRow>)
    .map((row: any) => ({
      ...row,
      profile: row.profiles ?? profilesById.get(row.user_id) ?? ((row.display_name || row.guest_name)
        ? {
            id: row.id,
            first_name: null,
            last_name: null,
            email: row.email ?? null,
            display_name: row.display_name ?? row.guest_name ?? null,
            handicap: typeof row.handicap === 'number' ? row.handicap : null,
            flight: row.flight ?? null,
            member_status: row.member_status ?? null,
            phone_number: row.phone_number ?? null,
            notes: row.notes ?? null,
          }
        : null),
    }))
    .map((row: any) => {
      const resolvedName =
        row.display_name ??
        row.guest_name ??
        row.profile?.display_name ??
        (`${row.profile?.first_name ?? ''} ${row.profile?.last_name ?? ''}`.trim() || row.profile?.email) ??
        'Guest Player'
      console.info('[admin-player-name-resolution-debug]', {
        tournamentPlayerId: row.id ?? null,
        userId: row.user_id ?? null,
        displayName: row.display_name ?? null,
        guestName: row.guest_name ?? null,
        profileFields: row.profile
          ? {
              first_name: row.profile.first_name ?? null,
              last_name: row.profile.last_name ?? null,
              display_name: row.profile.display_name ?? null,
              email: row.profile.email ?? null,
            }
          : null,
        resolvedName,
      })
      console.info('[guest-player-real-player-debug]', {
        tournamentPlayerId: row.id ?? null,
        userId: row.user_id ?? null,
        displayName: row.display_name ?? null,
        guestName: row.guest_name ?? null,
        email: row.email ?? row.profile?.email ?? null,
        handicap: row.handicap ?? row.profile?.handicap ?? null,
        isGuest: !row.user_id,
        isLinkedUser: !!row.user_id,
        resolvedName,
      })
      return row
    })
    .sort((a, b) => {
      const aDisplay = String(a.display_name ?? '').trim()
      const bDisplay = String(b.display_name ?? '').trim()
      if (aDisplay || bDisplay) {
        return `${aDisplay}|${a.profile?.last_name ?? ''}|${a.profile?.first_name ?? ''}`.localeCompare(
          `${bDisplay}|${b.profile?.last_name ?? ''}|${b.profile?.first_name ?? ''}`,
        )
      }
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
      paidAddOnEntryStates: TOURNAMENT_ADD_ON_ORDER.reduce((acc, addOnType) => {
        const definition = TOURNAMENT_ADD_ON_DEFINITIONS[addOnType]
        if (!definition.paidEntry) return acc
        const entry = addOnEntryByTypeAndTournamentPlayerId.get(`${addOnType}:${row.id}`) ?? null
        acc[addOnType] = row.is_active && entry?.is_active === true
        return acc
      }, {} as Record<string, boolean>),
      isInBirdiePot: row.is_active && ((addOnEntryByTypeAndTournamentPlayerId.get(`birdie_pot:${row.id}`)?.is_active) === true),
      birdiePotEntryId: addOnEntryByTypeAndTournamentPlayerId.get(`birdie_pot:${row.id}`)?.id ?? null,
    }
  })

  console.info('[admin-tournament-setup-load-debug]', {
    tournamentId,
    tournamentLoaded: !!tournament?.id,
    competitionCount: competitions.length,
    playerCount: rosterWithAssignments.length,
    guestPlayerCount: rosterWithAssignments.filter((row: any) => !row.user_id).length,
    registeredPlayerCount: rosterWithAssignments.filter((row: any) => !!row.user_id).length,
    matchCount: matchPlayMatches.length,
    error: debug.filter((entry) => !entry.ok).map((entry) => `${entry.query}: ${entry.message}`).join(' | ') || null,
  })

  const addOnRowsByType = new Map<string, any>(addOns.map((addOn: any) => [addOn.add_on_type, addOn]))
  const eventAddOns: TournamentEventAddOn[] = TOURNAMENT_ADD_ON_ORDER.map((addOnType) => {
    const definition = TOURNAMENT_ADD_ON_DEFINITIONS[addOnType]
    const row = addOnRowsByType.get(addOnType)
    const addOnId = row?.id ?? null

    return {
      id: addOnId,
      tournament_id: tournamentId,
      add_on_type: addOnType,
      name: row?.name ?? definition.label,
      enabled: row?.enabled ?? (addOnType === 'birdie_pot' ? tournament.birdie_pot_enabled === true : false),
      participation_mode: row?.participation_mode ?? 'admin_managed_player_inclusion',
      payout_mode: row?.payout_mode ?? 'shared_pot_all_eligible',
      result_mode: row?.result_mode ?? definition.resultMode,
      buy_in_amount: row?.buy_in_amount ?? (addOnType === 'birdie_pot' ? tournament.birdie_pot_amount ?? null : null),
      config_json: row?.config_json ?? defaultEventAddOnConfig(addOnType),
      entries: addOnId ? (addOnEntriesByAddOnId.get(addOnId) ?? []) : [],
      qualifiers: addOnId ? (qualifiersByAddOnId.get(addOnId) ?? []) : [],
      winners: addOnId ? (winnersByAddOnId.get(addOnId) ?? []) : [],
    }
  })

  const birdiePotAddon = eventAddOns.find((addOn) => addOn.add_on_type === 'birdie_pot') ?? null

  let birdiePotResults: BirdiePotResultsSummary = {
    enabled: birdiePotAddon?.enabled === true,
    buy_in_amount: normalizeBirdiePotAmount(birdiePotAddon?.buy_in_amount ?? tournament.birdie_pot_amount ?? 0),
    entered_players_count: 0,
    total_pot_size: 0,
    entered_players: [],
    birdie_makers: [],
    winner_group: [],
  }

  try {
    birdiePotResults = await getTournamentBirdiePotResults(ownerUserId, tournamentId)
    debug.push({
      query: 'birdie pot results',
      ok: true,
      message: `${birdiePotResults.winner_group.length} winners from ${birdiePotResults.entered_players_count} entered players`,
    })
  } catch (error) {
    debug.push({
      query: 'birdie pot results',
      ok: false,
      message: errorMessage(error),
    })
  }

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
    birdiePotAddon,
    eventAddOns,
    birdiePotResults,
    competitions,
    matchPlayMatches,
    ryderCup,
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

export async function getTournamentBirdiePotResults(
  ownerUserId: string,
  tournamentId: string,
): Promise<BirdiePotResultsSummary> {
  const supabase = await createClient()
  const tournament = await getOwnedTournamentById(ownerUserId, tournamentId)

  const { data, error } = await supabase
    .from('v_tournament_birdie_pot_results')
    .select(`
      tournament_id,
      tournament_name,
      birdie_pot_enabled,
      tournament_add_on_id,
      buy_in_amount,
      tournament_player_id,
      user_id,
      tournament_add_on_entry_id,
      birdie_count,
      is_winner_group
    `)
    .eq('tournament_id', tournamentId)

  if (error) throw error

  const baseRows = (data ?? []) as BirdiePotResultPlayerRow[]
  const userIds = Array.from(new Set(baseRows.map((row) => row.user_id).filter(Boolean)))

  let profilesById = new Map<string, any>()
  if (userIds.length > 0) {
    const profilesRes = await supabase
      .from('profiles')
      .select('id, first_name, last_name')
      .in('id', userIds)

    if (profilesRes.error) throw profilesRes.error
    profilesById = new Map((profilesRes.data ?? []).map((profile: any) => [profile.id, profile]))
  }

  const rows = sortBirdiePotRows(baseRows.map((row) => {
    const profile = profilesById.get(row.user_id) ?? null
    const displayName = `${profile?.first_name ?? ''} ${profile?.last_name ?? ''}`.trim() || 'Player'

    return {
      ...row,
      first_name: profile?.first_name ?? null,
      last_name: profile?.last_name ?? null,
      display_name: displayName,
    }
  }))

  const enabled = rows[0]?.birdie_pot_enabled ?? (tournament.birdie_pot_enabled === true)
  const buyInAmount = normalizeBirdiePotAmount(rows[0]?.buy_in_amount ?? tournament.birdie_pot_amount ?? 0)
  const enteredPlayersCount = rows.length
  const totalPotSize = normalizeBirdiePotAmount(buyInAmount * enteredPlayersCount)
  const birdieMakers = sortBirdiePotRows(rows.filter((row) => Number(row.birdie_count ?? 0) > 0))

  return {
    enabled,
    buy_in_amount: buyInAmount,
    entered_players_count: enteredPlayersCount,
    total_pot_size: totalPotSize,
    entered_players: rows,
    birdie_makers: birdieMakers,
    winner_group: birdieMakers,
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

export async function getOwnedTournamentRoundSummaries(
  ownerUserId: string,
  tournamentId: string,
  statusFilter?: 'pending_confirmation' | 'disputed' | 'confirmed' | 'active' | 'draft' | 'closed',
) {
  await getOwnedTournamentById(ownerUserId, tournamentId)
  const supabase = await createClient()

  let query = supabase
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
      created_at,
      scoring_user_id,
      created_by_user_id,
      team_id,
      pairing_id,
      has_score_data,
      has_yardage_data
    `)
    .eq('tournament_id', tournamentId)
    .order('round_date', { ascending: false })
    .order('updated_at', { ascending: false })

  if (statusFilter) {
    query = query.eq('status', statusFilter)
  }

  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as TournamentRoundSummary[]
}
