'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isMatchPlayTournamentFormat } from '@/lib/tournamentFormats'
import {
  isCompetitionHandicapMode,
  isCompetitionHolesMode,
  isCompetitionPointsMode,
  isCompetitionPurseMode,
  isCompetitionScoringFormat,
  isCompetitionScope,
  isCompetitionTiebreakerMode,
  slugifyCompetitionKey,
} from '@/lib/tournamentCompetitions'
import { getFriendlyAdminErrorMessage } from '@/lib/admin/errors'
import {
  TOURNAMENT_ADD_ON_DEFINITIONS,
  TOURNAMENT_ADD_ON_ORDER,
  allowedDivisionsForTournament,
  normalizeTournamentAddOnDivision,
  normalizeTournamentFieldType,
  parseHoleNumbersInput,
  parThreeHolesForCourse,
  resolveClosestToPinSetup,
  resolveLongestDriveSetup,
  supportsDivisionSelection,
  type TournamentAddOnType,
  formatTournamentAddOnLabel,
  isTournamentAddOnType,
} from '@/lib/tournaments/add-ons'

function clean(value: FormDataEntryValue | null) {
  return String(value ?? '').trim()
}

function cleanBoolean(formData: FormData, key: string) {
  return formData.get(key) === 'on'
}

function parseCompetitionActiveFlag(formData: FormData) {
  return formData.get('is_active') === 'true' || formData.has('is_active')
}

function parseJson<T>(value: string, fallback: T): T {
  if (!value) return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function normalizePositiveInteger(value: string, fieldLabel: string) {
  if (!value) return null
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${fieldLabel} must be a whole number greater than 0.`)
  }
  return parsed
}

function normalizeWholeNumberZeroOrGreater(value: string, fieldLabel: string) {
  if (!value) return 0
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${fieldLabel} must be a whole number zero or greater.`)
  }
  return parsed
}

function normalizeCompetitionHole(value: string, fieldLabel: string) {
  if (!value) return null
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 18) {
    throw new Error(`${fieldLabel} must be between 1 and 18.`)
  }
  return parsed
}

function normalizeOptionalNonNegativeNumber(value: string, fieldLabel: string) {
  if (!value) return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${fieldLabel} must be zero or greater.`)
  }
  return Math.round(parsed * 100) / 100
}

function normalizeHole(value: string) {
  if (!value) return null
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 18) {
    throw new Error('Starting hole must be between 1 and 18.')
  }
  return parsed
}

function normalizeGroupSize(value: string) {
  const parsed = Number(value)
  if (parsed !== 3 && parsed !== 4) {
    throw new Error('Group size must be 3 or 4.')
  }
  return parsed
}

function normalizeGapMinutes(value: string) {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 60) {
    throw new Error('Gap between tee times must be between 1 and 60 minutes.')
  }
  return parsed
}

function normalizeTeeTime(value: string) {
  if (!value) return null
  if (!/^\d{2}:\d{2}$/.test(value)) {
    throw new Error('Tee time must be in HH:MM format.')
  }
  return `${value}:00`
}

function parseOrderedUserIds(formData: FormData, prefix: string) {
  const values = Array.from({ length: 4 }, (_, index) => clean(formData.get(`${prefix}${index + 1}`)))
  const unique: string[] = []

  for (const value of values) {
    if (!value) continue
    if (unique.includes(value)) {
      throw new Error('Duplicate player assignments are not allowed in the same group.')
    }
    unique.push(value)
  }

  return unique
}

function parseSelectedUserIds(formData: FormData) {
  return Array.from(
    new Set(
      formData
        .getAll('selected_user_ids')
        .map((value) => String(value).trim())
        .filter(Boolean),
    ),
  )
}

function buildDefaultCrossCardMap(userIds: string[]) {
  const result = new Map<string, string>()
  if (userIds.length < 2) return result

  userIds.forEach((userId, index) => {
    result.set(userId, userIds[(index + 1) % userIds.length])
  })

  return result
}

function getReturnView(formData: FormData, fallback: string) {
  return clean(formData.get('return_view')) || fallback
}

function getErrorMessage(error: unknown) {
  const friendly = getFriendlyAdminErrorMessage(error, 'Something went wrong while saving.')
  if (friendly && friendly !== '[object Object]') return friendly

  if (error && typeof error === 'object') {
    if ('message' in error && typeof (error as any).message === 'string' && (error as any).message.trim()) {
      return (error as any).message.trim()
    }

    try {
      return JSON.stringify(error)
    } catch {
      return 'Something went wrong while saving.'
    }
  }

  return friendly
}

function getRawErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) return error.message.trim()
  if (typeof error === 'string' && error.trim()) return error.trim()

  if (error && typeof error === 'object') {
    if ('message' in error && typeof (error as any).message === 'string' && (error as any).message.trim()) {
      return (error as any).message.trim()
    }

    try {
      const serialized = JSON.stringify(error)
      if (serialized && serialized !== '{}') return serialized
    } catch {
      // fall through to fallback
    }
  }

  return fallback
}

function isNextRedirectError(error: unknown) {
  return Boolean(
    error
    && typeof error === 'object'
    && 'digest' in error
    && typeof (error as any).digest === 'string'
    && (error as any).digest.startsWith('NEXT_REDIRECT'),
  )
}

function normalizeCurrencyAmount(value: string, fieldLabel: string) {
  if (!value) return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${fieldLabel} must be zero or greater.`)
  }
  return Math.round(parsed * 100) / 100
}

function normalizeEventCategory(eventTemplate: string) {
  if (eventTemplate === 'stableford_7_day') {
    return 'standard_tournament'
  }

  return eventTemplate
}

function normalizeSpecialHoleRulesForTemplate(
  eventTemplate: string,
  rules: Array<{ hole_number: number; must_hole_out: boolean; track_stroke_tally: boolean }>,
) {
  if (eventTemplate === 'stableford_7_day') {
    return [
      {
        hole_number: 6,
        must_hole_out: true,
        track_stroke_tally: true,
      },
    ]
  }

  return rules
}

function buildTournamentUrl(tournamentId: string, view: string, params?: Record<string, string>) {
  const search = new URLSearchParams({ view })
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value) search.set(key, value)
    })
  }
  return `/tournaments/${tournamentId}?${search.toString()}`
}

function redirectToTournamentResult(
  tournamentId: string,
  view: string,
  kind: 'notice' | 'error',
  message: string,
  params?: Record<string, string>,
) {
  redirect(buildTournamentUrl(tournamentId, view, { ...params, [kind]: message }))
}

function getOpenAddOnRedirectParams(formData: FormData) {
  const openAddOnType = clean(formData.get('open_add_on_type'))
  const openAddOnPanel = clean(formData.get('open_add_on_panel'))
  const params: Record<string, string> = {}

  if (isTournamentAddOnType(openAddOnType)) {
    params.open_add_on_type = openAddOnType
  }

  if (openAddOnPanel === 'setup' || openAddOnPanel === 'winner' || openAddOnPanel === 'eligible') {
    params.open_add_on_panel = openAddOnPanel
  }

  return Object.keys(params).length > 0 ? params : undefined
}

function getOpenCompetitionRedirectParams(competitionId: string | null | undefined) {
  if (!competitionId) return undefined
  return { open_competition: competitionId }
}

async function revalidateTournamentAdminPaths(tournamentId: string) {
  revalidatePath('/tournaments')
  revalidatePath(`/tournaments/${tournamentId}`)
  revalidatePath(`/tournaments/${tournamentId}/players`)
}

async function requireAdminUser() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, is_admin')
    .eq('id', user.id)
    .single()

  if (!profile?.is_admin) redirect('/login?reason=not-admin')

  return { user }
}

async function verifyOwnedTournament(tournamentId: string, ownerUserId: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('tournaments')
    .select('id, name, owner_user_id, format_type, event_template, course_name')
    .eq('id', tournamentId)
    .eq('owner_user_id', ownerUserId)
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error('Tournament not found or not owned by this admin.')

  return data
}

async function verifyOwnedTournamentCompetition(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  competitionId: string,
) {
  const { data, error } = await adminSupabase
    .from('tournament_competitions')
    .select('id, tournament_id, competition_key')
    .eq('id', competitionId)
    .eq('tournament_id', tournamentId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) throw new Error('Competition not found for this tournament.')

  return data
}

function buildCompetitionPayload(formData: FormData, existingCompetitionKey?: string) {
  const name = clean(formData.get('name'))
  const requestedCompetitionKey = clean(formData.get('competition_key'))
  const description = clean(formData.get('description'))
  const scoringFormat = clean(formData.get('scoring_format'))
  const competitionScope = clean(formData.get('competition_scope'))
  const handicapMode = clean(formData.get('handicap_mode'))
  const holesMode = clean(formData.get('holes_mode'))
  const tiebreakerMode = clean(formData.get('tiebreaker_mode')) || 'none'
  const pointsMode = clean(formData.get('points_mode')) || 'none'
  const purseMode = clean(formData.get('purse_mode')) || 'none'
  const teamSize = normalizePositiveInteger(clean(formData.get('team_size')), 'Team size')
  const ballsToCount = normalizePositiveInteger(clean(formData.get('balls_to_count')), 'Balls to count')
  const holeStart = normalizeCompetitionHole(clean(formData.get('hole_start')), 'Start hole')
  const holeEnd = normalizeCompetitionHole(clean(formData.get('hole_end')), 'End hole')
  const handicapAllowance = normalizeOptionalNonNegativeNumber(clean(formData.get('handicap_allowance')), 'Handicap allowance')
  const leaderboardLimit = normalizePositiveInteger(clean(formData.get('leaderboard_limit')), 'Leaderboard limit')
  const sortOrder = normalizeWholeNumberZeroOrGreater(clean(formData.get('sort_order')), 'Sort order')
  const configJson = parseJson<Record<string, any>>(clean(formData.get('config_json')), {})
  const isActive = parseCompetitionActiveFlag(formData)

  if (!name) throw new Error('Competition name is required.')
  if (!isCompetitionScoringFormat(scoringFormat)) throw new Error('Scoring format is invalid.')
  if (!isCompetitionScope(competitionScope)) throw new Error('Competition scope is invalid.')
  if (!isCompetitionHandicapMode(handicapMode)) throw new Error('Handicap mode is invalid.')
  if (!isCompetitionHolesMode(holesMode)) throw new Error('Holes selection is invalid.')
  if (!isCompetitionTiebreakerMode(tiebreakerMode)) throw new Error('Tiebreaker is invalid.')
  if (!isCompetitionPointsMode(pointsMode)) throw new Error('Points mode is invalid.')
  if (!isCompetitionPurseMode(purseMode)) throw new Error('Purse mode is invalid.')

  if (holesMode === 'custom_range') {
    if (holeStart === null || holeEnd === null) {
      throw new Error('Custom hole range requires both a start hole and end hole.')
    }
    if (holeStart > holeEnd) {
      throw new Error('Start hole must be less than or equal to end hole.')
    }
  }

  return {
    name,
    description: description || null,
    competition_key: existingCompetitionKey || requestedCompetitionKey || slugifyCompetitionKey(name),
    scoring_format: scoringFormat,
    competition_scope: competitionScope,
    team_size: teamSize,
    balls_to_count: ballsToCount,
    holes_mode: holesMode,
    hole_start: holesMode === 'custom_range' ? holeStart : null,
    hole_end: holesMode === 'custom_range' ? holeEnd : null,
    handicap_mode: handicapMode,
    handicap_allowance: handicapAllowance,
    tiebreaker_mode: tiebreakerMode,
    points_mode: pointsMode,
    purse_mode: purseMode,
    leaderboard_limit: leaderboardLimit,
    config_json: configJson,
    sort_order: sortOrder,
    is_active: isActive,
    updated_at: new Date().toISOString(),
  }
}

async function upsertBirdiePotAddOn(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  params: {
    enabled: boolean
    buyInAmount: number | null
  },
) {
  const { error } = await adminSupabase
    .from('tournament_add_ons')
    .upsert({
      tournament_id: tournamentId,
      add_on_type: 'birdie_pot',
      enabled: params.enabled,
      participation_mode: 'admin_managed_player_inclusion',
      payout_mode: 'shared_pot_all_eligible',
      buy_in_amount: params.enabled ? params.buyInAmount : null,
      config_json: {},
    }, {
      onConflict: 'tournament_id,add_on_type',
    })

  if (error) throw new Error(error.message)
}

function normalizeEventAddOnType(value: string): TournamentAddOnType {
  if (!isTournamentAddOnType(value)) {
    throw new Error('Event add-on type is invalid.')
  }
  return value
}

function buildEventAddOnConfig(params: {
  definition: typeof TOURNAMENT_ADD_ON_DEFINITIONS[TournamentAddOnType]
  existingConfig?: Record<string, any> | null
  holeNumbers: number[]
  targetDescription: string | null
  division?: string | null
  longestDriveHoles?: {
    men: number | null
    women: number | null
  } | null
  closestToPinHoles?: {
    men: number[]
    women: number[]
  } | null
}) {
  const config: Record<string, any> = {
    ...(params.existingConfig ?? {}),
    hole_numbers: params.holeNumbers,
  }

  if (params.division) {
    config.division = params.division
  } else {
    delete config.division
  }

  if (params.longestDriveHoles) {
    config.longest_drive_holes = params.longestDriveHoles
  } else {
    delete config.longest_drive_holes
  }

  if (params.closestToPinHoles) {
    config.closest_to_pin_holes = params.closestToPinHoles
  } else {
    delete config.closest_to_pin_holes
  }

  if (params.definition.type === 'birdie_pot') {
    config.birdie_rule = 'exact_birdie_only'
  }

  if (params.definition.supportsTargetDescription) {
    config.target_description = params.targetDescription
  }

  if (params.definition.type === 'ball_in_sand') {
    config.qualifier_target_type = 'bunker'
  }

  if (params.definition.type === 'ball_in_water') {
    config.qualifier_target_type = 'water'
  }

  if (params.definition.type === 'hit_the_dozer') {
    config.qualifier_target_type = 'paid_entry_pool'
  }

  return config
}

async function upsertTournamentEventAddOn(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  params: {
    addOnType: TournamentAddOnType
    enabled: boolean
    buyInAmount: number | null
    holeNumbers: number[]
    targetDescription: string | null
    division?: string | null
    longestDriveHoles?: {
      men: number | null
      women: number | null
    } | null
    closestToPinHoles?: {
      men: number[]
      women: number[]
    } | null
  },
) {
  const definition = TOURNAMENT_ADD_ON_DEFINITIONS[params.addOnType]
  const existing = await adminSupabase
    .from('tournament_add_ons')
    .select('config_json')
    .eq('tournament_id', tournamentId)
    .eq('add_on_type', definition.type)
    .maybeSingle()

  if (existing.error) throw new Error(existing.error.message)

  const { error } = await adminSupabase
    .from('tournament_add_ons')
    .upsert({
      tournament_id: tournamentId,
      add_on_type: definition.type,
      name: definition.label,
      enabled: params.enabled,
      participation_mode: 'admin_managed_player_inclusion',
      payout_mode:
        definition.type === 'birdie_pot'
          ? 'shared_pot_all_eligible'
          : 'shared_pot_all_eligible',
      result_mode: definition.resultMode,
      buy_in_amount: definition.paidEntry && params.enabled ? params.buyInAmount : null,
      display_order: (TOURNAMENT_ADD_ON_ORDER.indexOf(definition.type) + 1) * 10,
      config_json: buildEventAddOnConfig({
        definition,
        existingConfig: existing.data?.config_json ?? null,
        holeNumbers: params.holeNumbers,
        targetDescription: params.targetDescription,
        division: params.division ?? null,
        longestDriveHoles: params.longestDriveHoles ?? null,
        closestToPinHoles: params.closestToPinHoles ?? null,
      }),
    }, {
      onConflict: 'tournament_id,add_on_type',
    })

  if (error) throw new Error(error.message)
}

function parseSelectedHoleNumbers(formData: FormData, key: string) {
  const selected = formData
    .getAll(key)
    .map((value) => Number(String(value).trim()))
    .filter((hole) => Number.isInteger(hole) && hole >= 1 && hole <= 18) as number[]

  if (selected.length > 0) {
    return Array.from(new Set(selected)).sort((a, b) => a - b)
  }

  return parseHoleNumbersInput(clean(formData.get(key)))
}

function parseSelectedHoleNumbersList(formData: FormData, key: string) {
  return formData
    .getAll(key)
    .map((value) => Number(String(value).trim()))
    .filter((hole) => Number.isInteger(hole) && hole >= 1 && hole <= 18)
    .filter((hole, index, holes) => holes.indexOf(hole) === index)
    .sort((a, b) => a - b)
}

function buildClosestToPinConfig(input: {
  fieldType: ReturnType<typeof normalizeTournamentFieldType>
  division: string | null
  fallbackHoleNumbers: number[]
  menClosestToPinHoles: number[]
  womenClosestToPinHoles: number[]
  existingConfig: Record<string, any> | null | undefined
  parThreeHoles: number[]
}) {
  const normalizedDivision = normalizeTournamentAddOnDivision(input.division, input.fieldType)
  const existingSetup = resolveClosestToPinSetup(input.existingConfig ?? null, input.fieldType)
  let resolvedMenHoles = input.menClosestToPinHoles
  let resolvedWomenHoles = input.womenClosestToPinHoles

  if (input.fieldType === 'men') {
    resolvedMenHoles = resolvedMenHoles.length > 0 ? resolvedMenHoles : (input.fallbackHoleNumbers.length > 0 ? input.fallbackHoleNumbers : existingSetup.menHoles)
    if (resolvedMenHoles.length === 0) throw new Error("Select at least one Men's Closest to the Pin hole.")
    resolvedWomenHoles = []
  } else if (input.fieldType === 'women') {
    resolvedWomenHoles = resolvedWomenHoles.length > 0 ? resolvedWomenHoles : (input.fallbackHoleNumbers.length > 0 ? input.fallbackHoleNumbers : existingSetup.womenHoles)
    if (resolvedWomenHoles.length === 0) throw new Error("Select at least one Women's Closest to the Pin hole.")
    resolvedMenHoles = []
  } else if (normalizedDivision === 'men') {
    resolvedMenHoles = resolvedMenHoles.length > 0 ? resolvedMenHoles : (input.fallbackHoleNumbers.length > 0 ? input.fallbackHoleNumbers : existingSetup.menHoles)
    if (resolvedMenHoles.length === 0) throw new Error("Select at least one Men's Closest to the Pin hole.")
    resolvedWomenHoles = []
  } else if (normalizedDivision === 'women') {
    resolvedWomenHoles = resolvedWomenHoles.length > 0 ? resolvedWomenHoles : (input.fallbackHoleNumbers.length > 0 ? input.fallbackHoleNumbers : existingSetup.womenHoles)
    if (resolvedWomenHoles.length === 0) throw new Error("Select at least one Women's Closest to the Pin hole.")
    resolvedMenHoles = []
  } else {
    resolvedMenHoles = resolvedMenHoles.length > 0 ? resolvedMenHoles : existingSetup.menHoles
    resolvedWomenHoles = resolvedWomenHoles.length > 0 ? resolvedWomenHoles : existingSetup.womenHoles
    if (resolvedMenHoles.length === 0) throw new Error("Select at least one Men's Closest to the Pin hole.")
    if (resolvedWomenHoles.length === 0) throw new Error("Select at least one Women's Closest to the Pin hole.")
  }

  const allClosestToPinHoles = [...resolvedMenHoles, ...resolvedWomenHoles]
  if (allClosestToPinHoles.some((hole) => !input.parThreeHoles.includes(hole))) {
    throw new Error('Closest to the Pin can only use par 3 holes for this course.')
  }
  if (resolvedMenHoles.length > 2 || resolvedWomenHoles.length > 2) {
    throw new Error('Choose up to two Closest to the Pin holes for each division.')
  }

  return {
    division: normalizedDivision,
    closestToPinHoles: {
      men: resolvedMenHoles,
      women: resolvedWomenHoles,
    },
    holeNumbers: Array.from(new Set(allClosestToPinHoles)).sort((a, b) => a - b),
  }
}

