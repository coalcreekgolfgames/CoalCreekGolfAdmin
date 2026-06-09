'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { isRedirectError } from 'next/dist/client/components/redirect-error'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getFriendlyAdminErrorMessage } from '@/lib/admin/errors'

type EventTemplate =
  | 'standard_tournament'
  | 'mens_night'
  | 'ladies_night'
  | 'mixed_night'
  | 'league_night'
  | 'stableford_7_day'

type FormatType =
  | 'individual_stroke_play'
  | 'scramble'
  | 'ironman_team_scramble'
  | 'singles_match_play'
  | 'match_play_bracket'
type StartMode = 'sequential' | 'shotgun_start'
type ScoringFormat = 'stroke_play' | 'stableford'
type StablefordMode = 'standard' | 'net' | 'modified'
type StablefordModifiedPreset = 'club_default'
type TournamentMode = 'standard' | 'ryder_cup'

type BuilderTeam = {
  id: string
  name: string
  startingHole?: number | null
}

type BuilderPairing = {
  id: string
  name?: string | null
  teamAId: string
  teamBId: string
  startingHole?: number | null
}

type SpecialHoleRuleDraft = {
  holeNumber: number
  mustHoleOut?: boolean | null
  trackStrokeTally?: boolean | null
}

const EVENT_TEMPLATES: EventTemplate[] = [
  'standard_tournament',
  'mens_night',
  'ladies_night',
  'mixed_night',
  'league_night',
  'stableford_7_day',
]

const START_MODES: StartMode[] = ['sequential', 'shotgun_start']
const SCORING_FORMATS: ScoringFormat[] = ['stroke_play', 'stableford']
const STABLEFORD_MODES: StablefordMode[] = ['standard', 'net']
const LEGACY_STABLEFORD_MODES = ['standard', 'net', 'modified']
const STABLEFORD_MODIFIED_PRESETS: StablefordModifiedPreset[] = ['club_default']
const DEFAULT_TOURNAMENT_COURSE = 'Coal Creek Golf Resort'
const STABLEFORD_7_DAY_SPECIAL_HOLE_RULES: SpecialHoleRuleDraft[] = [
  { holeNumber: 6, mustHoleOut: true, trackStrokeTally: true },
]

