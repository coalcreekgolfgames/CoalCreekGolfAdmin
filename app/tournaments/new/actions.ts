'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

type EventTemplate =
  | 'standard_tournament'
  | 'mens_night'
  | 'ladies_night'
  | 'mixed_night'
  | 'league_night'

type FormatType = 'individual_stroke_play' | 'scramble' | 'ironman_team_scramble'
type StartMode = 'sequential' | 'shotgun_start'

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

const EVENT_TEMPLATES: EventTemplate[] = [
  'standard_tournament',
  'mens_night',
  'ladies_night',
  'mixed_night',
  'league_night',
]

const START_MODES: StartMode[] = ['sequential', 'shotgun_start']
const DEFAULT_TOURNAMENT_COURSE = 'Coal Creek Golf Resort'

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

export async function createTournamentAction(formData: FormData) {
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
  const eventTemplate = (getString(formData, 'event_template') || 'standard_tournament') as EventTemplate
  const eventCategory = getString(formData, 'event_category') || eventTemplate
  const formatType = (getString(formData, 'format_type') || 'individual_stroke_play') as FormatType
  const startMode = (getString(formData, 'start_mode') || 'sequential') as StartMode
  const visibility = getString(formData, 'visibility') || 'public'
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

  if (!name) throw new Error('Tournament name is required.')
  if (!startDate) throw new Error('Start date is required.')
  if (!endDate) throw new Error('End date is required.')
  if (!EVENT_TEMPLATES.includes(eventTemplate)) throw new Error('Invalid event template.')
  if (!START_MODES.includes(startMode)) throw new Error('Invalid start mode.')
  if (!Number.isFinite(maxActivePlayers) || maxActivePlayers < 4 || maxActivePlayers > 144) {
    throw new Error('Max active players must be between 4 and 144.')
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

  if (formatType === 'scramble' && normalizedTeams.length === 0) {
    throw new Error('Scramble tournaments need at least one team in Team Setup.')
  }

  if (formatType === 'ironman_team_scramble') {
    if (normalizedTeams.length < 2) {
      throw new Error('Ironman tournaments need at least two teams in Team Setup.')
    }
    if (normalizedPairings.length === 0) {
      throw new Error('Ironman tournaments need at least one pairing in Team Setup.')
    }
  }

  const tournament = await insertTournament(
    supabase,
    {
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

  revalidatePath('/tournaments')
  redirect(`/tournaments/${tournament.id}`)
}