function parseSelectedHole(formData: FormData, key: string) {
  const value = clean(formData.get(key))
  if (!value) return null
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 18 ? parsed : null
}

function tournamentPlayerWinnerLabel(profile: any, fallback: { id?: string | null; userId?: string | null }) {
  const full = `${profile?.first_name ?? ''} ${profile?.last_name ?? ''}`.trim()
  return profile?.display_name || full || profile?.email || fallback.userId || fallback.id || 'Player'
}

function normalizeConfigPeopleList(value: unknown) {
  if (!Array.isArray(value)) return [] as Array<{ player_id: string; name: string; recorded_at: string | null }>
  return value
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const playerId = typeof (item as any).player_id === 'string' ? (item as any).player_id.trim() : ''
      const name = typeof (item as any).name === 'string' ? (item as any).name.trim() : ''
      const recordedAt = typeof (item as any).recorded_at === 'string' ? (item as any).recorded_at.trim() : null
      if (!playerId || !name) return null
      return { player_id: playerId, name, recorded_at: recordedAt }
    })
    .filter((item): item is { player_id: string; name: string; recorded_at: string | null } => Boolean(item))
}

async function loadConfiguredTournamentAddOn(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  addOnType: TournamentAddOnType,
) {
  const { data, error } = await adminSupabase
    .from('tournament_add_ons')
    .select('id, tournament_id, add_on_type, enabled, result_mode, buy_in_amount, config_json')
    .eq('tournament_id', tournamentId)
    .eq('add_on_type', addOnType)
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error(`${formatTournamentAddOnLabel(addOnType)} has not been configured for this tournament yet.`)
  return data
}

async function replaceTournamentTeamMembers(
  adminSupabase: ReturnType<typeof createAdminClient>,
  teamId: string,
  userIds: string[],
) {
  const { error: deleteError } = await adminSupabase
    .from('tournament_team_members')
    .delete()
    .eq('team_id', teamId)

  if (deleteError) throw new Error(deleteError.message)

  if (userIds.length === 0) return

  const rows = userIds.map((userId, index) => ({
    team_id: teamId,
    user_id: userId,
    member_order: index + 1,
    is_active: true,
    role: index === 0 ? 'captain' : 'player',
  }))

  const { error } = await adminSupabase.from('tournament_team_members').insert(rows)
  if (error) throw new Error(error.message)
}

async function replacePlayGroupMembers(
  adminSupabase: ReturnType<typeof createAdminClient>,
  groupId: string,
  userIds: string[],
) {
  const { error: deleteError } = await adminSupabase
    .from('play_group_members')
    .delete()
    .eq('group_id', groupId)

  if (deleteError) throw new Error(deleteError.message)

  if (userIds.length === 0) return 0

  const crossCardMap = buildDefaultCrossCardMap(userIds)
  const rows = userIds.map((userId, index) => ({
    group_id: groupId,
    user_id: userId,
    seat_order: index + 1,
    role: index === 0 ? 'scorekeeper' : 'player',
    is_active: true,
    cross_card_target_user_id: crossCardMap.get(userId) ?? null,
  }))

  const { error } = await adminSupabase.from('play_group_members').insert(rows)
  if (error) throw new Error(error.message)
  return rows.length
}

async function verifyTournamentPlayGroup(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  groupId: string,
) {
  const { data, error } = await adminSupabase
    .from('play_groups')
    .select('id, tournament_id')
    .eq('id', groupId)
    .eq('tournament_id', tournamentId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) throw new Error('The selected tee-time group does not belong to this tournament.')
  return data
}

async function removeUsersFromOtherTournamentPlayGroups(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  keepGroupId: string,
  userIds: string[],
) {
  if (userIds.length === 0) return

  const { data: tournamentGroups, error: groupsError } = await adminSupabase
    .from('play_groups')
    .select('id')
    .eq('tournament_id', tournamentId)

  if (groupsError) throw new Error(groupsError.message)

  const otherGroupIds = (tournamentGroups ?? [])
    .map((group) => group.id)
    .filter((groupId) => groupId !== keepGroupId)

  if (otherGroupIds.length === 0) return

  const { error: deleteError } = await adminSupabase
    .from('play_group_members')
    .delete()
    .in('group_id', otherGroupIds)
    .in('user_id', userIds)

  if (deleteError) throw new Error(deleteError.message)
}

async function loadActiveTournamentUserIds(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
) {
  const { data, error } = await adminSupabase
    .from('tournament_players')
    .select('user_id')
    .eq('tournament_id', tournamentId)
    .eq('is_active', true)

  if (error) throw new Error(error.message)
  return (data ?? []).map((row) => row.user_id).filter(Boolean)
}

async function loadAssignedPlayGroupUserIds(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
) {
  const { data: groups, error: groupsError } = await adminSupabase
    .from('play_groups')
    .select('id')
    .eq('tournament_id', tournamentId)

  if (groupsError) throw new Error(groupsError.message)

  const groupIds = (groups ?? []).map((row) => row.id)
  if (groupIds.length === 0) return []

  const { data: members, error: membersError } = await adminSupabase
    .from('play_group_members')
    .select('user_id')
    .in('group_id', groupIds)
    .eq('is_active', true)

  if (membersError) throw new Error(membersError.message)
  return (members ?? []).map((row) => row.user_id).filter(Boolean)
}

export async function updateTournamentBasicsAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'basics')

  try {
  const { user } = await requireAdminUser()
  const name = clean(formData.get('name'))
  const startDate = clean(formData.get('start_date'))
  const endDate = clean(formData.get('end_date'))
  const status = clean(formData.get('status'))
  const eventTemplate = clean(formData.get('event_template'))
  const formatType = clean(formData.get('format_type')) || 'individual_stroke_play'
  const startMode = clean(formData.get('start_mode'))

  if (!tournamentId || !name || !startDate || !endDate) {
    throw new Error('Tournament basics are required.')
  }

  const tournament = await verifyOwnedTournament(tournamentId, user.id)
  const adminSupabase = createAdminClient()

  const { error } = await adminSupabase
    .from('tournaments')
    .update({
      name,
      start_date: startDate,
      end_date: endDate,
      status,
      event_template: eventTemplate,
      event_category: normalizeEventCategory(eventTemplate),
      format_type: formatType,
      start_mode: startMode,
    })
    .eq('id', tournament.id)

  if (error) throw new Error(error.message)
  await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Tournament basics saved.')
}

// TODO(db-migration): add Tournament Details columns to public.tournaments before relying on saves in production.
export async function updateTournamentDetailsAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'details')

  try {
  const { user } = await requireAdminUser()
  const courseName = clean(formData.get('course_name'))
  const formatLabel = clean(formData.get('format_label'))
  const description = clean(formData.get('description'))
  const rules = clean(formData.get('rules'))
  const checkInInfo = clean(formData.get('check_in_info'))
  const prizingNotes = clean(formData.get('prizing_notes'))
  const sponsorNotes = clean(formData.get('sponsor_notes'))
  const publicNotes = clean(formData.get('public_notes'))

  if (!tournamentId) {
    throw new Error('Tournament id is required.')
  }

  const tournament = await verifyOwnedTournament(tournamentId, user.id)
  const adminSupabase = createAdminClient()

  const { error } = await adminSupabase
    .from('tournaments')
    .update({
      course_name: courseName || null,
      format_label: formatLabel || null,
      description: description || null,
      rules: rules || null,
      check_in_info: checkInInfo || null,
      prizing_notes: prizingNotes || null,
      sponsor_notes: sponsorNotes || null,
      public_notes: publicNotes || null,
    })
    .eq('id', tournament.id)

  if (error) throw new Error(error.message)
  await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Tournament details saved.')
}

// TODO(db-migration): add Stableford scaffolding columns to public.tournaments and
// the public.tournament_special_hole_rules table before relying on this action in production.
export async function updateTournamentScoringAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'scoring')

  try {
    const { user } = await requireAdminUser()
    const scoringFormat = clean(formData.get('scoring_format')) || 'stroke_play'
    const stablefordMode = clean(formData.get('stableford_mode')) || 'standard'
    const stablefordModifiedPreset = clean(formData.get('stableford_modified_preset')) || 'club_default'
    const handicapEnabled = cleanBoolean(formData, 'handicap_enabled')
    const holeCountRaw = clean(formData.get('hole_count')) || '18'
    const unlimitedRoundsAllowed = cleanBoolean(formData, 'unlimited_rounds_allowed')
    const bestRoundsCount = normalizePositiveInteger(clean(formData.get('best_rounds_count')), 'Best rounds count')
    const specialHoleRules = parseJson<Array<{
      holeNumber: number
      mustHoleOut?: boolean
      trackStrokeTally?: boolean
    }>>(clean(formData.get('special_hole_rules')), [])

    if (!tournamentId) {
      throw new Error('Tournament id is required.')
    }

    if (!['stroke_play', 'stableford'].includes(scoringFormat)) {
      throw new Error('Invalid scoring format.')
    }

    if (!['standard', 'net', 'modified'].includes(stablefordMode)) {
      throw new Error('Invalid Stableford mode.')
    }

    if (!['club_default'].includes(stablefordModifiedPreset)) {
      throw new Error('Invalid Modified Stableford preset.')
    }

    const holeCount = normalizePositiveInteger(holeCountRaw, 'Hole count')
    if (holeCount === null || holeCount > 18) {
      throw new Error('Hole count must be between 1 and 18.')
    }

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    if (isMatchPlayTournamentFormat(tournament.format_type)) {
      await revalidateTournamentAdminPaths(tournament.id)
      redirectToTournamentResult(tournament.id, view, 'notice', 'Match Play setup is managed in the mobile app for now.')
    }
    const adminSupabase = createAdminClient()

    const checkboxRules = Array.from({ length: 18 }, (_, index) => index + 1)
      .map((holeNumber) => ({
        holeNumber,
        mustHoleOut: cleanBoolean(formData, `must_hole_out_${holeNumber}`),
        trackStrokeTally: cleanBoolean(formData, `track_stroke_tally_${holeNumber}`),
      }))
      .filter((rule) => rule.mustHoleOut || rule.trackStrokeTally)

    const normalizedSpecialHoleRules = normalizeSpecialHoleRulesForTemplate(
      tournament.event_template,
      (checkboxRules.length > 0 ? checkboxRules : specialHoleRules)
      .map((rule) => ({
        hole_number: Number(rule.holeNumber),
        must_hole_out: !!rule.mustHoleOut,
        track_stroke_tally: !!rule.trackStrokeTally,
      }))
      .filter((rule) => rule.must_hole_out || rule.track_stroke_tally),
    )

    if (normalizedSpecialHoleRules.some((rule) => !Number.isInteger(rule.hole_number) || rule.hole_number < 1 || rule.hole_number > 18)) {
      throw new Error('Special hole rules must target holes between 1 and 18.')
    }

    const uniqueHoleNumbers = new Set(normalizedSpecialHoleRules.map((rule) => rule.hole_number))
    if (uniqueHoleNumbers.size !== normalizedSpecialHoleRules.length) {
      throw new Error('Only one special rule entry is allowed per hole.')
    }
    const revealSpecialHoleTalliesAfterEvent = tournament.event_template === 'stableford_7_day'

    const { error: tournamentError } = await adminSupabase
      .from('tournaments')
      .update({
        scoring_format: scoringFormat,
        stableford_mode: stablefordMode,
        stableford_modified_preset:
          scoringFormat === 'stableford' && stablefordMode === 'modified'
            ? stablefordModifiedPreset
            : null,
        handicap_enabled: scoringFormat === 'stableford' && stablefordMode === 'net' ? true : handicapEnabled,
        hole_count: holeCount,
        unlimited_rounds_allowed: unlimitedRoundsAllowed,
        best_rounds_count: bestRoundsCount,
        reveal_special_hole_tallies_after_event: revealSpecialHoleTalliesAfterEvent,
      })
      .eq('id', tournament.id)

    if (tournamentError) throw new Error(tournamentError.message)

    const { error: deleteRulesError } = await adminSupabase
      .from('tournament_special_hole_rules')
      .delete()
      .eq('tournament_id', tournament.id)

    if (deleteRulesError) throw new Error(deleteRulesError.message)

    if (normalizedSpecialHoleRules.length > 0) {
      const { error: insertRulesError } = await adminSupabase
        .from('tournament_special_hole_rules')
        .insert(
          normalizedSpecialHoleRules.map((rule) => ({
            tournament_id: tournament.id,
            ...rule,
          })),
        )

      if (insertRulesError) throw new Error(insertRulesError.message)
    }

    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Tournament scoring setup saved.')
}

// TODO(db-migration): add tournament_add_ons and tournament_add_on_entries before
// relying on Birdie Pot v1 add-on management in production.
export async function updateTournamentBirdiePotAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'players')

  try {
    const { user } = await requireAdminUser()
    const enabled = cleanBoolean(formData, 'birdie_pot_enabled')
    const buyInAmount = normalizeCurrencyAmount(clean(formData.get('birdie_pot_amount')), 'Birdie Pot buy-in amount')

    if (!tournamentId) {
      throw new Error('Tournament id is required.')
    }

    if (enabled && (buyInAmount === null || buyInAmount <= 0)) {
      throw new Error('Birdie Pot buy-in amount must be greater than zero when enabled.')
    }

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()

    const { error: tournamentError } = await adminSupabase
      .from('tournaments')
      .update({
        birdie_pot_enabled: enabled,
        birdie_pot_share_mode: 'single_share',
        birdie_pot_amount: enabled ? buyInAmount : 0,
      })
      .eq('id', tournament.id)

    if (tournamentError) throw new Error(tournamentError.message)

    await upsertBirdiePotAddOn(adminSupabase, tournament.id, {
      enabled,
      buyInAmount: enabled ? buyInAmount : null,
    })

    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Birdie Pot settings saved.')
}

export async function saveTournamentEventAddOnAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'event-add-ons')
  const openAddOnParams = getOpenAddOnRedirectParams(formData)
  let addOnLabel = 'Event add-on'

  try {
    const { user } = await requireAdminUser()
    const addOnType = normalizeEventAddOnType(clean(formData.get('add_on_type')))
    const definition = TOURNAMENT_ADD_ON_DEFINITIONS[addOnType]
    addOnLabel = definition.label
    const enabled = cleanBoolean(formData, `enabled_${addOnType}`) || cleanBoolean(formData, 'enabled')
    const buyInAmount = normalizeCurrencyAmount(
      clean(formData.get(`buy_in_amount_${addOnType}`)) || clean(formData.get('buy_in_amount')),
      `${definition.label} buy-in amount`,
    )
    const holeNumbers = parseSelectedHoleNumbers(formData, `hole_numbers_${addOnType}`)
    const fallbackHoleNumbers = holeNumbers.length > 0 ? holeNumbers : parseSelectedHoleNumbers(formData, 'hole_numbers')
    const targetDescription =
      clean(formData.get(`target_description_${addOnType}`)) || clean(formData.get('target_description')) || null
    const selectedDivision =
      clean(formData.get(`division_${addOnType}`)) || clean(formData.get('division')) || null
    const menLongestDriveHole = parseSelectedHole(formData, `men_hole_${addOnType}`)
    const womenLongestDriveHole = parseSelectedHole(formData, `women_hole_${addOnType}`)
    const menClosestToPinHoles = parseSelectedHoleNumbersList(formData, `men_holes_${addOnType}`)
    const womenClosestToPinHoles = parseSelectedHoleNumbersList(formData, `women_holes_${addOnType}`)

    if (!tournamentId) {
      throw new Error('Tournament id is required.')
    }

    const usesDivisionSpecificClosestToPinHoles =
      addOnType === 'closest_to_pin_prize' || addOnType === 'closest_to_pin_pot'

    if (fallbackHoleNumbers.length === 0 && addOnType !== 'longest_drive' && !usesDivisionSpecificClosestToPinHoles) {
      throw new Error(`${definition.label} must have at least one valid hole number between 1 and 18.`)
    }

    if (definition.paidEntry && enabled && (buyInAmount === null || buyInAmount <= 0)) {
      throw new Error(`${definition.label} buy-in amount must be greater than zero when enabled.`)
    }

    if (definition.supportsTargetDescription && enabled && !targetDescription) {
      throw new Error(`${definition.label} target description is required when enabled.`)
    }

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    const fieldType = normalizeTournamentFieldType(tournament.event_template)
    const allowedDivisions = allowedDivisionsForTournament(fieldType)
    const division = supportsDivisionSelection(addOnType)
      ? normalizeTournamentAddOnDivision(selectedDivision, fieldType)
      : null
    const resolvedHoleNumbers = [...fallbackHoleNumbers]
    let longestDriveHoles: { men: number | null; women: number | null } | null = null
    let closestToPinHoles: { men: number[]; women: number[] } | null = null
    const debugBeforeConfig = await adminSupabase
      .from('tournament_add_ons')
      .select('config_json, enabled, buy_in_amount')
      .eq('tournament_id', tournament.id)
      .eq('add_on_type', addOnType)
      .maybeSingle()

    if (supportsDivisionSelection(addOnType) && selectedDivision && !allowedDivisions.includes(selectedDivision as any)) {
      throw new Error(`${definition.label} must use a division option supported by this tournament field.`)
    }

    if (usesDivisionSpecificClosestToPinHoles && enabled) {
      const parThreeHoles = parThreeHolesForCourse(tournament.course_name)
      if (parThreeHoles.length === 0) {
        throw new Error('Closest to the Pin par-3 hole data is not available for this course yet.')
      }
      const closestToPinConfig = buildClosestToPinConfig({
        fieldType,
        division,
        fallbackHoleNumbers,
        menClosestToPinHoles,
        womenClosestToPinHoles,
        existingConfig: debugBeforeConfig.data?.config_json ?? null,
        parThreeHoles,
      })

      closestToPinHoles = closestToPinConfig.closestToPinHoles
      resolvedHoleNumbers.length = 0
      for (const hole of closestToPinConfig.holeNumbers) {
        resolvedHoleNumbers.push(hole)
      }
    }

    if (addOnType === 'longest_drive' && enabled) {
      const existingSetup = resolveLongestDriveSetup(debugBeforeConfig.data?.config_json ?? null, fieldType)
      let resolvedMenHole = menLongestDriveHole
      let resolvedWomenHole = womenLongestDriveHole

      if (fieldType === 'men') {
        resolvedMenHole = resolvedMenHole ?? resolvedHoleNumbers[0] ?? existingSetup.menHole
        if (!resolvedMenHole) throw new Error("Select the Men's Longest Drive hole.")
        resolvedWomenHole = null
      } else if (fieldType === 'women') {
        resolvedWomenHole = resolvedWomenHole ?? resolvedHoleNumbers[0] ?? existingSetup.womenHole
        if (!resolvedWomenHole) throw new Error("Select the Women's Longest Drive hole.")
        resolvedMenHole = null
      } else if (division === 'men') {
        resolvedMenHole = resolvedMenHole ?? resolvedHoleNumbers[0] ?? existingSetup.menHole
        if (!resolvedMenHole) throw new Error("Select the Men's Longest Drive hole.")
        resolvedWomenHole = null
      } else if (division === 'women') {
        resolvedWomenHole = resolvedWomenHole ?? resolvedHoleNumbers[0] ?? existingSetup.womenHole
        if (!resolvedWomenHole) throw new Error("Select the Women's Longest Drive hole.")
        resolvedMenHole = null
      } else {
        resolvedMenHole = resolvedMenHole ?? resolvedHoleNumbers[0] ?? existingSetup.menHole
        resolvedWomenHole = resolvedWomenHole ?? resolvedHoleNumbers[1] ?? resolvedHoleNumbers[0] ?? existingSetup.womenHole
        if (!resolvedMenHole) throw new Error("Select the Men's Longest Drive hole.")
        if (!resolvedWomenHole) throw new Error("Select the Women's Longest Drive hole.")
      }

      longestDriveHoles = {
        men: resolvedMenHole,
        women: resolvedWomenHole,
      }

      resolvedHoleNumbers.length = 0
      if (resolvedMenHole) resolvedHoleNumbers.push(resolvedMenHole)
      if (resolvedWomenHole && !resolvedHoleNumbers.includes(resolvedWomenHole)) resolvedHoleNumbers.push(resolvedWomenHole)
    }

    if (process.env.NODE_ENV !== 'production') {
      console.log('[event-addons-save-debug]', {
        tournamentId: tournament.id,
        addonKey: addOnType,
        receivedFormData: {
          enabled,
          division: selectedDivision,
          hole_numbers: formData.getAll(`hole_numbers_${addOnType}`).map((value) => String(value)),
          men_holes: formData.getAll(`men_holes_${addOnType}`).map((value) => String(value)),
          women_holes: formData.getAll(`women_holes_${addOnType}`).map((value) => String(value)),
          men_hole: clean(formData.get(`men_hole_${addOnType}`)),
          women_hole: clean(formData.get(`women_hole_${addOnType}`)),
        },
        payload: {
          enabled,
          division,
          resolvedHoleNumbers,
          menClosestToPinHoles,
          womenClosestToPinHoles,
          closestToPinHoles,
          parsedClosestConfig: usesDivisionSpecificClosestToPinHoles && closestToPinHoles
            ? {
              division,
              closest_to_pin_holes: closestToPinHoles,
              hole_numbers: resolvedHoleNumbers,
            }
            : null,
          menLongestDriveHole,
          womenLongestDriveHole,
          longestDriveHoles,
          buyInAmount,
          targetDescription,
        },
        beforeConfig: debugBeforeConfig.data ?? null,
      })
    }

    if (addOnType === 'birdie_pot') {
      const { error: tournamentError } = await adminSupabase
        .from('tournaments')
        .update({
          birdie_pot_enabled: enabled,
          birdie_pot_share_mode: 'single_share',
          birdie_pot_amount: enabled ? buyInAmount : 0,
        })
        .eq('id', tournament.id)

      if (tournamentError) throw new Error(tournamentError.message)
    }

    await upsertTournamentEventAddOn(adminSupabase, tournament.id, {
      addOnType,
      enabled,
      buyInAmount: definition.paidEntry && enabled ? buyInAmount : null,
      holeNumbers: resolvedHoleNumbers,
      targetDescription,
      division,
      longestDriveHoles,
      closestToPinHoles,
    })

    const debugAfterConfig = await adminSupabase
      .from('tournament_add_ons')
      .select('config_json, enabled, buy_in_amount')
      .eq('tournament_id', tournament.id)
      .eq('add_on_type', addOnType)
      .maybeSingle()

    if (process.env.NODE_ENV !== 'production') {
      console.log('[event-addons-save-debug]', {
        tournamentId: tournament.id,
        addonKey: addOnType,
        afterConfig: debugAfterConfig.data ?? null,
        saveResult: 'success',
      })
    }

    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.log('[event-addons-save-debug]', {
        tournamentId,
        addonKey: addOnLabel,
        saveResult: 'error',
        error: error instanceof Error ? error.message : String(error),
      })
    }
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error), openAddOnParams)
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', `${addOnLabel} settings saved.`, openAddOnParams)
}

export async function saveTournamentAddOnQualifierAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'event-add-ons')
  const openAddOnParams = getOpenAddOnRedirectParams(formData)

  try {
    const { user } = await requireAdminUser()
    const addOnType = normalizeEventAddOnType(clean(formData.get('add_on_type')))
    const tournamentPlayerId = clean(formData.get('tournament_player_id'))
    const qualifierNotes = clean(formData.get('qualifier_notes')) || null

    if (!tournamentId || !tournamentPlayerId) {
      throw new Error('Tournament and qualifier player are required.')
    }

    await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    const addOn = await loadConfiguredTournamentAddOn(adminSupabase, tournamentId, addOnType)
    const definition = TOURNAMENT_ADD_ON_DEFINITIONS[addOnType]

    if (!definition.supportsQualifiers) {
      throw new Error(`${definition.label} does not use qualifier records.`)
    }

    const { data: tournamentPlayer, error: playerError } = await adminSupabase
      .from('tournament_players')
      .select('id, user_id, is_active, profiles(first_name, last_name, email)')
      .eq('id', tournamentPlayerId)
      .eq('tournament_id', tournamentId)
      .eq('is_active', true)
      .maybeSingle()

    if (playerError) throw playerError
    if (!tournamentPlayer) throw new Error('Qualifier player must be an active tournament player.')

    if (addOnType === 'ball_in_sand' || addOnType === 'ball_in_water' || addOnType === 'hit_the_dozer') {
      if (definition.paidEntry) {
        const entryRes = await adminSupabase
          .from('tournament_add_on_entries')
          .select('id')
          .eq('tournament_add_on_id', addOn.id)
          .eq('tournament_player_id', tournamentPlayer.id)
          .eq('is_active', true)
          .maybeSingle()

        if (entryRes.error) throw entryRes.error
        if (!entryRes.data) {
          throw new Error(`${definition.label} qualifiers must come from active paid entrants.`)
        }
      }

      const currentQualifiers = normalizeConfigPeopleList(addOn.config_json?.qualifiers)
      const nextQualifier = {
        player_id: tournamentPlayer.id,
        name: tournamentPlayerWinnerLabel(tournamentPlayer.profiles, { id: tournamentPlayer.id, userId: tournamentPlayer.user_id }),
        recorded_at: new Date().toISOString(),
      }
      const mergedQualifiers = [
        ...currentQualifiers.filter((item) => item.player_id !== tournamentPlayer.id),
        nextQualifier,
      ]
      const updatedConfig: Record<string, any> = {
        ...(addOn.config_json ?? {}),
        qualifiers: mergedQualifiers,
      }

      if (addOnType === 'hit_the_dozer') {
        updatedConfig.winners = mergedQualifiers
      }

      const { error } = await adminSupabase
        .from('tournament_add_ons')
        .update({ config_json: updatedConfig })
        .eq('id', addOn.id)

      if (error) throw error

      await revalidateTournamentAdminPaths(tournamentId)
      redirectToTournamentResult(tournamentId, view, 'notice', addOnType === 'hit_the_dozer' ? 'Dozer winner saved.' : 'Qualifier saved.', openAddOnParams)
    }

    const { error } = await adminSupabase
      .from('tournament_add_on_qualifiers')
      .upsert({
        tournament_add_on_id: addOn.id,
        tournament_player_id: tournamentPlayer.id,
        user_id: tournamentPlayer.user_id,
        notes: qualifierNotes,
        metadata_json: {},
      }, {
        onConflict: 'tournament_add_on_id,tournament_player_id',
      })

    if (error) throw error

    await revalidateTournamentAdminPaths(tournamentId)
  } catch (error) {
    if (isNextRedirectError(error)) throw error
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error), openAddOnParams)
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Qualifier saved.', openAddOnParams)
}

export async function deleteTournamentAddOnQualifierAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'event-add-ons')
  const openAddOnParams = getOpenAddOnRedirectParams(formData)

  try {
    const { user } = await requireAdminUser()
    const addOnType = normalizeEventAddOnType(clean(formData.get('add_on_type')))
    const qualifierId = clean(formData.get('qualifier_id'))

    if (!tournamentId || !qualifierId) {
      throw new Error('Tournament and qualifier are required.')
    }

    await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()

    if (addOnType === 'ball_in_sand' || addOnType === 'ball_in_water' || addOnType === 'hit_the_dozer') {
      const addOn = await loadConfiguredTournamentAddOn(adminSupabase, tournamentId, addOnType)
      const currentQualifiers = normalizeConfigPeopleList(addOn.config_json?.qualifiers)
      const nextQualifiers = currentQualifiers.filter((item) => item.player_id !== qualifierId)
      const updatedConfig: Record<string, any> = {
        ...(addOn.config_json ?? {}),
        qualifiers: nextQualifiers,
      }

      if (addOnType === 'hit_the_dozer') {
        updatedConfig.winners = nextQualifiers
      } else if (addOn.config_json?.winner?.player_id === qualifierId) {
        delete updatedConfig.winner
      }

      const { error } = await adminSupabase
        .from('tournament_add_ons')
        .update({ config_json: updatedConfig })
        .eq('id', addOn.id)

      if (error) throw error

      await revalidateTournamentAdminPaths(tournamentId)
      redirectToTournamentResult(tournamentId, view, 'notice', 'Qualifier removed.', openAddOnParams)
    }

    const { error } = await adminSupabase
      .from('tournament_add_on_qualifiers')
      .delete()
      .eq('id', qualifierId)

    if (error) throw error

    await revalidateTournamentAdminPaths(tournamentId)
  } catch (error) {
    if (isNextRedirectError(error)) throw error
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error), openAddOnParams)
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Qualifier removed.', openAddOnParams)
}

export async function saveTournamentAddOnWinnerAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'event-add-ons')
  const openAddOnParams = getOpenAddOnRedirectParams(formData)

  try {
    const { user } = await requireAdminUser()
    const addOnType = normalizeEventAddOnType(clean(formData.get('add_on_type')))
    const tournamentPlayerId = clean(formData.get('tournament_player_id'))
    const menTournamentPlayerId = clean(formData.get('men_tournament_player_id'))
    const womenTournamentPlayerId = clean(formData.get('women_tournament_player_id'))
    const sourceQualifierId = clean(formData.get('source_qualifier_id')) || null
    const winnerNotes = clean(formData.get('winner_notes')) || null
    const simpleDivisionWinnerAddOn =
      addOnType === 'longest_drive' || addOnType === 'closest_to_pin_prize' || addOnType === 'closest_to_pin_pot'

    if (!tournamentId) {
      throw new Error('Tournament and winner player are required.')
    }

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    const addOn = await loadConfiguredTournamentAddOn(adminSupabase, tournamentId, addOnType)
    const definition = TOURNAMENT_ADD_ON_DEFINITIONS[addOnType]

    if (simpleDivisionWinnerAddOn) {
      const fieldType = normalizeTournamentFieldType(tournament.event_template)
      const division = normalizeTournamentAddOnDivision(addOn.config_json?.division, fieldType)
      const activeDivisions =
        fieldType === 'men'
          ? ['men']
          : fieldType === 'women'
            ? ['women']
            : division === 'men'
              ? ['men']
              : division === 'women'
                ? ['women']
                : ['men', 'women']

      const longestDriveSetup = resolveLongestDriveSetup(addOn.config_json ?? null, fieldType)
      const closestToPinSetup = resolveClosestToPinSetup(addOn.config_json ?? null, fieldType)
      const recordedAt = new Date().toISOString()
      const existingWinnerConfig = typeof addOn.config_json?.winners === 'object' && addOn.config_json?.winners
        ? addOn.config_json.winners
        : {}
      const existingWinnersByHoleConfig = typeof addOn.config_json?.winners_by_hole === 'object' && addOn.config_json?.winners_by_hole
        ? addOn.config_json.winners_by_hole
        : {}

      const loadTournamentWinner = async (nextTournamentPlayerId: string, sideLabel: 'men' | 'women') => {
        const { data, error } = await adminSupabase
          .from('tournament_players')
          .select('id, user_id, is_active, profiles(first_name, last_name, email, flight, member_status)')
          .eq('id', nextTournamentPlayerId)
          .eq('tournament_id', tournamentId)
          .eq('is_active', true)
          .maybeSingle()

        if (error) throw error
        if (!data) throw new Error(`${sideLabel === 'men' ? "Men's" : "Women's"} winner must be an active tournament player.`)

        if (definition.paidEntry) {
          const entryRes = await adminSupabase
            .from('tournament_add_on_entries')
            .select('id')
            .eq('tournament_add_on_id', addOn.id)
            .eq('tournament_player_id', data.id)
            .eq('is_active', true)
            .maybeSingle()

          if (entryRes.error) throw entryRes.error
          if (!entryRes.data) {
            throw new Error(`${definition.label} winners must come from active paid entrants.`)
          }
        }

        return data
      }

      if (addOnType === 'longest_drive') {
        const resolveWinnerHole = (side: 'men' | 'women') => {
          const hole = side === 'men' ? longestDriveSetup.menHole : longestDriveSetup.womenHole
          if (!hole) {
            throw new Error(`${definition.label} ${side === 'men' ? "men's" : "women's"} hole must be configured before recording a winner.`)
          }
          return hole
        }

        const nextWinners: Record<'men' | 'women', Record<string, any> | null> = {
          men: existingWinnerConfig.men ?? null,
          women: existingWinnerConfig.women ?? null,
        }

        if (activeDivisions.includes('men')) {
          if (menTournamentPlayerId) {
            const menPlayer = await loadTournamentWinner(menTournamentPlayerId, 'men')
            nextWinners.men = {
              player_id: menPlayer.id,
              name: tournamentPlayerWinnerLabel(menPlayer.profiles, { id: menPlayer.id, userId: menPlayer.user_id }),
              hole: resolveWinnerHole('men'),
              recorded_at: recordedAt,
            }
          } else if (!nextWinners.men) {
            nextWinners.men = null
          }
        }

        if (activeDivisions.includes('women')) {
          if (womenTournamentPlayerId) {
            const womenPlayer = await loadTournamentWinner(womenTournamentPlayerId, 'women')
            nextWinners.women = {
              player_id: womenPlayer.id,
              name: tournamentPlayerWinnerLabel(womenPlayer.profiles, { id: womenPlayer.id, userId: womenPlayer.user_id }),
              hole: resolveWinnerHole('women'),
              recorded_at: recordedAt,
            }
          } else if (!nextWinners.women) {
            nextWinners.women = null
          }
        }

        if (activeDivisions.length === 1) {
          const onlyDivision = activeDivisions[0] as 'men' | 'women'
          if (!nextWinners[onlyDivision]) {
            throw new Error(`Select the ${onlyDivision === 'men' ? "Men's" : "Women's"} winner.`)
          }
        }

        if (activeDivisions.length === 2 && !nextWinners.men && !nextWinners.women) {
          throw new Error('Select at least one winner before saving.')
        }

        const updatedConfig = {
          ...(addOn.config_json ?? {}),
          winners: {
            ...(addOn.config_json?.winners ?? {}),
            men: activeDivisions.includes('men') ? nextWinners.men : null,
            women: activeDivisions.includes('women') ? nextWinners.women : null,
          },
        }

        const { error } = await adminSupabase
          .from('tournament_add_ons')
          .update({
            config_json: updatedConfig,
          })
          .eq('id', addOn.id)

        if (error) throw error

        await revalidateTournamentAdminPaths(tournamentId)
        redirectToTournamentResult(tournamentId, view, 'notice', activeDivisions.length === 2 ? 'Winners saved.' : 'Winner saved.', openAddOnParams)
      }

      const buildExistingHoleWinnerMap = (side: 'men' | 'women') => {
        const source = existingWinnersByHoleConfig?.[side]
        const result: Record<number, Record<string, any>> = {}
        if (!source || typeof source !== 'object') return result

        for (const [holeKey, winner] of Object.entries(source)) {
          const hole = Number(holeKey)
          if (!Number.isInteger(hole) || hole < 1 || hole > 18 || !winner || typeof winner !== 'object') continue
          result[hole] = winner as Record<string, any>
        }

        return result
      }

      const nextWinnersByHole: Record<'men' | 'women', Record<number, Record<string, any>>> = {
        men: buildExistingHoleWinnerMap('men'),
        women: buildExistingHoleWinnerMap('women'),
      }

      let savedWinnerCount = 0

      for (const side of activeDivisions as Array<'men' | 'women'>) {
        const holes = side === 'men' ? closestToPinSetup.menHoles : closestToPinSetup.womenHoles
        if (holes.length === 0) {
          throw new Error(`${definition.label} ${side === 'men' ? "men's" : "women's"} holes must be configured before recording a winner.`)
        }

        for (const hole of holes) {
          const submittedPlayerId = clean(formData.get(`${side}_tournament_player_id_${hole}`))
          if (!submittedPlayerId) {
            if (nextWinnersByHole[side][hole]) {
              savedWinnerCount += 1
            }
            continue
          }

          const winnerPlayer = await loadTournamentWinner(submittedPlayerId, side)
          nextWinnersByHole[side][hole] = {
            player_id: winnerPlayer.id,
            name: tournamentPlayerWinnerLabel(winnerPlayer.profiles, { id: winnerPlayer.id, userId: winnerPlayer.user_id }),
            hole,
            recorded_at: recordedAt,
          }
          savedWinnerCount += 1
        }
      }

      if (savedWinnerCount === 0) {
        throw new Error('Select at least one winner before saving.')
      }

      const nextLegacyWinners: Record<'men' | 'women', Record<string, any> | null> = {
        men: existingWinnerConfig.men ?? null,
        women: existingWinnerConfig.women ?? null,
      }

      for (const side of activeDivisions as Array<'men' | 'women'>) {
        const holes = side === 'men' ? closestToPinSetup.menHoles : closestToPinSetup.womenHoles
        if (holes.length === 1) {
          nextLegacyWinners[side] = nextWinnersByHole[side][holes[0]] ?? null
        }
      }

      const updatedConfig = {
        ...(addOn.config_json ?? {}),
        winners: {
          ...(addOn.config_json?.winners ?? {}),
          men: activeDivisions.includes('men') ? nextLegacyWinners.men : null,
          women: activeDivisions.includes('women') ? nextLegacyWinners.women : null,
        },
        winners_by_hole: {
          ...(addOn.config_json?.winners_by_hole ?? {}),
          men: activeDivisions.includes('men') ? nextWinnersByHole.men : {},
          women: activeDivisions.includes('women') ? nextWinnersByHole.women : {},
        },
      }

      const { error } = await adminSupabase
        .from('tournament_add_ons')
        .update({
          config_json: updatedConfig,
        })
        .eq('id', addOn.id)

      if (error) throw error

      await revalidateTournamentAdminPaths(tournamentId)
      redirectToTournamentResult(tournamentId, view, 'notice', activeDivisions.length === 2 ? 'Winners saved.' : 'Winner saved.', openAddOnParams)
    }

    if (!tournamentPlayerId) {
      throw new Error('Tournament and winner player are required.')
    }

    const { data: tournamentPlayer, error: playerError } = await adminSupabase
      .from('tournament_players')
      .select('id, user_id, is_active')
      .eq('id', tournamentPlayerId)
      .eq('tournament_id', tournamentId)
      .eq('is_active', true)
      .maybeSingle()

    if (playerError) throw playerError
    if (!tournamentPlayer) throw new Error('Winner player must be an active tournament player.')

    let resolvedQualifierId = sourceQualifierId

    if (definition.supportsQualifiers) {
      const qualifierRes = await adminSupabase
        .from('tournament_add_on_qualifiers')
        .select('id')
        .eq('tournament_add_on_id', addOn.id)
        .eq('tournament_player_id', tournamentPlayer.id)
        .maybeSingle()

      if (qualifierRes.error) throw qualifierRes.error
      if (!qualifierRes.data) {
        throw new Error(`${definition.label} winners must come from the qualifier pool.`)
      }

      resolvedQualifierId = resolvedQualifierId ?? qualifierRes.data.id
    }

    if (definition.paidEntry) {
      const entryRes = await adminSupabase
        .from('tournament_add_on_entries')
        .select('id')
        .eq('tournament_add_on_id', addOn.id)
        .eq('tournament_player_id', tournamentPlayer.id)
        .eq('is_active', true)
        .maybeSingle()

      if (entryRes.error) throw entryRes.error
      if (!entryRes.data) {
        throw new Error(`${definition.label} winners must come from active paid entrants.`)
      }
    }

    const { error } = await adminSupabase
      .from('tournament_add_on_winners')
      .upsert({
        tournament_add_on_id: addOn.id,
        tournament_player_id: tournamentPlayer.id,
        user_id: tournamentPlayer.user_id,
        source_qualifier_id: resolvedQualifierId,
        notes: winnerNotes,
        placement: 1,
        metadata_json: {},
      }, {
        onConflict: 'tournament_add_on_id,tournament_player_id',
      })

    if (error) throw error

    await revalidateTournamentAdminPaths(tournamentId)
  } catch (error) {
    if (isNextRedirectError(error)) throw error
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error), openAddOnParams)
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Winner saved.', openAddOnParams)
}

export async function deleteTournamentAddOnWinnerAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'event-add-ons')
  const openAddOnParams = getOpenAddOnRedirectParams(formData)

  try {
    const { user } = await requireAdminUser()
    const winnerId = clean(formData.get('winner_id'))

    if (!tournamentId || !winnerId) {
      throw new Error('Tournament and winner are required.')
    }

    await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()

    const { error } = await adminSupabase
      .from('tournament_add_on_winners')
      .delete()
      .eq('id', winnerId)

    if (error) throw error

    await revalidateTournamentAdminPaths(tournamentId)
  } catch (error) {
    if (isNextRedirectError(error)) throw error
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error), openAddOnParams)
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Winner removed.', openAddOnParams)
}

export async function drawTournamentAddOnWinnerAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'event-add-ons')
  const openAddOnParams = getOpenAddOnRedirectParams(formData)

  try {
    const { user } = await requireAdminUser()
    const addOnType = normalizeEventAddOnType(clean(formData.get('add_on_type')))

    if (!tournamentId) {
      throw new Error('Tournament id is required.')
    }

    await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    const addOn = await loadConfiguredTournamentAddOn(adminSupabase, tournamentId, addOnType)
    const definition = TOURNAMENT_ADD_ON_DEFINITIONS[addOnType]

    if (!definition.supportsWinnerDraw) {
      throw new Error(`${definition.label} does not support winner draws.`)
    }

    if (addOnType === 'hit_the_dozer') {
      throw new Error('Hit the Dozer does not use a random single-winner draw. All qualified players share the pot.')
    }

    if (addOnType === 'ball_in_sand' || addOnType === 'ball_in_water') {
      const qualifiers = normalizeConfigPeopleList(addOn.config_json?.qualifiers)
      if (qualifiers.length === 0) {
        throw new Error('Add at least one qualified player before picking a winner.')
      }

      const winner = qualifiers[Math.floor(Math.random() * qualifiers.length)]
      const updatedConfig = {
        ...(addOn.config_json ?? {}),
        winner: {
          player_id: winner.player_id,
          name: winner.name,
          recorded_at: new Date().toISOString(),
          picked_from_count: qualifiers.length,
        },
      }

      const { error } = await adminSupabase
        .from('tournament_add_ons')
        .update({ config_json: updatedConfig })
        .eq('id', addOn.id)

      if (error) throw error

      await revalidateTournamentAdminPaths(tournamentId)
      redirectToTournamentResult(tournamentId, view, 'notice', 'Winner drawn.', openAddOnParams)
    }

    const [qualifiersRes, entriesRes, existingWinnersRes] = await Promise.all([
      adminSupabase
        .from('tournament_add_on_qualifiers')
        .select('id, tournament_player_id, user_id')
        .eq('tournament_add_on_id', addOn.id),
      adminSupabase
        .from('tournament_add_on_entries')
        .select('id, tournament_player_id, user_id')
        .eq('tournament_add_on_id', addOn.id)
        .eq('is_active', true),
      adminSupabase
        .from('tournament_add_on_winners')
        .select('tournament_player_id')
        .eq('tournament_add_on_id', addOn.id),
    ])

    if (qualifiersRes.error) throw qualifiersRes.error
    if (entriesRes.error) throw entriesRes.error
    if (existingWinnersRes.error) throw existingWinnersRes.error

    const existingWinnerIds = new Set((existingWinnersRes.data ?? []).map((row: any) => row.tournament_player_id))
    const activeEntryPlayerIds = new Set((entriesRes.data ?? []).map((row: any) => row.tournament_player_id))
    const sourceRows = (qualifiersRes.data ?? [])
      .filter((row: any) => definition.resultMode !== 'qualifier_paid' || activeEntryPlayerIds.has(row.tournament_player_id))
      .map((row: any) => ({
        tournament_player_id: row.tournament_player_id,
        user_id: row.user_id,
        source_qualifier_id: row.id,
      }))

    const availableRows = sourceRows.filter((row: any) => !existingWinnerIds.has(row.tournament_player_id))
    if (availableRows.length === 0) {
      throw new Error(`No eligible ${definition.resultMode === 'qualifier_paid' ? 'qualified paid entrants' : 'qualifiers'} are available to draw.`)
    }

    const winner = availableRows[Math.floor(Math.random() * availableRows.length)]
    const { error } = await adminSupabase
      .from('tournament_add_on_winners')
      .insert({
        tournament_add_on_id: addOn.id,
        tournament_player_id: winner.tournament_player_id,
        user_id: winner.user_id,
        source_qualifier_id: winner.source_qualifier_id,
        placement: 1,
        notes: 'Winner drawn from admin add-on workflow.',
        metadata_json: {
          source_mode: definition.resultMode,
        },
      })

    if (error) throw error

    await revalidateTournamentAdminPaths(tournamentId)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error), openAddOnParams)
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Winner drawn.', openAddOnParams)
}

export async function saveTournamentTeamAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'teams')

  try {
  const { user } = await requireAdminUser()
  const teamId = clean(formData.get('team_id'))
  const name = clean(formData.get('name'))
  const startingHole = normalizeHole(clean(formData.get('starting_hole')))
  const userIds = parseOrderedUserIds(formData, 'member_')

  if (!tournamentId || !name) throw new Error('Tournament and team name are required.')

  const tournament = await verifyOwnedTournament(tournamentId, user.id)
  const adminSupabase = createAdminClient()

  let persistedTeamId = teamId

  if (teamId) {
    const { error } = await adminSupabase
      .from('tournament_teams')
      .update({ name, starting_hole: startingHole })
      .eq('id', teamId)
      .eq('tournament_id', tournament.id)

    if (error) throw new Error(error.message)
  } else {
    const { data, error } = await adminSupabase
      .from('tournament_teams')
      .insert({
        tournament_id: tournament.id,
        name,
        starting_hole: startingHole,
      })
      .select('id')
      .single()

    if (error) throw new Error(error.message)
    persistedTeamId = data.id
  }

  if (!persistedTeamId) throw new Error('Failed to save team.')
  await replaceTournamentTeamMembers(adminSupabase, persistedTeamId, userIds)
  await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Team saved.')
}

export async function deleteTournamentTeamAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'teams')

  try {
  const { user } = await requireAdminUser()
  const teamId = clean(formData.get('team_id'))

  if (!tournamentId || !teamId) throw new Error('Tournament and team are required.')

  const tournament = await verifyOwnedTournament(tournamentId, user.id)
  const adminSupabase = createAdminClient()

  const { error: pairingsError } = await adminSupabase
    .from('tournament_pairings')
    .delete()
    .eq('tournament_id', tournament.id)
    .or(`team_a_id.eq.${teamId},team_b_id.eq.${teamId}`)

  if (pairingsError) throw new Error(pairingsError.message)

  const { error: membersError } = await adminSupabase
    .from('tournament_team_members')
    .delete()
    .eq('team_id', teamId)

  if (membersError) throw new Error(membersError.message)

  const { error: teamError } = await adminSupabase
    .from('tournament_teams')
    .delete()
    .eq('id', teamId)
    .eq('tournament_id', tournament.id)

  if (teamError) throw new Error(teamError.message)
  await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Team deleted.')
}

export async function saveTournamentPairingAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'pairings')

  try {
  const { user } = await requireAdminUser()
  const pairingId = clean(formData.get('pairing_id'))
  const teamAId = clean(formData.get('team_a_id'))
  const teamBId = clean(formData.get('team_b_id'))
  const startingHole = normalizeHole(clean(formData.get('starting_hole')))

  if (!tournamentId || !teamAId || !teamBId) throw new Error('Tournament and both teams are required.')
  if (teamAId === teamBId) throw new Error('Pairing teams must be different.')

  const tournament = await verifyOwnedTournament(tournamentId, user.id)
  const adminSupabase = createAdminClient()

  if (pairingId) {
    const { error } = await adminSupabase
      .from('tournament_pairings')
      .update({
        team_a_id: teamAId,
        team_b_id: teamBId,
        starting_hole: startingHole,
      })
      .eq('id', pairingId)
      .eq('tournament_id', tournament.id)

    if (error) throw new Error(error.message)
  } else {
    const { error } = await adminSupabase
      .from('tournament_pairings')
      .insert({
        tournament_id: tournament.id,
        team_a_id: teamAId,
        team_b_id: teamBId,
        starting_hole: startingHole,
      })

    if (error) throw new Error(error.message)
  }

  await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Pairing saved.')
}

export async function deleteTournamentPairingAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'pairings')

  try {
  const { user } = await requireAdminUser()
  const pairingId = clean(formData.get('pairing_id'))

  if (!tournamentId || !pairingId) throw new Error('Tournament and pairing are required.')

  const tournament = await verifyOwnedTournament(tournamentId, user.id)
  const adminSupabase = createAdminClient()
  const { error } = await adminSupabase
    .from('tournament_pairings')
    .delete()
    .eq('id', pairingId)
    .eq('tournament_id', tournament.id)

  if (error) throw new Error(error.message)
  await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Pairing deleted.')
}

export async function buildIndividualTeeTimesAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'tee-times')
  let createdGroupCount = 0
  let createdMemberCount = 0
  let assignedPlayerCount = 0

  try {
  const { user } = await requireAdminUser()
  const firstTeeTime = clean(formData.get('first_tee_time'))
  const gapMinutes = normalizeGapMinutes(clean(formData.get('gap_minutes')))
  const groupSize = normalizeGroupSize(clean(formData.get('group_size')))

  if (!tournamentId || !firstTeeTime) throw new Error('Tournament, first tee time, and group size are required.')

  const tournament = await verifyOwnedTournament(tournamentId, user.id)
  const adminSupabase = createAdminClient()

  const { data: roster, error: rosterError } = await adminSupabase
    .from('tournament_players')
    .select('user_id, is_active')
    .eq('tournament_id', tournament.id)
    .eq('is_active', true)

  if (rosterError) throw new Error(rosterError.message)

  const userIds = Array.from(
    new Set(
      (roster ?? [])
        .map((row) => row.user_id)
        .filter(Boolean),
    ),
  )
  assignedPlayerCount = userIds.length
  if (userIds.length === 0) throw new Error('Add players before building tee times.')

  const { data: profiles, error: profilesError } = await adminSupabase
    .from('profiles')
    .select('id, first_name, last_name')
    .in('id', userIds)

  if (profilesError) throw new Error(profilesError.message)

  const sortedUserIds = [...userIds].sort((a, b) => {
    const aProfile = profiles?.find((profile) => profile.id === a)
    const bProfile = profiles?.find((profile) => profile.id === b)
    return `${aProfile?.last_name ?? ''}|${aProfile?.first_name ?? ''}`.localeCompare(
      `${bProfile?.last_name ?? ''}|${bProfile?.first_name ?? ''}`,
    )
  })

  const { data: existingGroups, error: existingGroupsError } = await adminSupabase
    .from('play_groups')
    .select('id')
    .eq('tournament_id', tournament.id)

  if (existingGroupsError) throw new Error(existingGroupsError.message)

  const existingGroupIds = (existingGroups ?? []).map((group) => group.id)
  if (existingGroupIds.length > 0) {
    const { error: deleteMembersError } = await adminSupabase
      .from('play_group_members')
      .delete()
      .in('group_id', existingGroupIds)

    if (deleteMembersError) throw new Error(deleteMembersError.message)

    const { error: deleteGroupsError } = await adminSupabase
      .from('play_groups')
      .delete()
      .eq('tournament_id', tournament.id)

    if (deleteGroupsError) throw new Error(deleteGroupsError.message)
  }

  const [hours, minutes] = firstTeeTime.split(':').map((part) => Number(part))
  let currentMinutes = hours * 60 + minutes
  for (let i = 0; i < sortedUserIds.length; i += groupSize) {
    const groupIndex = Math.floor(i / groupSize)
    const groupUserIds = sortedUserIds.slice(i, i + groupSize)
    const teeHours = Math.floor(currentMinutes / 60)
    const teeMinutes = currentMinutes % 60
    const teeTime = `${String(teeHours).padStart(2, '0')}:${String(teeMinutes).padStart(2, '0')}:00`

    const { data: group, error: groupError } = await adminSupabase
      .from('play_groups')
      .insert({
        owner_user_id: user.id,
        tournament_id: tournament.id,
        name: `Group ${groupIndex + 1}`,
        group_type: 'tournament',
        default_size: groupSize,
        is_active: true,
        tee_time: teeTime,
        starting_hole: 1,
        display_order: groupIndex + 1,
      })
      .select('id')
      .single()

    if (groupError) throw new Error(groupError.message)
    await verifyTournamentPlayGroup(adminSupabase, tournament.id, group.id)
    createdMemberCount += await replacePlayGroupMembers(adminSupabase, group.id, groupUserIds)
    createdGroupCount += 1
    currentMinutes += gapMinutes
  }

  await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(
    tournamentId,
    view,
    'notice',
    `Tee times built. Created ${createdGroupCount} play_groups, ${createdMemberCount} play_group_members, assigned ${assignedPlayerCount} signed-up players.`,
  )
}

export async function assignSelectedPlayersAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'tee-sheet')

  try {
    const { user } = await requireAdminUser()
    const name = clean(formData.get('name'))
    const startingHole = normalizeHole(clean(formData.get('starting_hole')))
    const teeTime = normalizeTeeTime(clean(formData.get('tee_time')))
    const selectedUserIds = Array.from(
      new Set(
        formData
          .getAll('selected_user_ids')
          .map((value) => String(value).trim())
          .filter(Boolean),
      ),
    )

    if (!tournamentId) throw new Error('Tournament is required.')
    if (selectedUserIds.length === 0) throw new Error('Select at least one signed-up player.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()

    const { data: rosterRows, error: rosterError } = await adminSupabase
      .from('tournament_players')
      .select('user_id')
      .eq('tournament_id', tournament.id)
      .eq('is_active', true)
      .in('user_id', selectedUserIds)

    if (rosterError) throw new Error(rosterError.message)

    const allowedUserIds = new Set((rosterRows ?? []).map((row) => row.user_id))
    if (allowedUserIds.size !== selectedUserIds.length) {
      throw new Error('Only active signed-up players can be assigned.')
    }

    if (tournament.format_type === 'individual_stroke_play') {
      if (!teeTime) throw new Error('Tee time is required for individual tee sheet assignments.')
      if (selectedUserIds.length !== 3 && selectedUserIds.length !== 4) {
        throw new Error('Individual tee groups must have 3 or 4 players.')
      }

      const { data: existingGroups, error: existingGroupsError } = await adminSupabase
        .from('play_groups')
        .select('display_order')
        .eq('tournament_id', tournament.id)

      if (existingGroupsError) throw new Error(existingGroupsError.message)

      const nextDisplayOrder = Math.max(0, ...(existingGroups ?? []).map((group) => group.display_order ?? 0)) + 1
      const groupName = name || `Group ${nextDisplayOrder}`

      const { data: group, error: groupError } = await adminSupabase
        .from('play_groups')
        .insert({
          owner_user_id: user.id,
          tournament_id: tournament.id,
          name: groupName,
          group_type: 'tournament',
          default_size: selectedUserIds.length,
          is_active: true,
          tee_time: teeTime,
          starting_hole: startingHole,
          display_order: nextDisplayOrder,
        })
        .select('id')
        .single()

    if (groupError) throw new Error(groupError.message)
    await removeUsersFromOtherTournamentPlayGroups(adminSupabase, tournament.id, group.id, selectedUserIds)
    await replacePlayGroupMembers(adminSupabase, group.id, selectedUserIds)
    await revalidateTournamentAdminPaths(tournament.id)
    redirectToTournamentResult(tournament.id, view, 'notice', 'Selected players assigned to a tee group.')
    }

    const { data: existingTeams, error: existingTeamsError } = await adminSupabase
      .from('tournament_teams')
      .select('id')
      .eq('tournament_id', tournament.id)

    if (existingTeamsError) throw new Error(existingTeamsError.message)

    const teamName = name || `Team ${(existingTeams ?? []).length + 1}`
    const { data: team, error: teamError } = await adminSupabase
      .from('tournament_teams')
      .insert({
        tournament_id: tournament.id,
        name: teamName,
        starting_hole: startingHole,
      })
      .select('id')
      .single()

    if (teamError) throw new Error(teamError.message)
    await replaceTournamentTeamMembers(adminSupabase, team.id, selectedUserIds)
    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Selected players assigned to a team.')
}

export async function bulkBuildSelectedTeeSheetAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'players')

  try {
    const { user } = await requireAdminUser()
    const firstTeeTime = clean(formData.get('first_tee_time'))
    const gapMinutes = normalizeGapMinutes(clean(formData.get('gap_minutes')))
    const groupSize = normalizeGroupSize(clean(formData.get('group_size')))
    const buildScope = clean(formData.get('build_scope')) || 'selected'
    const selectedUserIds = parseSelectedUserIds(formData)

    if (!tournamentId || !firstTeeTime) throw new Error('Tournament, first tee time, and group size are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    if (tournament.format_type !== 'individual_stroke_play') {
      throw new Error('Bulk tee-sheet build is only available for individual stroke play.')
    }

    const adminSupabase = createAdminClient()
    const activeUserIds = await loadActiveTournamentUserIds(adminSupabase, tournament.id)
    const activeSet = new Set(activeUserIds)

    let userIds = selectedUserIds
    if (buildScope === 'unassigned') {
      const assignedUserIds = new Set(await loadAssignedPlayGroupUserIds(adminSupabase, tournament.id))
      userIds = activeUserIds.filter((userId) => !assignedUserIds.has(userId))
    }

    if (userIds.length === 0) throw new Error(buildScope === 'unassigned' ? 'No unassigned players are available.' : 'Select at least one player.')
    if (userIds.some((userId) => !activeSet.has(userId))) {
      throw new Error('Only active signed-up players can be built into tee groups.')
    }

    const { data: profiles, error: profilesError } = await adminSupabase
      .from('profiles')
      .select('id, first_name, last_name')
      .in('id', userIds)

    if (profilesError) throw new Error(profilesError.message)

    const sortedUserIds = [...userIds].sort((a, b) => {
      const aProfile = profiles?.find((profile) => profile.id === a)
      const bProfile = profiles?.find((profile) => profile.id === b)
      return `${aProfile?.last_name ?? ''}|${aProfile?.first_name ?? ''}`.localeCompare(
        `${bProfile?.last_name ?? ''}|${bProfile?.first_name ?? ''}`,
      )
    })

    const { data: existingGroups, error: existingGroupsError } = await adminSupabase
      .from('play_groups')
      .select('display_order, tee_time')
      .eq('tournament_id', tournament.id)

    if (existingGroupsError) throw new Error(existingGroupsError.message)

    const [hours, minutes] = firstTeeTime.split(':').map((part) => Number(part))
    let currentMinutes = hours * 60 + minutes
    const nextDisplayOrderStart = Math.max(0, ...(existingGroups ?? []).map((group) => group.display_order ?? 0)) + 1

    for (let i = 0; i < sortedUserIds.length; i += groupSize) {
      const groupIndex = Math.floor(i / groupSize)
      const groupUserIds = sortedUserIds.slice(i, i + groupSize)
      const teeHours = Math.floor(currentMinutes / 60)
      const teeMinutes = currentMinutes % 60
      const teeTime = `${String(teeHours).padStart(2, '0')}:${String(teeMinutes).padStart(2, '0')}:00`

      const { data: group, error: groupError } = await adminSupabase
        .from('play_groups')
        .insert({
          owner_user_id: user.id,
          tournament_id: tournament.id,
          name: `Group ${nextDisplayOrderStart + groupIndex}`,
          group_type: 'tournament',
          default_size: groupSize,
          is_active: true,
          tee_time: teeTime,
          starting_hole: 1,
          display_order: nextDisplayOrderStart + groupIndex,
        })
        .select('id')
        .single()

      if (groupError) throw new Error(groupError.message)
      await removeUsersFromOtherTournamentPlayGroups(adminSupabase, tournament.id, group.id, groupUserIds)
      await replacePlayGroupMembers(adminSupabase, group.id, groupUserIds)
      currentMinutes += gapMinutes
    }

    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Bulk tee sheet build complete.')
}

export async function bulkCreateTeamsFromSelectedAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'players')

  try {
    const { user } = await requireAdminUser()
    const selectedUserIds = parseSelectedUserIds(formData)
    const teamSize = normalizeGroupSize(clean(formData.get('group_size')))

    if (!tournamentId || selectedUserIds.length === 0) throw new Error('Tournament and selected players are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    if (tournament.format_type === 'individual_stroke_play') {
      throw new Error('Bulk team creation is only available for scramble formats.')
    }

    const adminSupabase = createAdminClient()
    const activeUserIds = await loadActiveTournamentUserIds(adminSupabase, tournament.id)
    const activeSet = new Set(activeUserIds)

    if (selectedUserIds.some((userId) => !activeSet.has(userId))) {
      throw new Error('Only active signed-up players can be assigned to teams.')
    }

    const { data: existingTeams, error: existingTeamsError } = await adminSupabase
      .from('tournament_teams')
      .select('id')
      .eq('tournament_id', tournament.id)

    if (existingTeamsError) throw new Error(existingTeamsError.message)

    const chunks: string[][] = []
    for (let i = 0; i < selectedUserIds.length; i += teamSize) {
      const chunk = selectedUserIds.slice(i, i + teamSize)
      if (chunk.length > 0) chunks.push(chunk)
    }

    const teamBaseIndex = (existingTeams ?? []).length + 1
    for (const [index, chunk] of chunks.entries()) {
      const { data: team, error: teamError } = await adminSupabase
        .from('tournament_teams')
        .insert({
          tournament_id: tournament.id,
          name: `Team ${String(teamBaseIndex + index).padStart(2, '0')}`,
          starting_hole: null,
        })
        .select('id')
        .single()

      if (teamError) throw new Error(teamError.message)
      await replaceTournamentTeamMembers(adminSupabase, team.id, chunk)
    }

    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Teams created from selected players.')
}

export async function saveIndividualPlayGroupAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'tee-times')

  try {
  const { user } = await requireAdminUser()
  const groupId = clean(formData.get('group_id'))
  const name = clean(formData.get('name'))
  const teeTime = normalizeTeeTime(clean(formData.get('tee_time')))
  const startingHole = normalizeHole(clean(formData.get('starting_hole')))
  const userIds = parseOrderedUserIds(formData, 'member_')

  if (!tournamentId || !name) throw new Error('Tournament and group name are required.')

  const tournament = await verifyOwnedTournament(tournamentId, user.id)
  const adminSupabase = createAdminClient()

  let persistedGroupId = groupId

  if (groupId) {
    const { data: updatedGroup, error } = await adminSupabase
      .from('play_groups')
      .update({
        name,
        tee_time: teeTime,
        starting_hole: startingHole,
        default_size: Math.max(userIds.length, 3),
      })
      .eq('id', groupId)
      .eq('tournament_id', tournament.id)
      .select('id')
      .maybeSingle()

    if (error) throw new Error(error.message)
    if (!updatedGroup?.id) throw new Error('The selected tee-time group does not belong to this tournament.')
    persistedGroupId = updatedGroup.id
  } else {
    const { data, error } = await adminSupabase
      .from('play_groups')
      .insert({
        owner_user_id: user.id,
        tournament_id: tournament.id,
        name,
        group_type: 'tournament',
        default_size: Math.max(userIds.length, 3),
        is_active: true,
        tee_time: teeTime,
        starting_hole: startingHole,
      })
      .select('id')
      .single()

    if (error) throw new Error(error.message)
    persistedGroupId = data.id
  }

  if (!persistedGroupId) throw new Error('Failed to save tee group.')
  await verifyTournamentPlayGroup(adminSupabase, tournament.id, persistedGroupId)
  await removeUsersFromOtherTournamentPlayGroups(adminSupabase, tournament.id, persistedGroupId, userIds)
  await replacePlayGroupMembers(adminSupabase, persistedGroupId, userIds)
  await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Tee group saved.')
}

export async function deleteIndividualPlayGroupAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'tee-times')

  try {
  const { user } = await requireAdminUser()
  const groupId = clean(formData.get('group_id'))

  if (!tournamentId || !groupId) throw new Error('Tournament and group are required.')

  const tournament = await verifyOwnedTournament(tournamentId, user.id)
  const adminSupabase = createAdminClient()

  const { error: membersError } = await adminSupabase
    .from('play_group_members')
    .delete()
    .eq('group_id', groupId)

  if (membersError) throw new Error(membersError.message)

  const { error } = await adminSupabase
    .from('play_groups')
    .delete()
    .eq('id', groupId)
    .eq('tournament_id', tournament.id)

  if (error) throw new Error(error.message)
  await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Tee group deleted.')
}

export async function applyDefaultCrossCardAssignmentsAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'cross-cards')

  try {
  const { user } = await requireAdminUser()
  const groupId = clean(formData.get('group_id'))

  if (!tournamentId || !groupId) throw new Error('Tournament and group are required.')

  const tournament = await verifyOwnedTournament(tournamentId, user.id)
  const adminSupabase = createAdminClient()
  const { data: members, error } = await adminSupabase
    .from('play_group_members')
    .select('id, user_id, seat_order')
    .eq('group_id', groupId)
    .eq('is_active', true)
    .order('seat_order', { ascending: true })

  if (error) throw new Error(error.message)

  const userIds = (members ?? []).map((member) => member.user_id).filter(Boolean)
  const crossCardMap = buildDefaultCrossCardMap(userIds)

  for (const member of members ?? []) {
    const { error: updateError } = await adminSupabase
      .from('play_group_members')
      .update({ cross_card_target_user_id: crossCardMap.get(member.user_id) ?? null })
      .eq('id', member.id)

    if (updateError) throw new Error(updateError.message)
  }

  await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Default cross-card assignments applied.')
}

export async function saveCrossCardAssignmentsAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'cross-cards')

  try {
  const { user } = await requireAdminUser()
  const groupId = clean(formData.get('group_id'))

  if (!tournamentId || !groupId) throw new Error('Tournament and group are required.')

  const tournament = await verifyOwnedTournament(tournamentId, user.id)
  const adminSupabase = createAdminClient()
  const { data: members, error } = await adminSupabase
    .from('play_group_members')
    .select('id, user_id')
    .eq('group_id', groupId)
    .eq('is_active', true)

  if (error) throw new Error(error.message)

  for (const member of members ?? []) {
    const targetUserId = clean(formData.get(`target_${member.id}`))
    if (targetUserId && targetUserId === member.user_id) {
      throw new Error('A player cannot cross-card their own score.')
    }

    const { error: updateError } = await adminSupabase
      .from('play_group_members')
      .update({ cross_card_target_user_id: targetUserId || null })
      .eq('id', member.id)

    if (updateError) throw new Error(updateError.message)
  }

  await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Cross-card assignments saved.')
}

export async function createTournamentCompetitionAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'competitions')
  let createdCompetitionId = ''
  let createdCompetitionKey = ''
  let createdScoringFormat = ''

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId) throw new Error('Tournament id is required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    const payload = buildCompetitionPayload(formData)

    const { data, error } = await adminSupabase
      .from('tournament_competitions')
      .insert({
        tournament_id: tournament.id,
        ...payload,
      })
      .select('id, competition_key, scoring_format')
      .single()

    if (error) throw new Error(error.message)
    createdCompetitionId = data?.id ?? ''
    createdCompetitionKey = data?.competition_key ?? ''
    createdScoringFormat = data?.scoring_format ?? ''
    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  const shouldOpenDedicatedEditor =
    (createdScoringFormat === 'user_scored' && isManagedUserScoredCompetitionKey(createdCompetitionKey))
    || (createdScoringFormat === 'match_play' && isManagedMatchPlayCompetitionKey(createdCompetitionKey))

  redirectToTournamentResult(
    tournamentId,
    view,
    'notice',
    'Competition created.',
    shouldOpenDedicatedEditor ? getOpenCompetitionRedirectParams(createdCompetitionId) : undefined,
  )
}

export async function updateTournamentCompetitionAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const competitionId = clean(formData.get('competition_id'))
  const view = getReturnView(formData, 'competitions')

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId || !competitionId) throw new Error('Tournament and competition are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    const competition = await verifyOwnedTournamentCompetition(adminSupabase, tournament.id, competitionId)
    const payload = buildCompetitionPayload(formData, clean(formData.get('competition_key')) || competition.competition_key)

    const { error } = await adminSupabase
      .from('tournament_competitions')
      .update(payload)
      .eq('id', competitionId)
      .eq('tournament_id', tournament.id)

    if (error) throw new Error(error.message)
    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Competition updated.')
}

export async function deactivateTournamentCompetitionAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const competitionId = clean(formData.get('competition_id'))
  const view = getReturnView(formData, 'competitions')

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId || !competitionId) throw new Error('Tournament and competition are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    await verifyOwnedTournamentCompetition(adminSupabase, tournament.id, competitionId)

    const { error } = await adminSupabase
      .from('tournament_competitions')
      .update({
        is_active: false,
        updated_at: new Date().toISOString(),
      })
      .eq('id', competitionId)
      .eq('tournament_id', tournament.id)

    if (error) throw new Error(error.message)
    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Competition deactivated.')
}
export async function removeTournamentCompetitionAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const competitionId = clean(formData.get('competition_id'))
  const view = getReturnView(formData, 'competitions')

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId || !competitionId) throw new Error('Tournament and competition are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    await verifyOwnedTournamentCompetition(adminSupabase, tournament.id, competitionId)

    const { error } = await adminSupabase
      .from('tournament_competitions')
      .delete()
      .eq('id', competitionId)
      .eq('tournament_id', tournament.id)

    if (error) throw new Error(error.message)
    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Competition removed.')
}

const MANAGED_USER_SCORED_COMPETITION_KEYS = [
  'longest_drive',
  'closest_to_pin_prize',
  'closest_to_pin_pot',
  'ball_in_sand',
  'ball_in_water',
  'hit_the_dozer',
] as const

type ManagedUserScoredCompetitionKey = (typeof MANAGED_USER_SCORED_COMPETITION_KEYS)[number]

const MANAGED_MATCH_PLAY_COMPETITION_KEYS = [
  'match_play',
  'singles_match_play',
  'match_play_bracket',
] as const

type ManagedMatchPlayCompetitionKey = (typeof MANAGED_MATCH_PLAY_COMPETITION_KEYS)[number]

function isManagedUserScoredCompetitionKey(value: string): value is ManagedUserScoredCompetitionKey {
  return MANAGED_USER_SCORED_COMPETITION_KEYS.includes(value as ManagedUserScoredCompetitionKey)
}

function isManagedMatchPlayCompetitionKey(value: string): value is ManagedMatchPlayCompetitionKey {
  return MANAGED_MATCH_PLAY_COMPETITION_KEYS.includes(value as ManagedMatchPlayCompetitionKey)
}

function getMatchPlayCreateFriendlyErrorMessage(error: unknown) {
  const generic = getErrorMessage(error)
  const message = error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : generic
  const normalized = message.toLowerCase()

  if (normalized.includes('row-level security')) {
    return 'Could not create match because you do not have permission.'
  }
  if (
    normalized.includes('column')
    || normalized.includes('relation')
    || normalized.includes('does not exist')
    || normalized.includes('schema cache')
  ) {
    return 'Could not create match because the match table is missing a required column or schema update.'
  }
  if (
    normalized.includes('constraint')
    || normalized.includes('check')
    || normalized.includes('foreign key')
    || normalized.includes('violates')
  ) {
    return 'Could not create match because the database rejected one of the match fields.'
  }

  return generic
}

function extractMissingColumnFromSupabaseError(error: unknown) {
  const message = getRawErrorMessage(error, '').toLowerCase()
  const match = message.match(/column\s+([a-z0-9_\."]+)\s+does not exist|could not find the '([a-z0-9_]+)' column/)
  const column = match?.[1] ?? match?.[2]
  if (!column) return null
  return column.replace(/^[a-z0-9_]+\./, '').replaceAll('"', '')
}

function isTournamentMatchesSchemaColumnError(error: unknown) {
  const missingColumn = extractMissingColumnFromSupabaseError(error)
  return Boolean(missingColumn)
}

async function insertTournamentMatchRowsWithSchemaFallback(
  adminSupabase: ReturnType<typeof createAdminClient>,
  inputRows: Array<Record<string, any>>,
  options?: {
    selectClause?: string
    single?: boolean
    debugContext?: Record<string, any>
  },
) {
  let rows = inputRows.map((row) => ({ ...row }))
  let lastError: unknown = null
  const strippedColumns = new Set<string>()

  while (true) {
    let query: any = adminSupabase
      .from('tournament_matches')
      .insert(rows)

    if (options?.selectClause) {
      query = query.select(options.selectClause)
      if (options.single) {
        query = query.single()
      }
    }

    const result = await query
    const error = (result as any).error ?? null
    if (!error) {
      return {
        data: (result as any).data ?? null,
        strippedColumns: Array.from(strippedColumns),
      }
    }

    lastError = error
    const missingColumn = extractMissingColumnFromSupabaseError(error)
    if (!missingColumn) {
      throw error
    }

    const columnExistsInPayload = rows.some((row) => Object.prototype.hasOwnProperty.call(row, missingColumn))
    if (!columnExistsInPayload) {
      throw error
    }

    strippedColumns.add(missingColumn)
    rows = rows.map((row) => {
      const next = { ...row }
      delete next[missingColumn]
      return next
    })

    console.info('[match-schema-fallback-debug]', {
      tournamentId: options?.debugContext?.tournamentId ?? null,
      competitionIdColumnExists: missingColumn === 'competition_id' ? false : null,
      createPayloadUsesCompetitionId: rows.some((row) => Object.prototype.hasOwnProperty.call(row, 'competition_id')),
      rawMatchCount: inputRows.length,
      renderedMatchCount: inputRows.length,
      error: getRawErrorMessage(error, 'Insert failed.'),
      strippedMissingColumn: missingColumn,
    })
  }
}

async function insertRowsWithSchemaFallback(
  adminSupabase: ReturnType<typeof createAdminClient>,
  table: string,
  inputRows: Array<Record<string, any>>,
  options?: {
    selectClause?: string
    single?: boolean
  },
) {
  let rows = inputRows.map((row) => ({ ...row }))
  const strippedColumns = new Set<string>()

  while (true) {
    let query: any = adminSupabase.from(table).insert(rows)

    if (options?.selectClause) {
      query = query.select(options.selectClause)
      if (options.single) query = query.single()
    }

    const result = await query
    const error = (result as any).error ?? null
    if (!error) {
      return {
        data: (result as any).data ?? null,
        strippedColumns: Array.from(strippedColumns),
      }
    }

    const missingColumn = extractMissingColumnFromSupabaseError(error)
    if (!missingColumn || !rows.some((row) => Object.prototype.hasOwnProperty.call(row, missingColumn))) {
      throw error
    }

    strippedColumns.add(missingColumn)
    rows = rows.map((row) => {
      const next = { ...row }
      delete next[missingColumn]
      return next
    })
  }
}

async function updateRowWithSchemaFallback(
  adminSupabase: ReturnType<typeof createAdminClient>,
  table: string,
  inputPayload: Record<string, any>,
  applyFilters: (query: any) => any,
) {
  let payload = { ...inputPayload }

  while (true) {
    const result = await applyFilters(adminSupabase.from(table).update(payload))
    const error = (result as any).error ?? null
    if (!error) return

    const missingColumn = extractMissingColumnFromSupabaseError(error)
    if (!missingColumn || !Object.prototype.hasOwnProperty.call(payload, missingColumn)) {
      throw error
    }

    delete payload[missingColumn]
  }
}

function normalizeStoredCompetitionPeople(value: unknown) {
  if (!Array.isArray(value)) return [] as Array<{ player_id: string; name: string; recorded_at: string | null }>
  return value
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const playerId = typeof (item as any).player_id === 'string' ? (item as any).player_id.trim() : ''
      const name = typeof (item as any).name === 'string' ? (item as any).name.trim() : ''
      const recordedAt = typeof (item as any).recorded_at === 'string' ? (item as any).recorded_at.trim() : null
      if (!playerId || !name) return null
      return { player_id: playerId, name, recorded_at: recordedAt }
    })
    .filter((item): item is { player_id: string; name: string; recorded_at: string | null } => Boolean(item))
}

async function loadOwnedUserScoredCompetition(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  competitionId: string,
) {
  const { data, error } = await adminSupabase
    .from('tournament_competitions')
    .select('id, tournament_id, competition_key, scoring_format, config_json, name, is_active')
    .eq('id', competitionId)
    .eq('tournament_id', tournamentId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) throw new Error('Competition not found for this tournament.')
  if (data.scoring_format !== 'user_scored') throw new Error('This competition is not a user-scored prize contest.')
  if (!isManagedUserScoredCompetitionKey(data.competition_key)) throw new Error('This competition does not use the prize contest workflow.')

  return data as typeof data & { competition_key: ManagedUserScoredCompetitionKey }
}

async function loadOwnedMatchPlayCompetition(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  competitionId: string,
) {
  const { data, error } = await adminSupabase
    .from('tournament_competitions')
    .select('id, tournament_id, competition_key, scoring_format, config_json, name, is_active')
    .eq('id', competitionId)
    .eq('tournament_id', tournamentId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) throw new Error('Competition not found for this tournament.')
  if (data.scoring_format !== 'match_play') throw new Error('This competition is not a match play competition.')
  if (!isManagedMatchPlayCompetitionKey(data.competition_key)) throw new Error('This competition does not use the match play workflow.')

  return data as typeof data & { competition_key: ManagedMatchPlayCompetitionKey }
}

async function loadOwnedTournamentMatch(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  matchId: string,
) {
  const { data, error } = await adminSupabase
    .from('tournament_matches')
    .select('id, tournament_id, bracket_round, bracket_position, match_type, status, player_a_participant_id, player_b_participant_id, player_a_playing_handicap, player_b_playing_handicap, winner_participant_id')
    .eq('id', matchId)
    .eq('tournament_id', tournamentId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) throw new Error('Match not found for this tournament.')
  return data
}

async function findExistingOwnedSinglesMatch(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  playerAId: string,
  playerBId: string,
) {
  const { data, error } = await adminSupabase
    .from('tournament_matches')
    .select('id, tournament_id, match_type, status, player_a_participant_id, player_b_participant_id')
    .eq('tournament_id', tournamentId)
    .eq('match_type', 'singles')
    .in('status', ['scheduled', 'active', 'complete', 'tied', 'conceded'])
    .or(`and(player_a_participant_id.eq.${playerAId},player_b_participant_id.eq.${playerBId}),and(player_a_participant_id.eq.${playerBId},player_b_participant_id.eq.${playerAId})`)
    .maybeSingle()

  if (error) throw error
  return data
}

async function loadActiveTournamentPlayerForCompetition(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  tournamentPlayerId: string,
): Promise<{
  id: string
  user_id: string | null
  is_active: boolean | null
  handicap: number | null
  display_name?: string | null
  guest_name?: string | null
  email?: string | null
  profiles: {
    first_name?: string | null
    last_name?: string | null
    display_name?: string | null
    email?: string | null
    handicap?: number | null
  } | null
}> {
  const extendedRes = await adminSupabase
    .from('tournament_players')
    .select('id, user_id, is_active, handicap, display_name, guest_name, email')
    .eq('id', tournamentPlayerId)
    .eq('tournament_id', tournamentId)
    .eq('is_active', true)
    .maybeSingle()

  const fallbackRes = !extendedRes.error
    ? null
    : await adminSupabase
        .from('tournament_players')
        .select('id, user_id, is_active')
        .eq('id', tournamentPlayerId)
        .eq('tournament_id', tournamentId)
        .eq('is_active', true)
        .maybeSingle()

  const data = (!extendedRes.error ? extendedRes.data : fallbackRes?.data) as any
  const error = extendedRes.error ?? fallbackRes?.error ?? null

  if (error) throw error
  if (!data) throw new Error('Selected player must be an active tournament player.')

  let profile: {
    first_name?: string | null
    last_name?: string | null
    display_name?: string | null
    email?: string | null
    handicap?: number | null
  } | null = null

  if (data.user_id) {
    const profileRes = await adminSupabase
      .from('profiles')
      .select('id, first_name, last_name, email, handicap')
      .eq('id', data.user_id)
      .maybeSingle()

    if (profileRes.error) throw profileRes.error
    if (profileRes.data) {
      profile = {
        first_name: (profileRes.data as any).first_name ?? null,
        last_name: (profileRes.data as any).last_name ?? null,
        display_name: null,
        email: (profileRes.data as any).email ?? null,
        handicap: (profileRes.data as any).handicap ?? null,
      }
    }
  }

  return {
    ...data,
    handicap: typeof data.handicap === 'number' ? data.handicap : profile?.handicap ?? null,
    display_name: typeof data.display_name === 'string' ? data.display_name : null,
    guest_name: typeof data.guest_name === 'string' ? data.guest_name : null,
    email: typeof data.email === 'string' ? data.email : null,
    profiles: profile,
  } as {
    id: string
    user_id: string | null
    is_active: boolean | null
    handicap: number | null
    display_name?: string | null
    guest_name?: string | null
    email?: string | null
    profiles: {
      first_name?: string | null
      last_name?: string | null
      display_name?: string | null
      email?: string | null
      handicap?: number | null
    } | null
  }
}

async function maybeValidateClosestToPinPotEntry(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  tournamentPlayerId: string,
) {
  const addOnRes = await adminSupabase
    .from('tournament_add_ons')
    .select('id')
    .eq('tournament_id', tournamentId)
    .eq('add_on_type', 'closest_to_pin_pot')
    .maybeSingle()

  if (addOnRes.error) throw addOnRes.error
  if (!addOnRes.data?.id) return

  const entryRes = await adminSupabase
    .from('tournament_add_on_entries')
    .select('id')
    .eq('tournament_add_on_id', addOnRes.data.id)
    .eq('tournament_player_id', tournamentPlayerId)
    .eq('is_active', true)
    .maybeSingle()

  if (entryRes.error) throw entryRes.error
  if (!entryRes.data) {
    throw new Error('Closest to the Pin - Pot winners must come from active paid entrants.')
  }
}

async function loadOwnedRyderCupEvent(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  eventId: string,
) {
  const { data, error } = await adminSupabase
    .from('tournament_ryder_cup_events')
    .select('*')
    .eq('id', eventId)
    .eq('tournament_id', tournamentId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) throw new Error('Ryder Cup event not found for this tournament.')
  return data as any
}

async function loadOwnedRyderCupTeam(
  adminSupabase: ReturnType<typeof createAdminClient>,
  eventId: string,
  teamId: string,
) {
  const { data, error } = await adminSupabase
    .from('tournament_ryder_cup_teams')
    .select('*')
    .eq('id', teamId)
    .eq('ryder_cup_event_id', eventId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) throw new Error('Ryder Cup team not found.')
  return data as any
}

async function loadOwnedRyderCupSession(
  adminSupabase: ReturnType<typeof createAdminClient>,
  eventId: string,
  sessionId: string,
) {
  const { data, error } = await adminSupabase
    .from('tournament_ryder_cup_sessions')
    .select('*')
    .eq('id', sessionId)
    .eq('ryder_cup_event_id', eventId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) throw new Error('Ryder Cup session not found.')
  return data as any
}

async function loadRyderCupTeamMembership(
  adminSupabase: ReturnType<typeof createAdminClient>,
  teamId: string,
  tournamentPlayerId: string,
  label: string,
) {
  const { data, error } = await adminSupabase
    .from('tournament_ryder_cup_team_members')
    .select('id, ryder_cup_team_id, tournament_player_id')
    .eq('ryder_cup_team_id', teamId)
    .eq('tournament_player_id', tournamentPlayerId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) throw new Error(`${label} player must be assigned to ${label}.`)
  return data as any
}

async function getRyderCupTeamsForEvent(
  adminSupabase: ReturnType<typeof createAdminClient>,
  eventId: string,
) {
  const { data, error } = await adminSupabase
    .from('tournament_ryder_cup_teams')
    .select('*')
    .eq('ryder_cup_event_id', eventId)
    .order('display_order', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true })

  if (error) throw new Error(error.message)
  return (data ?? []) as any[]
}