function extractMissingColumnFromSupabaseError(error: unknown) {
  const message = error instanceof Error
    ? error.message
    : error && typeof error === 'object' && 'message' in error
      ? String((error as any).message)
      : ''
  const match = message.toLowerCase().match(/column\s+([a-z0-9_\."]+)\s+does not exist|could not find the '([a-z0-9_]+)' column/)
  const column = match?.[1] ?? match?.[2]
  if (!column) return null
  return column.replace(/^[a-z0-9_]+\./, '').replaceAll('"', '')
}

function randomInviteCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase()
}

function getCheckbox(formData: FormData, key: string) {
  return formData.get(key) === 'on'
}

function getString(formData: FormData, key: string) {
  return String(formData.get(key) ?? '').trim()
}

function getNumberOrNull(value: string) {
  if (!value) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function isValidStartingHole(value: number | null) {
  return value === null || (Number.isInteger(value) && value >= 1 && value <= 18)
}

function defaultRoundAcceptanceForFormat(formatType: string) {
  if (formatType === 'ironman_team_scramble') return 'cross_card_compare'
  return 'scorekeeper_final'
}

function legacyConfirmationFromRoundAcceptance(rule: string) {
  if (rule === 'majority_app_users') return 'majority'
  return 'all_players'
}

function normalizeEventCategory(eventTemplate: EventTemplate, rawEventCategory: string) {
  if (eventTemplate === 'stableford_7_day') {
    // The legacy tournaments_event_category_check only permits the original
    // event-category values. Keep Stableford as a first-class template while
    // storing a compatible event_category for existing environments.
    return 'standard_tournament'
  }

  return rawEventCategory || eventTemplate
}

function normalizeSpecialHoleRulesForTemplate(
  eventTemplate: EventTemplate,
  rules: SpecialHoleRuleDraft[],
) {
  if (eventTemplate === 'stableford_7_day') {
    return STABLEFORD_7_DAY_SPECIAL_HOLE_RULES
  }

  return rules
}

function parseBuilderJson<T>(raw: string, fallback: T): T {
  if (!raw) return fallback

  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

async function insertTournament(
  supabase: Awaited<ReturnType<typeof createClient>>,
  payload: Record<string, any>,
) {
  const { data, error } = await supabase.from('tournaments').insert(payload).select('id').single()
  if (error) throw new Error(error.message)
  return data
}

async function insertTeam(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tournamentId: string,
  team: BuilderTeam,
) {
  const { data, error } = await supabase
    .from('tournament_teams')
    .insert({
      tournament_id: tournamentId,
      name: team.name,
      starting_hole: team.startingHole ?? null,
    })
    .select('id')
    .single()

  if (error) throw new Error(error.message || `Failed to create team ${team.name}.`)
  return data
}

async function insertPairing(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tournamentId: string,
  pairing: BuilderPairing,
  teamIdMap: Map<string, string>,
) {
  const teamAId = teamIdMap.get(pairing.teamAId)
  const teamBId = teamIdMap.get(pairing.teamBId)

  if (!teamAId || !teamBId || teamAId === teamBId) return

  const { error } = await supabase
    .from('tournament_pairings')
    .insert({
      tournament_id: tournamentId,
      team_a_id: teamAId,
      team_b_id: teamBId,
      starting_hole: pairing.startingHole ?? null,
    })

  if (error) throw new Error(error.message || 'Failed to create pairing.')
}

async function replaceTournamentSpecialHoleRules(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tournamentId: string,
  rules: SpecialHoleRuleDraft[],
) {
  const { error: deleteError } = await supabase
    .from('tournament_special_hole_rules')
    .delete()
    .eq('tournament_id', tournamentId)

  if (deleteError) throw new Error(deleteError.message || 'Failed to clear special hole rules.')

  if (rules.length === 0) return

  const rows = rules.map((rule) => ({
    tournament_id: tournamentId,
    hole_number: rule.holeNumber,
    must_hole_out: !!rule.mustHoleOut,
    track_stroke_tally: !!rule.trackStrokeTally,
  }))

  const { error } = await supabase
    .from('tournament_special_hole_rules')
    .insert(rows)

  if (error) throw new Error(error.message || 'Failed to save special hole rules.')
}

async function upsertBirdiePotAddOn(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tournamentId: string,
  params: {
    enabled: boolean
    buyInAmount: number | null
  },
) {
  const { error } = await supabase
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

  if (error) throw new Error(error.message || 'Failed to save Birdie Pot add-on.')
}

async function insertRowsWithSchemaFallback(
  supabase: ReturnType<typeof createAdminClient>,
  table: string,
  inputRows: Array<Record<string, any>>,
  options?: {
    selectClause?: string
    single?: boolean
  },
) {
  let rows = inputRows.map((row) => ({ ...row }))

  while (true) {
    let query: any = supabase.from(table).insert(rows)

    if (options?.selectClause) {
      query = query.select(options.selectClause)
      if (options.single) query = query.single()
    }

    const result = await query
    const error = (result as any).error ?? null
    if (!error) return (result as any).data ?? null

    const missingColumn = extractMissingColumnFromSupabaseError(error)
    if (!missingColumn || !rows.some((row) => Object.prototype.hasOwnProperty.call(row, missingColumn))) {
      throw new Error(error.message || `Failed to insert ${table}.`)
    }

    rows = rows.map((row) => {
      const next = { ...row }
      delete next[missingColumn]
      return next
    })
  }
}

async function createRyderCupFoundation(tournamentId: string) {
  const adminSupabase = createAdminClient()
  const now = new Date().toISOString()

  const event = await insertRowsWithSchemaFallback(
    adminSupabase,
    'tournament_ryder_cup_events',
    [{
      tournament_id: tournamentId,
      name: 'Ryder Cup',
      created_at: now,
      updated_at: now,
    }],
    { selectClause: '*', single: true },
  )

  const eventId = (event as any)?.id
  if (!eventId) throw new Error('Ryder Cup event could not be confirmed after tournament creation.')

  await insertRowsWithSchemaFallback(
    adminSupabase,
    'tournament_ryder_cup_teams',
    [
      {
        ryder_cup_event_id: eventId,
        name: 'Team A',
        display_order: 1,
        created_at: now,
      },
      {
        ryder_cup_event_id: eventId,
        name: 'Team B',
        display_order: 2,
        created_at: now,
      },
    ],
  )
}

export async function createTournamentAction(formData: FormData) {
  try {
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

    const name = getString(formData, 'name')
    const description = getString(formData, 'description')
    const courseName = getString(formData, 'course_name') || DEFAULT_TOURNAMENT_COURSE
    const startDate = getString(formData, 'start_date')
    const endDate = getString(formData, 'end_date')
    const inviteCode = getString(formData, 'invite_code') || randomInviteCode()
    const status = getString(formData, 'status') || 'active'
    const tournamentMode = (getString(formData, 'tournament_mode') || 'standard') as TournamentMode
    const eventTemplate = (getString(formData, 'event_template') || 'standard_tournament') as EventTemplate
    const eventCategory = normalizeEventCategory(
      eventTemplate,
      getString(formData, 'event_category'),
    )
    const formatType = (getString(formData, 'format_type') || 'individual_stroke_play') as FormatType
    const startMode = (getString(formData, 'start_mode') || 'sequential') as StartMode
    const visibility = getString(formData, 'visibility') || 'public'
    const scoringFormat = (getString(formData, 'scoring_format') || 'stroke_play') as ScoringFormat
    const stablefordMode = (getString(formData, 'stableford_mode') || 'standard') as StablefordMode
    const stablefordModifiedPreset = (getString(formData, 'stableford_modified_preset') || 'club_default') as StablefordModifiedPreset
    const handicapEnabled = getCheckbox(formData, 'handicap_enabled')
    const holeCount = Number(getString(formData, 'hole_count') || '18')
    const unlimitedRoundsAllowed = getCheckbox(formData, 'unlimited_rounds_allowed')
    const bestRoundsCount = getNumberOrNull(getString(formData, 'best_rounds_count'))
    const maxActivePlayersRaw = getString(formData, 'max_active_players')
    const maxActivePlayers = maxActivePlayersRaw ? Number(maxActivePlayersRaw) : 144
    const isRecurring = getCheckbox(formData, 'is_recurring')
    const recurrenceRule = isRecurring ? getString(formData, 'recurrence_rule') || null : null
    const inviteCodeActive = getCheckbox(formData, 'invite_code_active')
    const allowDirectAdd = getCheckbox(formData, 'allow_direct_add')
    const roundAcceptanceRule =
      getString(formData, 'round_acceptance_rule') || defaultRoundAcceptanceForFormat(formatType)
    const liveScoringMode = getString(formData, 'live_scoring_mode') || 'hole_by_hole_live'
    const leaderboardVisibility = getString(formData, 'leaderboard_visibility') || 'participants_only'
    const birdiePotEnabled = getCheckbox(formData, 'birdie_pot_enabled')
    const birdiePotShareMode = birdiePotEnabled
      ? getString(formData, 'birdie_pot_share_mode') || 'single_share'
      : 'single_share'
    const birdiePotAmountRaw = getString(formData, 'birdie_pot_amount')
    const birdiePotAmount = birdiePotEnabled
      ? birdiePotAmountRaw
        ? Number(birdiePotAmountRaw)
        : 0
      : 0
    const defaultPayoutMode = getString(formData, 'default_payout_mode') || 'pay_weekly'
    const confirmationRule = legacyConfirmationFromRoundAcceptance(roundAcceptanceRule)
    const builderTeams = parseBuilderJson<BuilderTeam[]>(getString(formData, 'builder_teams'), [])
    const builderPairings = parseBuilderJson<BuilderPairing[]>(getString(formData, 'builder_pairings'), [])
    const specialHoleRules = parseBuilderJson<SpecialHoleRuleDraft[]>(getString(formData, 'special_hole_rules'), [])
    const isRyderCup = tournamentMode === 'ryder_cup'

    if (!name) throw new Error('Tournament name is required.')
    if (!startDate) throw new Error('Start date is required.')
    if (!endDate) throw new Error('End date is required.')
    if (new Date(startDate).getTime() > new Date(endDate).getTime()) {
      throw new Error('End date must be the same as or after the start date.')
    }
    if (!EVENT_TEMPLATES.includes(eventTemplate)) throw new Error('Invalid event template.')
    if (!['standard', 'ryder_cup'].includes(tournamentMode)) throw new Error('Invalid tournament mode.')
    if (!START_MODES.includes(startMode)) throw new Error('Invalid start mode.')
    if (!SCORING_FORMATS.includes(scoringFormat)) throw new Error('Invalid scoring format.')
    if (!['individual_stroke_play', 'scramble', 'ironman_team_scramble', 'singles_match_play', 'match_play_bracket'].includes(formatType)) {
      throw new Error('Invalid tournament format.')
    }
    if (!LEGACY_STABLEFORD_MODES.includes(stablefordMode)) throw new Error('Invalid Stableford mode.')
    if (!STABLEFORD_MODIFIED_PRESETS.includes(stablefordModifiedPreset)) {
      throw new Error('Invalid Modified Stableford preset.')
    }
    if (!Number.isInteger(holeCount) || holeCount < 1 || holeCount > 18) {
      throw new Error('Hole count must be between 1 and 18.')
    }
    if (bestRoundsCount !== null && !Number.isInteger(bestRoundsCount)) {
      throw new Error('Best rounds count must be a whole number.')
    }
    if (bestRoundsCount !== null && bestRoundsCount < 1) {
      throw new Error('Best rounds count must be at least 1.')
    }
    if (!Number.isFinite(maxActivePlayers) || maxActivePlayers < 2) {
      throw new Error('This tournament needs at least 2 players.')
    }
    if (maxActivePlayers > 144) {
      throw new Error('Max active players must be 144 or fewer.')
    }
    if (birdiePotEnabled && (!Number.isFinite(birdiePotAmount) || birdiePotAmount <= 0)) {
      throw new Error('Birdie Pot amount must be greater than zero when enabled.')
    }

    const normalizedTeams = builderTeams
      .map((team) => ({
        id: String(team.id ?? '').trim(),
        name: String(team.name ?? '').trim(),
        startingHole: getNumberOrNull(String(team.startingHole ?? '')),
      }))
      .filter((team) => team.id && team.name)

    if (normalizedTeams.some((team) => !isValidStartingHole(team.startingHole))) {
      throw new Error('Team starting holes must be between 1 and 18.')
    }

    const normalizedPairings = builderPairings
      .map((pairing) => ({
        id: String(pairing.id ?? '').trim(),
        name: String(pairing.name ?? '').trim() || null,
        teamAId: String(pairing.teamAId ?? '').trim(),
        teamBId: String(pairing.teamBId ?? '').trim(),
        startingHole: getNumberOrNull(String(pairing.startingHole ?? '')),
      }))
      .filter((pairing) => pairing.teamAId && pairing.teamBId && pairing.teamAId !== pairing.teamBId)

    if (normalizedPairings.some((pairing) => !isValidStartingHole(pairing.startingHole))) {
      throw new Error('Pairing starting holes must be between 1 and 18.')
    }

    if (!isRyderCup && formatType === 'scramble' && normalizedTeams.length === 0) {
      throw new Error('Scramble tournaments need at least one team in Team Setup.')
    }

    if (!isRyderCup && formatType === 'ironman_team_scramble') {
      if (normalizedTeams.length < 2) {
        throw new Error('Ironman tournaments need at least two teams in Team Setup.')
      }
      if (normalizedPairings.length === 0) {
        throw new Error('Ironman tournaments need at least one pairing in Team Setup.')
      }
    }

    const normalizedSpecialHoleRules = normalizeSpecialHoleRulesForTemplate(eventTemplate, specialHoleRules)
      .map((rule) => ({
        holeNumber: Number(rule.holeNumber),
        mustHoleOut: !!rule.mustHoleOut,
        trackStrokeTally: !!rule.trackStrokeTally,
      }))
      .filter((rule) => rule.mustHoleOut || rule.trackStrokeTally)

    if (normalizedSpecialHoleRules.some((rule) => !Number.isInteger(rule.holeNumber) || rule.holeNumber < 1 || rule.holeNumber > 18)) {
      throw new Error('Special hole rules must target holes between 1 and 18.')
    }

    const uniqueRuleHoles = new Set(normalizedSpecialHoleRules.map((rule) => rule.holeNumber))
    if (uniqueRuleHoles.size !== normalizedSpecialHoleRules.length) {
      throw new Error('Only one special rule entry is allowed per hole.')
    }

    const tournament = await insertTournament(
      supabase,
      {
      // Net Stableford is the v1 handicap-aware mode, so keep handicap on automatically.
      handicap_enabled: scoringFormat === 'stableford' && stablefordMode === 'net' ? true : handicapEnabled,
      reveal_special_hole_tallies_after_event: eventTemplate === 'stableford_7_day',
      stableford_modified_preset:
        scoringFormat === 'stableford' && stablefordMode === 'modified'
          ? stablefordModifiedPreset
          : null,
      owner_user_id: user.id,
      name,
      description: description || null,
      course_name: courseName,
      invite_code: inviteCode,
      start_date: startDate,
      end_date: endDate,
      status,
      confirmation_rule: confirmationRule,
      event_category: eventCategory,
      event_template: eventTemplate,
      format_type: formatType,
      start_mode: startMode,
      scoring_format: scoringFormat,
      stableford_mode: stablefordMode,
      hole_count: holeCount,
      unlimited_rounds_allowed: unlimitedRoundsAllowed,
      best_rounds_count: bestRoundsCount,
      visibility,
      max_active_players: maxActivePlayers,
      is_recurring: isRecurring,
      recurrence_rule: recurrenceRule,
      invite_code_active: inviteCodeActive,
      allow_direct_add: allowDirectAdd,
      round_acceptance_rule: roundAcceptanceRule,
      live_scoring_mode: liveScoringMode,
      leaderboard_visibility: leaderboardVisibility,
      birdie_pot_enabled: birdiePotEnabled,
      birdie_pot_share_mode: birdiePotShareMode,
      birdie_pot_amount: birdiePotAmount,
      skins_enabled: false,
      carry_balances_enabled: false,
      default_payout_mode: defaultPayoutMode,
      },
    )

    if (formatType === 'scramble' || formatType === 'ironman_team_scramble') {
      const teamIdMap = new Map<string, string>()

      for (const team of normalizedTeams) {
        const createdTeam = await insertTeam(supabase, tournament.id, team)
        teamIdMap.set(team.id, createdTeam.id)
      }

      if (formatType === 'ironman_team_scramble') {
        for (const pairing of normalizedPairings) {
          await insertPairing(supabase, tournament.id, pairing, teamIdMap)
        }
      }
    }

    await replaceTournamentSpecialHoleRules(supabase, tournament.id, normalizedSpecialHoleRules)

    if (birdiePotEnabled) {
      await upsertBirdiePotAddOn(supabase, tournament.id, {
        enabled: true,
        buyInAmount: birdiePotAmount,
      })
    }

    if (isRyderCup) {
      await createRyderCupFoundation(tournament.id)
    }

    console.info('[tournament-create-result]', {
      id: tournament.id,
      name,
      format: formatType,
      status,
      startDate,
      endDate,
      maxActivePlayers,
    })

    revalidatePath('/dashboard')
    revalidatePath('/tournaments')
    revalidatePath('/tournaments/calendar')
    if (isRyderCup) {
      redirect(`/tournaments/${tournament.id}?view=ryder-cup&notice=${encodeURIComponent('Ryder Cup tournament created.')}`)
    }
    redirect('/tournaments?notice=Tournament created.')
  } catch (error) {
    if (isRedirectError(error)) throw error
    const message = getFriendlyAdminErrorMessage(error, 'We could not create the tournament. Please review the form and try again.')
    console.error('[admin-create-tournament]', error)
    redirect(`/tournaments/new?error=${encodeURIComponent(message)}`)
  }
}
