'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

function clean(value: FormDataEntryValue | null) {
  return String(value ?? '').trim()
}

function cleanBoolean(formData: FormData, key: string) {
  return formData.get(key) === 'on'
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
  return error instanceof Error ? error.message : 'Something went wrong while saving.'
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
) {
  redirect(buildTournamentUrl(tournamentId, view, { [kind]: message }))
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
    .select('id, name, owner_user_id, format_type')
    .eq('id', tournamentId)
    .eq('owner_user_id', ownerUserId)
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error('Tournament not found or not owned by this admin.')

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

export async function deleteTournamentAction(formData: FormData) {
  const { user } = await requireAdminUser()

  const tournamentId = String(formData.get('tournament_id') ?? '').trim()
  if (!tournamentId) throw new Error('Tournament id is required.')

  await verifyOwnedTournament(tournamentId, user.id)

  const adminSupabase = createAdminClient()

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

  const { error: roundsError } = await adminSupabase
    .from('rounds')
    .delete()
    .eq('tournament_id', tournamentId)

  if (roundsError) throw new Error(roundsError.message)

  const { error: playersError } = await adminSupabase
    .from('tournament_players')
    .delete()
    .eq('tournament_id', tournamentId)

  if (playersError) throw new Error(playersError.message)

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

  redirect('/tournaments')
}