function getRyderCupReturnParams() {
  return undefined
}

export async function createRyderCupEventAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const view = getReturnView(formData, 'ryder-cup')
  const eventName = clean(formData.get('name')) || 'Ryder Cup'

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId) throw new Error('Tournament is required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()

    const existing = await adminSupabase
      .from('tournament_ryder_cup_events')
      .select('id')
      .eq('tournament_id', tournament.id)
      .maybeSingle()

    if (existing.error) throw new Error(existing.error.message)
    if (existing.data?.id) throw new Error('This tournament already has a Ryder Cup event.')

    const eventInsert = await insertRowsWithSchemaFallback(
      adminSupabase,
      'tournament_ryder_cup_events',
      [{
        tournament_id: tournament.id,
        name: eventName,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }],
      { selectClause: '*', single: true },
    )

    const eventId = (eventInsert.data as any)?.id
    if (!eventId) throw new Error('Ryder Cup event could not be confirmed after saving.')

    await insertRowsWithSchemaFallback(
      adminSupabase,
      'tournament_ryder_cup_teams',
      [
        {
          ryder_cup_event_id: eventId,
          name: 'Team A',
          display_order: 1,
          created_at: new Date().toISOString(),
        },
        {
          ryder_cup_event_id: eventId,
          name: 'Team B',
          display_order: 2,
          created_at: new Date().toISOString(),
        },
      ],
    )

    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error), getRyderCupReturnParams())
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Ryder Cup event created.')
}

export async function saveRyderCupTeamsAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const eventId = clean(formData.get('event_id'))
  const view = getReturnView(formData, 'ryder-cup')

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId || !eventId) throw new Error('Tournament and Ryder Cup event are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    await loadOwnedRyderCupEvent(adminSupabase, tournament.id, eventId)

    const teams = await getRyderCupTeamsForEvent(adminSupabase, eventId)
    for (const team of teams.slice(0, 2)) {
      const name = clean(formData.get(`team_name_${team.id}`))
      if (!name) continue
      await updateRowWithSchemaFallback(
        adminSupabase,
        'tournament_ryder_cup_teams',
        {
          name,
        },
        (query) => query.eq('id', team.id).eq('ryder_cup_event_id', eventId),
      )
    }

    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Ryder Cup teams saved.')
}

export async function repairRyderCupDefaultTeamsAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const eventId = clean(formData.get('event_id'))
  const view = getReturnView(formData, 'ryder-cup')

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId || !eventId) throw new Error('Tournament and Ryder Cup event are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    await loadOwnedRyderCupEvent(adminSupabase, tournament.id, eventId)

    const teams = await getRyderCupTeamsForEvent(adminSupabase, eventId)
    const normalizedNames = new Set(teams.map((team) => String(team.name ?? team.team_name ?? '').trim().toLowerCase()))
    const now = new Date().toISOString()
    const rows: Array<Record<string, any>> = []

    if (!normalizedNames.has('team a')) {
      rows.push({
        ryder_cup_event_id: eventId,
        name: 'Team A',
        display_order: 1,
        created_at: now,
      })
    }

    if (!normalizedNames.has('team b')) {
      rows.push({
        ryder_cup_event_id: eventId,
        name: 'Team B',
        display_order: 2,
        created_at: now,
      })
    }

    if (rows.length > 0) {
      await insertRowsWithSchemaFallback(adminSupabase, 'tournament_ryder_cup_teams', rows)
    }

    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Default Ryder Cup teams repaired.')
}

export async function assignRyderCupTeamMemberAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const eventId = clean(formData.get('event_id'))
  const teamId = clean(formData.get('team_id'))
  const tournamentPlayerId = clean(formData.get('tournament_player_id'))
  const view = getReturnView(formData, 'ryder-cup')

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId || !eventId || !teamId || !tournamentPlayerId) throw new Error('Tournament, Ryder Cup event, team, and player are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    await loadOwnedRyderCupEvent(adminSupabase, tournament.id, eventId)
    const teams = await getRyderCupTeamsForEvent(adminSupabase, eventId)
    const teamIds = teams.map((team) => String(team.id)).filter(Boolean)
    if (!teamIds.includes(teamId)) throw new Error('Ryder Cup team not found.')
    await loadActiveTournamentPlayerForCompetition(adminSupabase, tournament.id, tournamentPlayerId)

    if (teamIds.length > 0) {
      const removeExisting = await adminSupabase
        .from('tournament_ryder_cup_team_members')
        .delete()
        .in('ryder_cup_team_id', teamIds)
        .eq('tournament_player_id', tournamentPlayerId)

      if (removeExisting.error) throw new Error(removeExisting.error.message)
    }

    const { count, error: countError } = await adminSupabase
      .from('tournament_ryder_cup_team_members')
      .select('id', { count: 'exact', head: true })
      .eq('ryder_cup_team_id', teamId)

    if (countError) throw new Error(countError.message)

    await insertRowsWithSchemaFallback(
      adminSupabase,
      'tournament_ryder_cup_team_members',
      [{
        ryder_cup_team_id: teamId,
        tournament_player_id: tournamentPlayerId,
        created_at: new Date().toISOString(),
      }],
    )

    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Ryder Cup player assigned.')
}

export async function removeRyderCupTeamMemberAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const eventId = clean(formData.get('event_id'))
  const memberId = clean(formData.get('member_id'))
  const view = getReturnView(formData, 'ryder-cup')

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId || !eventId || !memberId) throw new Error('Tournament, Ryder Cup event, and member are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    await loadOwnedRyderCupEvent(adminSupabase, tournament.id, eventId)
    const teams = await getRyderCupTeamsForEvent(adminSupabase, eventId)
    const teamIds = teams.map((team) => String(team.id)).filter(Boolean)
    if (teamIds.length === 0) throw new Error('Ryder Cup teams are missing.')

    const { error } = await adminSupabase
      .from('tournament_ryder_cup_team_members')
      .delete()
      .eq('id', memberId)
      .in('ryder_cup_team_id', teamIds)

    if (error) throw new Error(error.message)
    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Ryder Cup player removed.')
}

export async function createRyderCupSessionAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const eventId = clean(formData.get('event_id'))
  const view = getReturnView(formData, 'ryder-cup')
  const name = clean(formData.get('name'))
  const matchFormat = clean(formData.get('match_format')) || 'singles'
  const scheduledDate = clean(formData.get('scheduled_date'))

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId || !eventId) throw new Error('Tournament and Ryder Cup event are required.')
    if (!name) throw new Error('Session name is required.')
    if (!['singles', 'four_ball', 'foursomes', 'scramble'].includes(matchFormat)) throw new Error('Session format is invalid.')
    if (matchFormat !== 'singles') throw new Error('Only Singles sessions can be created right now.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    await loadOwnedRyderCupEvent(adminSupabase, tournament.id, eventId)

    const { count, error: countError } = await adminSupabase
      .from('tournament_ryder_cup_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('ryder_cup_event_id', eventId)

    if (countError) throw new Error(countError.message)

    await insertRowsWithSchemaFallback(
      adminSupabase,
      'tournament_ryder_cup_sessions',
      [{
        ryder_cup_event_id: eventId,
        name,
        display_order: (count ?? 0) + 1,
        default_match_format: matchFormat,
        session_date: scheduledDate || null,
        status: 'scheduled',
        created_at: new Date().toISOString(),
      }],
    )

    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    console.error('[admin-ryder-cup-session-create]', {
      tournamentId,
      eventId,
      view,
      name,
      matchFormat,
      scheduledDate,
      error: getRawErrorMessage(error, 'Ryder Cup session creation failed.'),
    })
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Ryder Cup session created.')
}

export async function createRyderCupSinglesMatchAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const eventId = clean(formData.get('event_id'))
  const sessionId = clean(formData.get('session_id'))
  const teamAId = clean(formData.get('team_a_id'))
  const teamBId = clean(formData.get('team_b_id'))
  const playerAId = clean(formData.get('team_a_player_id'))
  const playerBId = clean(formData.get('team_b_player_id'))
  const scoringModeRaw = clean(formData.get('scoring_mode'))
  const view = getReturnView(formData, 'ryder-cup')
  let tournamentMatchId: string | null = null

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId || !eventId || !sessionId || !teamAId || !teamBId) throw new Error('Tournament, Ryder Cup event, session, and teams are required.')
    if (teamAId === teamBId) throw new Error('Choose two different Ryder Cup teams.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    await loadOwnedRyderCupEvent(adminSupabase, tournament.id, eventId)
    const [session] = await Promise.all([
      loadOwnedRyderCupSession(adminSupabase, eventId, sessionId),
      loadOwnedRyderCupTeam(adminSupabase, eventId, teamAId),
      loadOwnedRyderCupTeam(adminSupabase, eventId, teamBId),
    ])
    const sessionFormat = String(session.default_match_format ?? session.match_format ?? session.session_type ?? 'singles')
    if (sessionFormat !== 'singles') throw new Error('Only Singles sessions can create Singles matches right now.')

    const [teamAMemberCount, teamBMemberCount] = await Promise.all([
      adminSupabase
        .from('tournament_ryder_cup_team_members')
        .select('id', { count: 'exact', head: true })
        .eq('ryder_cup_team_id', teamAId),
      adminSupabase
        .from('tournament_ryder_cup_team_members')
        .select('id', { count: 'exact', head: true })
        .eq('ryder_cup_team_id', teamBId),
    ])

    if (teamAMemberCount.error) throw teamAMemberCount.error
    if (teamBMemberCount.error) throw teamBMemberCount.error
    if ((teamAMemberCount.count ?? 0) < 1 || (teamBMemberCount.count ?? 0) < 1) {
      throw new Error('Add players to Team A and Team B before creating Singles matches.')
    }

    if (!playerAId || !playerBId) throw new Error('Choose one Team A player and one Team B player.')
    if (playerAId === playerBId) throw new Error('Choose two different players.')

    const [playerA, playerB] = await Promise.all([
      loadActiveTournamentPlayerForCompetition(adminSupabase, tournament.id, playerAId),
      loadActiveTournamentPlayerForCompetition(adminSupabase, tournament.id, playerBId),
      loadRyderCupTeamMembership(adminSupabase, teamAId, playerAId, 'Team A'),
      loadRyderCupTeamMembership(adminSupabase, teamBId, playerBId, 'Team B'),
    ])

    const scoringMode = normalizeMatchPlayScoringMode(scoringModeRaw)
    const handicapMode = scoringMode === 'gross' ? 'none' : 'full_difference'
    const playerAHandicap = parseOptionalMatchHandicap('', playerA.handicap ?? playerA.profiles?.handicap ?? null)
    const playerBHandicap = parseOptionalMatchHandicap('', playerB.handicap ?? playerB.profiles?.handicap ?? null)

    if (scoringMode === 'net' && (playerAHandicap == null || playerBHandicap == null)) {
      throw new Error('Ryder Cup Singles needs playing handicaps before net scoring can be calculated.')
    }

    const existingTournamentMatch = await findExistingOwnedSinglesMatch(adminSupabase, tournament.id, playerA.id, playerB.id)
    tournamentMatchId = existingTournamentMatch?.id ?? null

    if (!tournamentMatchId) {
      const insertRes = await insertTournamentMatchRowsWithSchemaFallback(
        adminSupabase,
        [{
          tournament_id: tournament.id,
          match_type: 'singles',
          status: 'scheduled',
          player_a_participant_id: playerA.id,
          player_b_participant_id: playerB.id,
          player_a_playing_handicap: playerAHandicap,
          player_b_playing_handicap: playerBHandicap,
          scoring_mode: scoringMode,
          handicap_mode: handicapMode,
          tie_handling: 'sudden_death_playoff',
          current_margin: 0,
          holes_remaining: 18,
        }],
        {
          selectClause: 'id, tournament_id, player_a_participant_id, player_b_participant_id, player_a_playing_handicap, player_b_playing_handicap, status, match_type',
          single: true,
          debugContext: { tournamentId: tournament.id },
        },
      )
      tournamentMatchId = (insertRes.data as any)?.id ?? null
    }

    if (!tournamentMatchId) throw new Error('Singles match could not be confirmed after saving.')

    const existingRyderMatch = await adminSupabase
      .from('tournament_ryder_cup_matches')
      .select('id')
      .eq('session_id', sessionId)
      .eq('tournament_match_id', tournamentMatchId)
      .maybeSingle()

    if (existingRyderMatch.error) throw new Error(existingRyderMatch.error.message)
    if (existingRyderMatch.data?.id) throw new Error('This Ryder Cup Singles match already exists in the selected session.')

    const { count, error: countError } = await adminSupabase
      .from('tournament_ryder_cup_matches')
      .select('id', { count: 'exact', head: true })
      .eq('session_id', sessionId)

    if (countError) throw new Error(countError.message)

    await insertRowsWithSchemaFallback(
      adminSupabase,
      'tournament_ryder_cup_matches',
      [{
        ryder_cup_event_id: eventId,
        session_id: sessionId,
        tournament_match_id: tournamentMatchId,
        match_format: 'singles',
        status: 'scheduled',
        team_a_id: teamAId,
        team_b_id: teamBId,
        team_a_points: 0,
        team_b_points: 0,
        display_order: (count ?? 0) + 1,
        created_at: new Date().toISOString(),
      }],
    )

    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    console.error('[admin-ryder-cup-singles-match-create]', {
      tournamentId,
      eventId,
      sessionId,
      teamAId,
      teamBId,
      teamAPlayerId: playerAId,
      teamBPlayerId: playerBId,
      tournamentMatchId,
      underlyingSupabaseErrorMessage: getRawErrorMessage(error, 'Ryder Cup Singles match creation failed.'),
      error: getRawErrorMessage(error, 'Ryder Cup Singles match creation failed.'),
    })
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Ryder Cup Singles match created.')
}

export async function createTournamentMatchPlayMatchAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const competitionId = clean(formData.get('competition_id'))
  const view = getReturnView(formData, 'competitions')
  const openCompetitionParams = getOpenCompetitionRedirectParams(competitionId)
  const playerAHandicapRaw = clean(formData.get('player_a_playing_handicap'))
  const playerBHandicapRaw = clean(formData.get('player_b_playing_handicap'))
  const scoringModeRaw = clean(formData.get('scoring_mode'))
  const handicapModeRaw = clean(formData.get('handicap_mode'))
  const playerAParticipantId = clean(formData.get('player_a_participant_id'))
  const playerBParticipantId = clean(formData.get('player_b_participant_id'))
  const errorRedirectParams = {
    ...(openCompetitionParams ?? {}),
    mp_player_a: playerAParticipantId,
    mp_player_b: playerBParticipantId,
    mp_player_a_hcp: playerAHandicapRaw,
    mp_player_b_hcp: playerBHandicapRaw,
    mp_scoring_mode: scoringModeRaw,
  }
  let failedStep = 'parse_start'
  let authUserId: string | null = null
  let tournamentOwnerUserId: string | null = null

  try {
    console.info('[match-play-create-step]', 'parse_start')
    const { user } = await requireAdminUser()
    authUserId = user.id
    failedStep = 'auth_checked'
    console.info('[match-play-create-step]', 'auth_checked')
    if (!tournamentId || !competitionId) throw new Error('Tournament and competition are required.')
    if (!playerAParticipantId || !playerBParticipantId) throw new Error('Choose both players for the match.')
    if (playerAParticipantId === playerBParticipantId) throw new Error('Choose two different players for the match.')

    console.info('[match-play-create-debug]', {
      tournamentId,
      competitionId,
      playerAId: playerAParticipantId,
      playerBId: playerBParticipantId,
      playerAHandicapRaw,
      playerBHandicapRaw,
      scoringMode: scoringModeRaw,
      handicapMode: handicapModeRaw,
    })

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    tournamentOwnerUserId = tournament.owner_user_id ?? null
    console.info('[match-play-create-permission-debug]', {
      tournamentId: tournament.id,
      authUserId,
      tournamentOwnerUserId,
      isOwner: tournament.owner_user_id === user.id,
      actionStep: failedStep,
      success: true,
      errorMessage: null,
    })
    failedStep = 'tournament_loaded'
    console.info('[match-play-create-step]', 'tournament_loaded')
    const adminSupabase = createAdminClient()
    const competition = await loadOwnedMatchPlayCompetition(adminSupabase, tournament.id, competitionId)
    failedStep = 'competition_loaded'
    console.info('[match-play-create-step]', 'competition_loaded')
    if (competition.competition_key === 'match_play_bracket') {
      throw new Error('Use the bracket generator for bracket matches.')
    }

    const [playerA, playerB] = await Promise.all([
      loadActiveTournamentPlayerForCompetition(adminSupabase, tournament.id, playerAParticipantId),
      loadActiveTournamentPlayerForCompetition(adminSupabase, tournament.id, playerBParticipantId),
    ])
    failedStep = 'roster_loaded'
    console.info('[match-play-create-step]', 'roster_loaded')

    const scoringMode = normalizeMatchPlayScoringMode(scoringModeRaw)
    const handicapMode = normalizeMatchPlayHandicapMode(handicapModeRaw)
    failedStep = 'players_validated'
    console.info('[match-play-create-step]', 'players_validated')
    const resolvedPlayerAHandicap = playerA.handicap ?? playerA.profiles?.handicap ?? null
    const resolvedPlayerBHandicap = playerB.handicap ?? playerB.profiles?.handicap ?? null
    const playerAHandicap = parseOptionalMatchHandicap(playerAHandicapRaw, resolvedPlayerAHandicap)
    const playerBHandicap = parseOptionalMatchHandicap(playerBHandicapRaw, resolvedPlayerBHandicap)

    console.info('[admin-match-create-debug]', {
      tournamentId: tournament.id,
      matchType: 'singles',
      playerAId: playerA.id,
      playerBId: playerB.id,
      submittedPlayerAHandicap: playerAHandicapRaw || null,
      submittedPlayerBHandicap: playerBHandicapRaw || null,
      resolvedPlayerAHandicap: playerAHandicap,
      resolvedPlayerBHandicap: playerBHandicap,
      insertSuccess: false,
      insertedMatchId: null,
      error: null,
    })

    if (scoringMode === 'net' && (playerAHandicap == null || playerBHandicap == null)) {
      throw new Error('Match Play needs playing handicaps before net scoring can be calculated.')
    }
    failedStep = 'handicaps_validated'
    console.info('[match-play-create-step]', 'handicaps_validated')

    const existingMatch = await findExistingOwnedSinglesMatch(adminSupabase, tournament.id, playerA.id, playerB.id)
    if (existingMatch?.id) {
      throw new Error('This match already exists.')
    }

    failedStep = 'insert_start'
    console.info('[match-play-create-step]', 'insert_start')
    const matchPayload = {
      tournament_id: tournament.id,
      match_type: 'singles',
      status: 'scheduled',
      player_a_participant_id: playerA.id,
      player_b_participant_id: playerB.id,
      player_a_playing_handicap: playerAHandicap,
      player_b_playing_handicap: playerBHandicap,
      scoring_mode: scoringMode,
      handicap_mode: handicapMode,
      tie_handling: 'sudden_death_playoff',
      current_margin: 0,
      holes_remaining: 18,
    }
    console.info('[match-schema-fallback-debug]', {
      tournamentId: tournament.id,
      competitionIdColumnExists: false,
      createPayloadUsesCompetitionId: Object.prototype.hasOwnProperty.call(matchPayload, 'competition_id'),
      rawMatchCount: 0,
      renderedMatchCount: 0,
      error: null,
    })
    console.info('[admin-match-create-debug]', {
      tournamentId: tournament.id,
      competitionId,
      matchType: 'singles',
      playerAId: playerA.id,
      playerBId: playerB.id,
      payload: matchPayload,
      submittedPlayerAHandicap: playerAHandicapRaw || null,
      submittedPlayerBHandicap: playerBHandicapRaw || null,
      resolvedPlayerAHandicap: playerAHandicap,
      resolvedPlayerBHandicap: playerBHandicap,
      insertSuccess: false,
      insertedMatchId: null,
      error: null,
    })
    const insertRes = await insertTournamentMatchRowsWithSchemaFallback(
      adminSupabase,
      [matchPayload],
      {
        selectClause: 'id, tournament_id, player_a_participant_id, player_b_participant_id, player_a_playing_handicap, player_b_playing_handicap, status, match_type',
        single: true,
        debugContext: { tournamentId: tournament.id },
      },
    )
    failedStep = 'insert_complete'
    console.info('[match-play-create-step]', 'insert_complete')

    if (!(insertRes.data as any)?.id) {
      console.info('[match-play-create-result]', {
        success: false,
        failedStep,
        insertedMatchId: null,
        errorMessage: 'insert returned no row',
        errorCode: null,
        errorDetails: null,
        errorHint: null,
        rawError: null,
      })
      throw new Error('Match could not be confirmed after saving.')
    }

    console.info('[admin-match-create-debug]', {
      tournamentId: tournament.id,
      competitionId,
      matchType: 'singles',
      playerAId: playerA.id,
      playerBId: playerB.id,
      payload: matchPayload,
      submittedPlayerAHandicap: playerAHandicapRaw || null,
      submittedPlayerBHandicap: playerBHandicapRaw || null,
      resolvedPlayerAHandicap: playerAHandicap,
      resolvedPlayerBHandicap: playerBHandicap,
      insertSuccess: true,
      insertedMatchId: (insertRes.data as any).id,
      error: null,
    })
    console.info('[match-play-create-result]', {
      success: true,
      failedStep,
      insertedMatchId: (insertRes.data as any).id,
      error: null,
    })
    console.info('[match-play-create-inserted-row]', {
      matchId: (insertRes.data as any).id,
      player_a_participant_id: (insertRes.data as any).player_a_participant_id ?? null,
      player_b_participant_id: (insertRes.data as any).player_b_participant_id ?? null,
      player_a_playing_handicap: (insertRes.data as any).player_a_playing_handicap ?? null,
      player_b_playing_handicap: (insertRes.data as any).player_b_playing_handicap ?? null,
    })
    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    const rawMessage = getRawErrorMessage(error, 'Could not create match.')
    console.info('[admin-match-create-debug]', {
      tournamentId,
      competitionId,
      matchType: 'singles',
      playerAId: playerAParticipantId,
      playerBId: playerBParticipantId,
      payload: {
        tournament_id: tournamentId,
        match_type: 'singles',
        status: 'scheduled',
        player_a_participant_id: playerAParticipantId,
        player_b_participant_id: playerBParticipantId,
        player_a_playing_handicap: playerAHandicapRaw,
        player_b_playing_handicap: playerBHandicapRaw,
        scoring_mode: scoringModeRaw,
        handicap_mode: handicapModeRaw,
        tie_handling: 'sudden_death_playoff',
        current_margin: 0,
        holes_remaining: 18,
      },
      submittedPlayerAHandicap: playerAHandicapRaw || null,
      submittedPlayerBHandicap: playerBHandicapRaw || null,
      resolvedPlayerAHandicap: null,
      resolvedPlayerBHandicap: null,
      insertSuccess: false,
      insertedMatchId: null,
      error: rawMessage,
    })
    console.info('[match-play-create-permission-debug]', {
      tournamentId,
      authUserId,
      tournamentOwnerUserId,
      isOwner: !!authUserId && !!tournamentOwnerUserId && authUserId === tournamentOwnerUserId,
      actionStep: failedStep,
      success: false,
      errorMessage: rawMessage,
    })
    console.info('[match-play-create-result]', {
      success: false,
      failedStep,
      errorName: error instanceof Error ? error.name : typeof error,
      errorMessage: rawMessage,
      errorCode: error && typeof error === 'object' ? (error as any).code ?? null : null,
      errorDetails: error && typeof error === 'object' ? (error as any).details ?? null : null,
      errorHint: error && typeof error === 'object' ? (error as any).hint ?? null : null,
      rawError: error,
    })
    if (tournamentId) {
      redirectToTournamentResult(
        tournamentId,
        view,
        'error',
        `Could not create match: ${rawMessage}`,
        errorRedirectParams,
      )
    }
    throw error
  }

  console.info('[match-play-create-step]', 'redirect_success')
  redirectToTournamentResult(tournamentId, view, 'notice', 'Match created.', openCompetitionParams)
}

export async function removeTournamentMatchAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const matchId = clean(formData.get('match_id'))
  const competitionId = clean(formData.get('competition_id'))
  const view = getReturnView(formData, 'competitions')
  const openCompetitionParams = getOpenCompetitionRedirectParams(competitionId)

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId || !matchId) throw new Error('Tournament and match are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    await loadOwnedTournamentMatch(adminSupabase, tournament.id, matchId)

    const deleteHoleRes = await adminSupabase
      .from('tournament_match_holes')
      .delete()
      .eq('match_id', matchId)

    if (deleteHoleRes.error) throw new Error(deleteHoleRes.error.message)

    const deleteMatchRes = await adminSupabase
      .from('tournament_matches')
      .delete()
      .eq('id', matchId)
      .eq('tournament_id', tournament.id)

    if (deleteMatchRes.error) throw new Error(deleteMatchRes.error.message)

    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error), openCompetitionParams)
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Match removed.', openCompetitionParams)
}

export async function generateTournamentMatchPlayBracketAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const competitionId = clean(formData.get('competition_id'))
  const view = getReturnView(formData, 'competitions')
  const openCompetitionParams = getOpenCompetitionRedirectParams(competitionId)

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId || !competitionId) throw new Error('Tournament and competition are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    const competition = await loadOwnedMatchPlayCompetition(adminSupabase, tournament.id, competitionId)
    if (competition.competition_key !== 'match_play_bracket') {
      throw new Error('This action is only available for Match Play Bracket competitions.')
    }

    const bracketSize = parseBracketSize(clean(formData.get('bracket_size')))
    const seededParticipantIds = Array.from({ length: bracketSize }, (_, index) => clean(formData.get(`seed_slot_${index + 1}`))).filter(Boolean)
    if (seededParticipantIds.length !== bracketSize) {
      throw new Error(`Select exactly ${bracketSize} seeded players to generate the bracket.`)
    }
    if (new Set(seededParticipantIds).size !== seededParticipantIds.length) {
      throw new Error('Each bracket seed must use a different tournament player.')
    }

    const players = await Promise.all(
      seededParticipantIds.map((participantId) => loadActiveTournamentPlayerForCompetition(adminSupabase, tournament.id, participantId)),
    )

    const deleteExistingRes = await adminSupabase
      .from('tournament_matches')
      .delete()
      .eq('tournament_id', tournament.id)
      .eq('match_type', 'bracket')

    if (deleteExistingRes.error) throw new Error(deleteExistingRes.error.message)

    const rounds = Math.log2(bracketSize)
    const bracketRows: Array<Record<string, any>> = []
    const handicapByParticipantId = new Map(players.map((player) => [player.id, player.handicap ?? null]))

    for (let round = 1; round <= rounds; round += 1) {
      const matchCount = bracketSize / Math.pow(2, round)
      for (let position = 1; position <= matchCount; position += 1) {
        const openingRound = round === 1
        const playerAId = openingRound ? seededParticipantIds[(position - 1) * 2] ?? null : null
        const playerBId = openingRound ? seededParticipantIds[(position - 1) * 2 + 1] ?? null : null
        bracketRows.push({
          tournament_id: tournament.id,
          match_type: 'bracket',
          bracket_round: round,
          bracket_position: position,
          status: 'scheduled',
          player_a_participant_id: playerAId,
          player_b_participant_id: playerBId,
          player_a_playing_handicap: playerAId ? handicapByParticipantId.get(playerAId) ?? null : null,
          player_b_playing_handicap: playerBId ? handicapByParticipantId.get(playerBId) ?? null : null,
          scoring_mode: 'net',
          handicap_mode: 'full_difference',
          tie_handling: 'sudden_death_playoff',
          current_margin: 0,
          holes_remaining: 18,
        })
      }
    }

    console.info('[match-schema-fallback-debug]', {
      tournamentId: tournament.id,
      competitionIdColumnExists: false,
      createPayloadUsesCompetitionId: bracketRows.some((row) => Object.prototype.hasOwnProperty.call(row, 'competition_id')),
      rawMatchCount: 0,
      renderedMatchCount: 0,
      error: null,
    })

    console.info('[admin-bracket-generate-debug]', {
      tournamentId: tournament.id,
      playerCount: players.length,
      matchPayloads: bracketRows,
      insertedMatchCount: 0,
      error: null,
    })

    const insertRes = await insertTournamentMatchRowsWithSchemaFallback(
      adminSupabase,
      bracketRows,
      {
        debugContext: { tournamentId: tournament.id },
      },
    )

    console.info('[admin-bracket-generate-debug]', {
      tournamentId: tournament.id,
      playerCount: players.length,
      matchPayloads: bracketRows,
      insertedMatchCount: bracketRows.length,
      error: null,
      strippedColumns: insertRes.strippedColumns,
    })

    const updateCompetitionRes = await adminSupabase
      .from('tournament_competitions')
      .update({
        config_json: {
          ...(competition.config_json ?? {}),
          bracket_size: bracketSize,
          seeded_participant_ids: seededParticipantIds,
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', competition.id)
      .eq('tournament_id', tournament.id)

    if (updateCompetitionRes.error) throw new Error(updateCompetitionRes.error.message)
    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    console.info('[admin-bracket-generate-debug]', {
      tournamentId,
      playerCount: 0,
      matchPayloads: [],
      insertedMatchCount: 0,
      error: getRawErrorMessage(error, 'Could not generate bracket.'),
    })
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error), openCompetitionParams)
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Bracket generated.', openCompetitionParams)
}

export async function overrideTournamentBracketMatchWinnerAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const competitionId = clean(formData.get('competition_id'))
  const matchId = clean(formData.get('match_id'))
  const winnerParticipantId = clean(formData.get('winner_participant_id'))
  const view = getReturnView(formData, 'competitions')
  const openCompetitionParams = getOpenCompetitionRedirectParams(competitionId)

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId || !competitionId || !matchId || !winnerParticipantId) throw new Error('Tournament, competition, match, and winner are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    const competition = await loadOwnedMatchPlayCompetition(adminSupabase, tournament.id, competitionId)
    if (competition.competition_key !== 'match_play_bracket') {
      throw new Error('Winner override is only available for Match Play Bracket.')
    }

    const match = await loadOwnedTournamentMatch(adminSupabase, tournament.id, matchId)
    if (!match.player_a_participant_id || !match.player_b_participant_id) {
      throw new Error('Both players must be assigned before setting a bracket winner.')
    }
    if (![match.player_a_participant_id, match.player_b_participant_id].includes(winnerParticipantId)) {
      throw new Error('Winner must be one of the players in this match.')
    }

    const winnerPlayingHandicap =
      winnerParticipantId === match.player_a_participant_id
        ? match.player_a_playing_handicap ?? null
        : match.player_b_playing_handicap ?? null

    const updateRes = await adminSupabase
      .from('tournament_matches')
      .update({
        status: 'complete',
        winner_participant_id: winnerParticipantId,
        current_leader_participant_id: winnerParticipantId,
        current_margin: 1,
        holes_remaining: 0,
        final_result_label: 'Committee Decision',
        updated_at: new Date().toISOString(),
      })
      .eq('id', match.id)
      .eq('tournament_id', tournament.id)

    if (updateRes.error) throw new Error(updateRes.error.message)
    await advanceBracketWinnerToNextMatch(adminSupabase, match, winnerParticipantId, winnerPlayingHandicap)
    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error), openCompetitionParams)
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Bracket winner advanced.', openCompetitionParams)
}

function normalizeMatchPlayScoringMode(value: string) {
  return value === 'gross' ? 'gross' : 'net'
}

function normalizeMatchPlayHandicapMode(value: string) {
  return value === 'none' ? 'none' : 'full_difference'
}

function parseOptionalMatchHandicap(value: string, fallback: number | null | undefined) {
  if (!value) return fallback ?? null
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error('Playing handicap must be zero or greater.')
  }
  return Math.round(parsed * 10) / 10
}

function parseBracketSize(value: string) {
  const parsed = Number(value)
  if (![2, 4, 8, 16, 32].includes(parsed)) {
    throw new Error('Bracket size must be 2, 4, 8, 16, or 32 players.')
  }
  return parsed
}

async function advanceBracketWinnerToNextMatch(
  adminSupabase: ReturnType<typeof createAdminClient>,
  match: {
    id: string
    tournament_id: string
    bracket_round?: number | null
    bracket_position?: number | null
  },
  winnerParticipantId: string,
  winnerPlayingHandicap: number | null | undefined,
) {
  if (!match.bracket_round || !match.bracket_position) return

  const nextRound = match.bracket_round + 1
  const nextPosition = Math.ceil(match.bracket_position / 2)
  const nextSlot = match.bracket_position % 2 === 1 ? 'a' : 'b'

  const nextMatchRes = await adminSupabase
    .from('tournament_matches')
    .select('id, player_a_participant_id, player_b_participant_id')
    .eq('tournament_id', match.tournament_id)
    .eq('match_type', 'bracket')
    .eq('bracket_round', nextRound)
    .eq('bracket_position', nextPosition)
    .maybeSingle()

  if (nextMatchRes.error) throw nextMatchRes.error
  if (!nextMatchRes.data?.id) return

  const updatePayload: Record<string, any> = {
    updated_at: new Date().toISOString(),
  }

  if (nextSlot === 'a') {
    updatePayload.player_a_participant_id = winnerParticipantId
    updatePayload.player_a_playing_handicap = winnerPlayingHandicap ?? null
  } else {
    updatePayload.player_b_participant_id = winnerParticipantId
    updatePayload.player_b_playing_handicap = winnerPlayingHandicap ?? null
  }

  const updateRes = await adminSupabase
    .from('tournament_matches')
    .update(updatePayload)
    .eq('id', nextMatchRes.data.id)

  if (updateRes.error) throw updateRes.error
}

export async function saveUserScoredCompetitionSetupAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const competitionId = clean(formData.get('competition_id'))
  const view = getReturnView(formData, 'competitions')
  const openCompetitionParams = getOpenCompetitionRedirectParams(competitionId)

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId || !competitionId) throw new Error('Tournament and competition are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    const competition = await loadOwnedUserScoredCompetition(adminSupabase, tournament.id, competitionId)
    const fieldType = normalizeTournamentFieldType(tournament.event_template)
    const selectedDivision = clean(formData.get('division')) || null
    const division = normalizeTournamentAddOnDivision(selectedDivision, fieldType)
    const parThreeHoles = parThreeHolesForCourse(tournament.course_name)
    const existingConfig = competition.config_json ?? {}
    let configJson: Record<string, any> = { ...existingConfig }

    if (competition.competition_key === 'longest_drive') {
      const menLongestDriveHole = parseSelectedHole(formData, 'men_hole')
      const womenLongestDriveHole = parseSelectedHole(formData, 'women_hole')
      const existingSetup = resolveLongestDriveSetup(existingConfig, fieldType)
      let resolvedMenHole = menLongestDriveHole
      let resolvedWomenHole = womenLongestDriveHole

      if (fieldType === 'men' || division === 'men') {
        resolvedMenHole = resolvedMenHole ?? existingSetup.menHole
        if (!resolvedMenHole) throw new Error("Select the Men's Longest Drive hole.")
        resolvedWomenHole = null
      } else if (fieldType === 'women' || division === 'women') {
        resolvedWomenHole = resolvedWomenHole ?? existingSetup.womenHole
        if (!resolvedWomenHole) throw new Error("Select the Women's Longest Drive hole.")
        resolvedMenHole = null
      } else {
        resolvedMenHole = resolvedMenHole ?? existingSetup.menHole
        resolvedWomenHole = resolvedWomenHole ?? existingSetup.womenHole
        if (!resolvedMenHole) throw new Error("Select the Men's Longest Drive hole.")
        if (!resolvedWomenHole) throw new Error("Select the Women's Longest Drive hole.")
      }

      const holeNumbers = Array.from(new Set([resolvedMenHole, resolvedWomenHole].filter((hole): hole is number => Boolean(hole)))).sort((a, b) => a - b)
      configJson = {
        ...configJson,
        division,
        longest_drive_holes: {
          men: resolvedMenHole,
          women: resolvedWomenHole,
        },
        hole_numbers: holeNumbers,
      }
    }

    if (competition.competition_key === 'closest_to_pin_prize' || competition.competition_key === 'closest_to_pin_pot') {
      if (parThreeHoles.length === 0) throw new Error('Closest to the Pin par-3 hole data is not available for this course yet.')
      const closestToPinConfig = buildClosestToPinConfig({
        fieldType,
        division,
        fallbackHoleNumbers: [],
        menClosestToPinHoles: parseSelectedHoleNumbersList(formData, 'men_holes'),
        womenClosestToPinHoles: parseSelectedHoleNumbersList(formData, 'women_holes'),
        existingConfig,
        parThreeHoles,
      })

      configJson = {
        ...configJson,
        division: closestToPinConfig.division,
        closest_to_pin_holes: closestToPinConfig.closestToPinHoles,
        hole_numbers: closestToPinConfig.holeNumbers,
      }

      if (competition.competition_key === 'closest_to_pin_pot') {
        const buyInAmount = normalizeCurrencyAmount(clean(formData.get('buy_in_amount')), 'Closest to the Pin - Pot buy-in amount')
        configJson.buy_in_amount = buyInAmount
      }
    }

    const { error } = await adminSupabase
      .from('tournament_competitions')
      .update({
        config_json: configJson,
        updated_at: new Date().toISOString(),
      })
      .eq('id', competition.id)
      .eq('tournament_id', tournament.id)

    if (error) throw new Error(error.message)
    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error), openCompetitionParams)
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Competition setup saved.')
}

export async function saveUserScoredCompetitionWinnersAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const competitionId = clean(formData.get('competition_id'))
  const view = getReturnView(formData, 'competitions')
  const openCompetitionParams = getOpenCompetitionRedirectParams(competitionId)

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId || !competitionId) throw new Error('Tournament and competition are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    const competition = await loadOwnedUserScoredCompetition(adminSupabase, tournament.id, competitionId)
    const fieldType = normalizeTournamentFieldType(tournament.event_template)
    const existingConfig = competition.config_json ?? {}
    const recordedAt = new Date().toISOString()

    if (competition.competition_key === 'longest_drive') {
      const division = normalizeTournamentAddOnDivision(existingConfig.division, fieldType)
      const activeDivisions =
        fieldType === 'men'
          ? ['men']
          : fieldType === 'women'
            ? ['women']
            : division === 'men'
              ? ['men']
              : division === 'women'
                ? ['women']
                : ['men', 'women']
      const setup = resolveLongestDriveSetup(existingConfig, fieldType)
      const existingWinnerConfig = typeof existingConfig.winners === 'object' && existingConfig.winners ? existingConfig.winners : {}
      const nextWinners: Record<'men' | 'women', Record<string, any> | null> = {
        men: existingWinnerConfig.men ?? null,
        women: existingWinnerConfig.women ?? null,
      }

      for (const side of activeDivisions as Array<'men' | 'women'>) {
        const tournamentPlayerId = clean(formData.get(`${side}_tournament_player_id`))
        if (!tournamentPlayerId) continue
        const player = await loadActiveTournamentPlayerForCompetition(adminSupabase, tournament.id, tournamentPlayerId)
        const hole = side === 'men' ? setup.menHole : setup.womenHole
        if (!hole) throw new Error(`${side === 'men' ? "Men's" : "Women's"} Longest Drive hole must be configured before recording a winner.`)
        nextWinners[side] = {
          player_id: player.id,
          name: tournamentPlayerWinnerLabel(player.profiles, { id: player.id, userId: player.user_id }),
          hole,
          recorded_at: recordedAt,
        }
      }

      if (activeDivisions.length === 1 && !nextWinners[activeDivisions[0] as 'men' | 'women']) {
        throw new Error(`Select the ${activeDivisions[0] === 'men' ? "Men's" : "Women's"} winner.`)
      }

      const { error } = await adminSupabase
        .from('tournament_competitions')
        .update({
          config_json: {
            ...existingConfig,
            winners: {
              ...(existingConfig.winners ?? {}),
              men: activeDivisions.includes('men') ? nextWinners.men : null,
              women: activeDivisions.includes('women') ? nextWinners.women : null,
            },
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', competition.id)
        .eq('tournament_id', tournament.id)

      if (error) throw new Error(error.message)
      await revalidateTournamentAdminPaths(tournament.id)
      redirectToTournamentResult(tournament.id, view, 'notice', 'Competition winners saved.')
    }

    if (competition.competition_key === 'closest_to_pin_prize' || competition.competition_key === 'closest_to_pin_pot') {
      const setup = resolveClosestToPinSetup(existingConfig, fieldType)
      const nextWinnersByHole: Record<'men' | 'women', Record<number, Record<string, any>>> = { men: {}, women: {} }
      let savedWinnerCount = 0

      for (const side of ['men', 'women'] as const) {
        const holes = side === 'men' ? setup.menHoles : setup.womenHoles
        for (const hole of holes) {
          const tournamentPlayerId = clean(formData.get(`${side}_tournament_player_id_${hole}`))
          if (!tournamentPlayerId) continue
          const player = await loadActiveTournamentPlayerForCompetition(adminSupabase, tournament.id, tournamentPlayerId)
          if (competition.competition_key === 'closest_to_pin_pot') {
            await maybeValidateClosestToPinPotEntry(adminSupabase, tournament.id, player.id)
          }
          nextWinnersByHole[side][hole] = {
            player_id: player.id,
            name: tournamentPlayerWinnerLabel(player.profiles, { id: player.id, userId: player.user_id }),
            hole,
            recorded_at: recordedAt,
          }
          savedWinnerCount += 1
        }
      }

      if (savedWinnerCount === 0) throw new Error('Select at least one winner before saving.')

      const mergedByHole = {
        ...(existingConfig.winners_by_hole ?? {}),
        men: {
          ...((existingConfig.winners_by_hole?.men as Record<string, any> | undefined) ?? {}),
          ...Object.fromEntries(Object.entries(nextWinnersByHole.men).map(([hole, winner]) => [String(hole), winner])),
        },
        women: {
          ...((existingConfig.winners_by_hole?.women as Record<string, any> | undefined) ?? {}),
          ...Object.fromEntries(Object.entries(nextWinnersByHole.women).map(([hole, winner]) => [String(hole), winner])),
        },
      }

      const { error } = await adminSupabase
        .from('tournament_competitions')
        .update({
          config_json: {
            ...existingConfig,
            winners_by_hole: mergedByHole,
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', competition.id)
        .eq('tournament_id', tournament.id)

      if (error) throw new Error(error.message)
      await revalidateTournamentAdminPaths(tournament.id)
      redirectToTournamentResult(tournament.id, view, 'notice', 'Competition winners saved.')
    }

    throw new Error('This competition does not use direct winner saving.')
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error), openCompetitionParams)
    throw error
  }
}

export async function addCompetitionQualifierAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const competitionId = clean(formData.get('competition_id'))
  const view = getReturnView(formData, 'competitions')
  const openCompetitionParams = getOpenCompetitionRedirectParams(competitionId)

  try {
    const { user } = await requireAdminUser()
    const tournamentPlayerId = clean(formData.get('tournament_player_id'))
    if (!tournamentId || !competitionId || !tournamentPlayerId) throw new Error('Tournament, competition, and player are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    const competition = await loadOwnedUserScoredCompetition(adminSupabase, tournament.id, competitionId)
    if (!['ball_in_sand', 'ball_in_water', 'hit_the_dozer'].includes(competition.competition_key)) {
      throw new Error('This competition does not use qualifier records.')
    }

    const player = await loadActiveTournamentPlayerForCompetition(adminSupabase, tournament.id, tournamentPlayerId)
    const qualifiers = normalizeStoredCompetitionPeople(competition.config_json?.qualifiers)
    const nextQualifier = {
      player_id: player.id,
      name: tournamentPlayerWinnerLabel(player.profiles, { id: player.id, userId: player.user_id }),
      recorded_at: new Date().toISOString(),
    }
    const nextQualifiers = [...qualifiers.filter((item) => item.player_id !== player.id), nextQualifier]
    const nextConfig: Record<string, any> = {
      ...(competition.config_json ?? {}),
      qualifiers: nextQualifiers,
    }

    if (competition.competition_key === 'hit_the_dozer') {
      nextConfig.winners = nextQualifiers
    }

    const { error } = await adminSupabase
      .from('tournament_competitions')
      .update({
        config_json: nextConfig,
        updated_at: new Date().toISOString(),
      })
      .eq('id', competition.id)
      .eq('tournament_id', tournament.id)

    if (error) throw new Error(error.message)
    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error), openCompetitionParams)
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Qualifier saved.', openCompetitionParams)
}

export async function removeCompetitionQualifierAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const competitionId = clean(formData.get('competition_id'))
  const view = getReturnView(formData, 'competitions')
  const openCompetitionParams = getOpenCompetitionRedirectParams(competitionId)

  try {
    const { user } = await requireAdminUser()
    const qualifierPlayerId = clean(formData.get('qualifier_player_id'))
    if (!tournamentId || !competitionId || !qualifierPlayerId) throw new Error('Tournament, competition, and qualifier are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    const competition = await loadOwnedUserScoredCompetition(adminSupabase, tournament.id, competitionId)
    const qualifiers = normalizeStoredCompetitionPeople(competition.config_json?.qualifiers)
    const nextConfig: Record<string, any> = {
      ...(competition.config_json ?? {}),
      qualifiers: qualifiers.filter((item) => item.player_id !== qualifierPlayerId),
    }

    if (competition.competition_key === 'hit_the_dozer') {
      nextConfig.winners = nextConfig.qualifiers
    } else if (competition.config_json?.winner?.player_id === qualifierPlayerId) {
      nextConfig.winner = null
    }

    const { error } = await adminSupabase
      .from('tournament_competitions')
      .update({
        config_json: nextConfig,
        updated_at: new Date().toISOString(),
      })
      .eq('id', competition.id)
      .eq('tournament_id', tournament.id)

    if (error) throw new Error(error.message)
    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error), openCompetitionParams)
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Qualifier removed.', openCompetitionParams)
}

export async function pickCompetitionRandomWinnerAction(formData: FormData) {
  const tournamentId = clean(formData.get('tournament_id'))
  const competitionId = clean(formData.get('competition_id'))
  const view = getReturnView(formData, 'competitions')
  const openCompetitionParams = getOpenCompetitionRedirectParams(competitionId)

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId || !competitionId) throw new Error('Tournament and competition are required.')

    const tournament = await verifyOwnedTournament(tournamentId, user.id)
    const adminSupabase = createAdminClient()
    const competition = await loadOwnedUserScoredCompetition(adminSupabase, tournament.id, competitionId)
    if (!['ball_in_sand', 'ball_in_water'].includes(competition.competition_key)) {
      throw new Error('This competition does not support random winner selection.')
    }

    const qualifiers = normalizeStoredCompetitionPeople(competition.config_json?.qualifiers)
    if (qualifiers.length === 0) throw new Error('Add at least one qualifier before picking a winner.')
    const winner = qualifiers[Math.floor(Math.random() * qualifiers.length)]

    const { error } = await adminSupabase
      .from('tournament_competitions')
      .update({
        config_json: {
          ...(competition.config_json ?? {}),
          winner: {
            player_id: winner.player_id,
            name: winner.name,
            recorded_at: new Date().toISOString(),
            picked_from_count: qualifiers.length,
          },
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', competition.id)
      .eq('tournament_id', tournament.id)

    if (error) throw new Error(error.message)
    await revalidateTournamentAdminPaths(tournament.id)
  } catch (error) {
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error), openCompetitionParams)
    throw error
  }

  redirectToTournamentResult(tournamentId, view, 'notice', 'Winner picked.')
}

export async function deleteTournamentAction(formData: FormData) {
  const tournamentId = String(formData.get('tournament_id') ?? '').trim()
  const view = getReturnView(formData, 'basics')
  const confirmDelete = clean(formData.get('confirm_delete'))
  let shouldRedirectToList = false

  try {
    const { user } = await requireAdminUser()
    if (!tournamentId) throw new Error('Tournament id is required.')

    await verifyOwnedTournament(tournamentId, user.id)

    const adminSupabase = createAdminClient()

    const [
      playersCountRes,
      competitionsCountRes,
      matchesCountRes,
      addOnsCountRes,
      playGroupsCountRes,
      teamsCountRes,
      pairingsCountRes,
      roundsCountRes,
    ] = await Promise.all([
      adminSupabase.from('tournament_players').select('id', { count: 'exact', head: true }).eq('tournament_id', tournamentId),
      adminSupabase.from('tournament_competitions').select('id', { count: 'exact', head: true }).eq('tournament_id', tournamentId),
      adminSupabase.from('tournament_matches').select('id', { count: 'exact', head: true }).eq('tournament_id', tournamentId),
      adminSupabase.from('tournament_add_ons').select('id', { count: 'exact', head: true }).eq('tournament_id', tournamentId),
      adminSupabase.from('play_groups').select('id', { count: 'exact', head: true }).eq('tournament_id', tournamentId),
      adminSupabase.from('tournament_teams').select('id', { count: 'exact', head: true }).eq('tournament_id', tournamentId),
      adminSupabase.from('tournament_pairings').select('id', { count: 'exact', head: true }).eq('tournament_id', tournamentId),
      adminSupabase.from('rounds').select('id', { count: 'exact', head: true }).eq('tournament_id', tournamentId),
    ])

    const countResponses = [playersCountRes, competitionsCountRes, matchesCountRes, addOnsCountRes, playGroupsCountRes, teamsCountRes, pairingsCountRes, roundsCountRes]
    const countError = countResponses.find((result) => result.error)?.error
    if (countError) throw new Error(countError.message)

    const relatedCounts = {
      players: playersCountRes.count ?? 0,
      competitions: competitionsCountRes.count ?? 0,
      matches: matchesCountRes.count ?? 0,
      addOns: addOnsCountRes.count ?? 0,
      playGroups: playGroupsCountRes.count ?? 0,
      teams: teamsCountRes.count ?? 0,
      pairings: pairingsCountRes.count ?? 0,
      rounds: roundsCountRes.count ?? 0,
    }

    const hasRelatedData = Object.values(relatedCounts).some((count) => count > 0)
    if (hasRelatedData && confirmDelete !== 'DELETE') {
      throw new Error('Type DELETE to confirm removing a tournament that already has related data.')
    }

    const { data: playGroups, error: playGroupsError } = await adminSupabase
      .from('play_groups')
      .select('id')
      .eq('tournament_id', tournamentId)

    if (playGroupsError) throw new Error(playGroupsError.message)

    const playGroupIds = (playGroups ?? []).map((row) => row.id)

    if (playGroupIds.length > 0) {
      const { error: playGroupMembersError } = await adminSupabase
        .from('play_group_members')
        .delete()
        .in('group_id', playGroupIds)

      if (playGroupMembersError) throw new Error(playGroupMembersError.message)

      const { error: playGroupsDeleteError } = await adminSupabase
        .from('play_groups')
        .delete()
        .eq('tournament_id', tournamentId)

      if (playGroupsDeleteError) throw new Error(playGroupsDeleteError.message)
    }

    const { data: rounds, error: roundsLookupError } = await adminSupabase
      .from('rounds')
      .select('id')
      .eq('tournament_id', tournamentId)

    if (roundsLookupError) throw new Error(roundsLookupError.message)

    const roundIds = (rounds ?? []).map((row) => row.id)
    if (roundIds.length > 0) {
      const roundDeleteSteps: Array<{ table: string; column: string }> = [
        { table: 'hole_scores', column: 'round_id' },
        { table: 'round_players', column: 'round_id' },
        { table: 'round_participants', column: 'round_id' },
        { table: 'round_yardage_answers', column: 'round_id' },
        { table: 'round_yardage_stats', column: 'round_id' },
      ]

      for (const step of roundDeleteSteps) {
        const { error } = await adminSupabase
          .from(step.table)
          .delete()
          .in(step.column, roundIds)

        if (error) throw new Error(error.message)
      }

      const { error: roundsError } = await adminSupabase
        .from('rounds')
        .delete()
        .in('id', roundIds)

      if (roundsError) throw new Error(roundsError.message)
    }

    const { data: teams, error: teamsLookupError } = await adminSupabase
      .from('tournament_teams')
      .select('id')
      .eq('tournament_id', tournamentId)

    if (teamsLookupError) throw new Error(teamsLookupError.message)

    const teamIds = (teams ?? []).map((row) => row.id)

    const { error: pairingsError } = await adminSupabase
      .from('tournament_pairings')
      .delete()
      .eq('tournament_id', tournamentId)

    if (pairingsError) throw new Error(pairingsError.message)

    if (teamIds.length > 0) {
      const { error: teamMembersError } = await adminSupabase
        .from('tournament_team_members')
        .delete()
        .in('team_id', teamIds)

      if (teamMembersError) throw new Error(teamMembersError.message)

      const { error: teamsError } = await adminSupabase
        .from('tournament_teams')
        .delete()
        .eq('tournament_id', tournamentId)

      if (teamsError) throw new Error(teamsError.message)
    }

    const { error: playersError } = await adminSupabase
      .from('tournament_players')
      .delete()
      .eq('tournament_id', tournamentId)

    if (playersError) throw new Error(playersError.message)

    const { error: tournamentError } = await adminSupabase
      .from('tournaments')
      .delete()
      .eq('id', tournamentId)
      .eq('owner_user_id', user.id)

    if (tournamentError) throw new Error(tournamentError.message)

    revalidatePath('/dashboard')
    revalidatePath('/tournaments')
    revalidatePath(`/tournaments/${tournamentId}`)
    revalidatePath('/rounds/pending')
    revalidatePath('/rounds/disputed')
    shouldRedirectToList = true
  } catch (error) {
    if (isNextRedirectError(error)) throw error
    if (tournamentId) redirectToTournamentResult(tournamentId, view, 'error', getErrorMessage(error))
    throw error
  }

  if (shouldRedirectToList) {
    redirect('/tournaments?notice=Tournament%20deleted.')
  }
}







