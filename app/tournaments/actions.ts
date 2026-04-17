'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

const SCRAMBLE_NAME = '[Seed] Scramble QA 114'
const IRONMAN_NAME = '[Seed] Ironman QA 114'
const SEED_PASSWORD = 'CoalCreek123!'
const TOTAL_ROSTER = 114
const SEEDED_USERS = TOTAL_ROSTER - 1
const PARS = [4, 4, 3, 5, 4, 4, 3, 5, 4, 4, 5, 3, 4, 4, 4, 3, 5, 4]

type SeedUser = {
  id: string
  email: string
  first_name: string
  last_name: string
}

type SeedTeam = {
  id: string
  name?: string | null
}

function todayDate() {
  return new Date().toISOString().slice(0, 10)
}

function nowIso() {
  return new Date().toISOString()
}

function randomInviteCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase()
}

function seedEmail(index: number) {
  return `seed.golf.player${String(index).padStart(3, '0')}@example.com`
}

function specialSeedName(index: number): [string, string] {
  const special: Record<number, [string, string]> = {
    1: ['Blank', 'Group One'],
    2: ['Blank', 'Group Two'],
    3: ['Blank', 'Group Three'],
    4: ['Paired', 'Group One'],
    5: ['Paired', 'Group Two'],
    6: ['Paired', 'Group Three'],
    7: ['Paired', 'Group Four'],
    8: ['Standby', 'One'],
    9: ['Standby', 'Two'],
  }

  return special[index] ?? ['Seed', `Player ${String(index).padStart(3, '0')}`]
}

function chunk<T>(items: T[], size: number) {
  const result: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    result.push(items.slice(i, i + size))
  }
  return result
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function buildScoresFromRelative(relativeToPar: number) {
  const scores = [...PARS]

  if (relativeToPar > 0) {
    for (let i = 0; i < relativeToPar; i += 1) {
      const idx = (i * 5 + 2) % scores.length
      scores[idx] += 1
    }
  } else if (relativeToPar < 0) {
    let birds = Math.abs(relativeToPar)
    let i = 0
    while (birds > 0 && i < 200) {
      const idx = (i * 7 + 1) % scores.length
      if (scores[idx] > 3) {
        scores[idx] -= 1
        birds -= 1
      }
      i += 1
    }
  }

  return scores.map((value, idx) => clamp(value, 3, PARS[idx] + 2))
}

function scrambleRelativeForTeam(teamIndex: number, flightName: string) {
  if (flightName === 'Flight A') return -5 + (teamIndex % 6)
  if (flightName === 'Flight B') return 1 + (teamIndex % 6)
  return 6 + (teamIndex % 7)
}

function ironmanPairRelative(pairIndex: number, flightName: string) {
  if (flightName === 'Flight A') return [-4 + (pairIndex % 4), -1 + (pairIndex % 5)]
  if (flightName === 'Flight B') return [2 + (pairIndex % 5), 4 + (pairIndex % 5)]
  return [7 + (pairIndex % 4), 10 + (pairIndex % 4)]
}

async function requireAdminUser() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, email, first_name, last_name, is_admin')
    .eq('id', user.id)
    .single()

  if (!profile?.is_admin) redirect('/login?reason=not-admin')

  return { user, profile }
}

async function listAllUsers(adminSupabase: ReturnType<typeof createAdminClient>) {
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

async function ensureSeedUsers(adminSupabase: ReturnType<typeof createAdminClient>) {
  const existingUsers = await listAllUsers(adminSupabase)
  const usersByEmail = new Map(
    existingUsers
      .filter((user) => user.email)
      .map((user) => [String(user.email).toLowerCase(), user])
  )

  const result: SeedUser[] = []

  for (let i = 1; i <= SEEDED_USERS; i += 1) {
    const email = seedEmail(i).toLowerCase()
    const [firstName, lastName] = specialSeedName(i)

    let authUser = usersByEmail.get(email)
    if (!authUser) {
      const createRes = await adminSupabase.auth.admin.createUser({
        email,
        password: SEED_PASSWORD,
        email_confirm: true,
        user_metadata: {
          first_name: firstName,
          last_name: lastName,
        },
      })

      if (createRes.error) throw createRes.error
      authUser = createRes.data.user
      usersByEmail.set(email, authUser)
    }

    const { error: profileError } = await adminSupabase
      .from('profiles')
      .upsert(
        {
          id: authUser.id,
          email,
          first_name: firstName,
          last_name: lastName,
          is_active: true,
        },
        { onConflict: 'id' }
      )

    if (profileError) throw profileError

    result.push({
      id: authUser.id,
      email,
      first_name: firstName,
      last_name: lastName,
    })
  }

  return result
}

async function safeDelete(adminSupabase: ReturnType<typeof createAdminClient>, tableName: string, column: string, values: string[]) {
  if (!values || values.length === 0) return

  const { error } = await adminSupabase
    .from(tableName)
    .delete()
    .in(column, values)

  if (error) {
    console.warn(`Warning: could not delete from ${tableName}: ${error.message}`)
  }
}

async function insertSingleWithFallbacks<T>(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tableName: string,
  payloads: Record<string, any>[],
  selectClause: string
): Promise<T> {
  let lastError: any = null

  for (const payload of payloads) {
    const res = await adminSupabase
      .from(tableName)
      .insert(payload)
      .select(selectClause)
      .single()

    if (!res.error) return res.data as T
    lastError = res.error
  }

  throw lastError
}

async function insertManyWithFallbacks(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tableName: string,
  payloads: Record<string, any>[][]
) {
  let lastError: any = null

  for (const rows of payloads) {
    const res = await adminSupabase
      .from(tableName)
      .insert(rows)

    if (!res.error) return
    lastError = res.error
  }

  throw lastError
}

async function cleanupOldSeedTournaments(adminSupabase: ReturnType<typeof createAdminClient>, ownerId: string) {
  const { data: tournaments, error } = await adminSupabase
    .from('tournaments')
    .select('id, name')
    .eq('owner_user_id', ownerId)
    .in('name', [SCRAMBLE_NAME, IRONMAN_NAME])

  if (error) throw error

  const tournamentIds = (tournaments ?? []).map((row) => row.id)
  if (tournamentIds.length === 0) return

  const { data: rounds, error: roundsLookupError } = await adminSupabase
    .from('rounds')
    .select('id')
    .in('tournament_id', tournamentIds)

  if (roundsLookupError) throw roundsLookupError

  const roundIds = (rounds ?? []).map((row) => row.id)

  const { data: teams, error: teamsLookupError } = await adminSupabase
    .from('tournament_teams')
    .select('id')
    .in('tournament_id', tournamentIds)

  if (teamsLookupError) throw teamsLookupError

  const teamIds = (teams ?? []).map((row) => row.id)

  const { data: pairings, error: pairingsLookupError } = await adminSupabase
    .from('tournament_pairings')
    .select('id')
    .in('tournament_id', tournamentIds)

  if (pairingsLookupError) throw pairingsLookupError

  const pairingIds = (pairings ?? []).map((row) => row.id)

  await safeDelete(adminSupabase, 'round_team_hole_scores', 'round_id', roundIds)
  await safeDelete(adminSupabase, 'hole_scores', 'round_id', roundIds)
  await safeDelete(adminSupabase, 'round_players', 'round_id', roundIds)
  await safeDelete(adminSupabase, 'round_participants', 'round_id', roundIds)
  await safeDelete(adminSupabase, 'round_yardage_answers', 'round_id', roundIds)
  await safeDelete(adminSupabase, 'round_yardage_stats', 'round_id', roundIds)
  await safeDelete(adminSupabase, 'rounds', 'id', roundIds)
  await safeDelete(adminSupabase, 'tournament_pairings', 'id', pairingIds)
  await safeDelete(adminSupabase, 'tournament_team_members', 'team_id', teamIds)
  await safeDelete(adminSupabase, 'tournament_teams', 'id', teamIds)
  await safeDelete(adminSupabase, 'tournament_players', 'tournament_id', tournamentIds)
  await safeDelete(adminSupabase, 'tournaments', 'id', tournamentIds)
}

async function createTournament(
  adminSupabase: ReturnType<typeof createAdminClient>,
  ownerId: string,
  name: string,
  formatType: string,
  description: string
) {
  const payload = {
    owner_user_id: ownerId,
    name,
    description,
    invite_code: randomInviteCode(),
    start_date: todayDate(),
    end_date: todayDate(),
    status: 'active',
    confirmation_rule: 'all_players',
    event_category: 'standard_tournament',
    event_template: 'standard_tournament',
    format_type: formatType,
    start_mode: 'sequential',
    visibility: 'public',
    max_active_players: TOTAL_ROSTER,
    is_recurring: false,
    recurrence_rule: null,
    invite_code_active: true,
    allow_direct_add: true,
    round_acceptance_rule: formatType === 'ironman_team_scramble' ? 'cross_card_compare' : 'scorekeeper_final',
    live_scoring_mode: 'hole_by_hole_live',
    leaderboard_visibility: 'tournament_public',
    birdie_pot_enabled: false,
    birdie_pot_share_mode: 'single_share',
    birdie_pot_amount: 0,
    skins_enabled: false,
    carry_balances_enabled: false,
    default_payout_mode: 'pay_weekly',
  }

  const { data, error } = await adminSupabase
    .from('tournaments')
    .insert(payload)
    .select('id, name, format_type')
    .single()

  if (error) throw error
  return data
}

async function addPlayersToTournament(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  ownerId: string,
  roster: Array<{ id: string }>
) {
  const rows = roster.map((player, idx) => ({
    tournament_id: tournamentId,
    user_id: player.id,
    added_by_user_id: ownerId,
    is_active: true,
    joined_at: new Date(Date.now() + idx * 1000).toISOString(),
  }))

  const firstTry = await adminSupabase.from('tournament_players').insert(rows)
  if (!firstTry.error) return

  const fallbackRows = roster.map((player, idx) => ({
    tournament_id: tournamentId,
    user_id: player.id,
    is_active: true,
    joined_at: new Date(Date.now() + idx * 1000).toISOString(),
  }))

  const secondTry = await adminSupabase.from('tournament_players').insert(fallbackRows)
  if (secondTry.error) throw secondTry.error
}

async function tryApplyFlights(
  adminSupabase: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  flightAssignments: Map<string, string>
) {
  for (const [userId, flightName] of flightAssignments.entries()) {
    const { error } = await adminSupabase
      .from('tournament_players')
      .update({ flight_name: flightName })
      .eq('tournament_id', tournamentId)
      .eq('user_id', userId)

    if (error) {
      console.warn(`Warning: could not assign flight_name: ${error.message}`)
      return
    }
  }
}

async function createTournamentTeam(params: {
  adminSupabase: ReturnType<typeof createAdminClient>
  tournamentId: string
  ownerId: string
  name: string
  captainUserId: string
  members: Array<{ id: string }>
}) {
  const team = await insertSingleWithFallbacks<SeedTeam>(
    params.adminSupabase,
    'tournament_teams',
    [
      {
        tournament_id: params.tournamentId,
        name: params.name,
        captain_user_id: params.captainUserId,
        created_by_user_id: params.ownerId,
      },
      {
        tournament_id: params.tournamentId,
        name: params.name,
        captain_user_id: params.captainUserId,
      },
      {
        tournament_id: params.tournamentId,
        name: params.name,
      },
    ],
    'id, name'
  )

  const memberRows = params.members.map((member, idx) => ({
    team_id: team.id,
    user_id: member.id,
    member_order: idx + 1,
    is_active: true,
    role: idx === 0 ? 'captain' : 'player',
    added_by_user_id: params.ownerId,
  }))

  await insertManyWithFallbacks(
    params.adminSupabase,
    'tournament_team_members',
    [
      memberRows,
      memberRows.map(({ added_by_user_id, ...row }) => row),
      memberRows.map(({ role, added_by_user_id, ...row }) => row),
      memberRows.map(({ role, added_by_user_id, is_active, ...row }) => row),
    ]
  )

  return team
}

async function createTournamentPairing<T = { id: string }>(params: {
  adminSupabase: ReturnType<typeof createAdminClient>
  tournamentId: string
  ownerId: string
  teamAId: string
  teamBId: string
}) {
  return insertSingleWithFallbacks<T>(
    params.adminSupabase,
    'tournament_pairings',
    [
      {
        tournament_id: params.tournamentId,
        team_a_id: params.teamAId,
        team_b_id: params.teamBId,
        created_by_user_id: params.ownerId,
      },
      {
        tournament_id: params.tournamentId,
        team_a_id: params.teamAId,
        team_b_id: params.teamBId,
      },
    ],
    'id, team_a_id, team_b_id'
  )
}

async function createRoundForTeam(params: {
  adminSupabase: ReturnType<typeof createAdminClient>
  tournamentId: string
  ownerId: string
  scoringUserId: string
  teamId: string
  pairingId?: string | null
  playerCount: number
  scoreArray: number[]
  opponentScoreArray?: number[] | null
}) {
  const total = params.scoreArray.reduce((sum, value) => sum + value, 0)

  const { data: round, error: roundError } = await params.adminSupabase
    .from('rounds')
    .insert({
      tournament_id: params.tournamentId,
      course_name: 'Coal Creek',
      round_date: todayDate(),
      created_by_user_id: params.ownerId,
      scoring_user_id: params.scoringUserId,
      round_mode: 'tournament',
      player_count: params.playerCount,
      status: 'confirmed',
      has_score_data: true,
      has_yardage_data: false,
      score_entered_at: nowIso(),
      submitted_at: nowIso(),
      confirmed_at: nowIso(),
      team_id: params.teamId,
      pairing_id: params.pairingId ?? null,
    })
    .select('id')
    .single()

  if (roundError) throw roundError

  const roundPlayersRows = [
    {
      round_id: round.id,
      user_id: params.scoringUserId,
      player_order: 1,
      is_scorer: true,
      gross_total: total,
    },
  ]

  await insertManyWithFallbacks(
    params.adminSupabase,
    'round_players',
    [
      roundPlayersRows,
      roundPlayersRows.map(({ gross_total, ...row }) => row),
    ]
  )

  const teamHoleRows = params.scoreArray.map((teamScore, idx) => ({
    round_id: round.id,
    hole_number: idx + 1,
    team_score: teamScore,
    opponent_score: params.opponentScoreArray?.[idx] ?? null,
    updated_at: nowIso(),
  }))

  const teamHoleRes = await params.adminSupabase
    .from('round_team_hole_scores')
    .insert(teamHoleRows)

  if (teamHoleRes.error) throw teamHoleRes.error

  try {
    const submitRes = await params.adminSupabase.rpc('submit_round', {
      p_round_id: round.id,
      p_submitted_by: params.scoringUserId,
    })

    if (submitRes.error) {
      console.warn(`submit_round warning: ${submitRes.error.message}`)
    }
  } catch (error) {
    console.warn('submit_round warning')
  }
}

function buildRoster(profile: { id: string; email: string; first_name: string; last_name: string }, seedUsers: SeedUser[]) {
  return [
    {
      id: profile.id,
      email: profile.email,
      first_name: profile.first_name || 'Admin',
      last_name: profile.last_name || 'Owner',
    },
    ...seedUsers,
  ]
}

function buildFlightMap(roster: Array<{ id: string }>) {
  const map = new Map<string, string>()
  roster.forEach((player, idx) => {
    let flight = 'Flight C'
    if (idx < 38) flight = 'Flight A'
    else if (idx < 76) flight = 'Flight B'
    map.set(player.id, flight)
  })
  return map
}

function buildTeamName(prefix: string, index: number, members: Array<{ first_name: string; last_name: string }>) {
  if (index === 0) {
    return members
      .map((member) => `${member.first_name} ${member.last_name}`.trim())
      .filter(Boolean)
      .join(' / ')
  }

  return `${prefix} Team ${String(index + 1).padStart(2, '0')}`
}

async function seedScrambleTournament(
  adminSupabase: ReturnType<typeof createAdminClient>,
  owner: { id: string; email: string; first_name: string; last_name: string },
  roster: Array<{ id: string; first_name: string; last_name: string }>
) {
  const tournament = await createTournament(
    adminSupabase,
    owner.id,
    SCRAMBLE_NAME,
    'scramble',
    'Seeded 114-player scramble tournament for leaderboard QA. The admin user is auto-seeded onto a live team and two standby users remain unscored.'
  )

  await addPlayersToTournament(adminSupabase, tournament.id, owner.id, roster)

  const flightMap = buildFlightMap(roster)
  await tryApplyFlights(adminSupabase, tournament.id, flightMap)

  const ownerTeam = roster.slice(0, 4)
  const standbyIds = new Set([roster[8]?.id, roster[9]?.id].filter(Boolean) as string[])
  const remainingPlayers = roster.slice(4).filter((player) => !standbyIds.has(player.id))
  const seededTeams = [ownerTeam, ...chunk(remainingPlayers, 4).filter((team) => team.length === 4)]

  for (let i = 0; i < seededTeams.length; i += 1) {
    const teamMembers = seededTeams[i]
    const scoringUser = teamMembers[0]
    const team = await createTournamentTeam({
      adminSupabase,
      tournamentId: tournament.id,
      ownerId: owner.id,
      name: buildTeamName('Scramble', i, teamMembers),
      captainUserId: scoringUser.id,
      members: teamMembers,
    })

    const flightName = flightMap.get(teamMembers[0].id) ?? 'Flight A'
    const relative = scrambleRelativeForTeam(i, flightName)
    const scores = buildScoresFromRelative(relative)

    if (i === 0) continue

    await createRoundForTeam({
      adminSupabase,
      tournamentId: tournament.id,
      ownerId: owner.id,
      scoringUserId: scoringUser.id,
      teamId: team.id,
      playerCount: teamMembers.length,
      scoreArray: scores,
    })
  }

  return tournament
}

async function seedIronmanTournament(
  adminSupabase: ReturnType<typeof createAdminClient>,
  owner: { id: string; email: string; first_name: string; last_name: string },
  roster: Array<{ id: string; first_name: string; last_name: string }>
) {
  const tournament = await createTournament(
    adminSupabase,
    owner.id,
    IRONMAN_NAME,
    'ironman_team_scramble',
    'Seeded 114-player Ironman tournament for leaderboard QA. The admin team, paired opponent team, and all team-vs-team pairings are created automatically.'
  )

  await addPlayersToTournament(adminSupabase, tournament.id, owner.id, roster)

  const flightMap = buildFlightMap(roster)
  if (roster[0]) flightMap.set(roster[0].id, 'Flight A')
  if (roster[1]) flightMap.set(roster[1].id, 'Flight A')
  if (roster[2]) flightMap.set(roster[2].id, 'Flight A')
  if (roster[3]) flightMap.set(roster[3].id, 'Flight A')
  if (roster[4]) flightMap.set(roster[4].id, 'Flight B')
  if (roster[5]) flightMap.set(roster[5].id, 'Flight B')
  if (roster[6]) flightMap.set(roster[6].id, 'Flight B')
  if (roster[7]) flightMap.set(roster[7].id, 'Flight B')

  await tryApplyFlights(adminSupabase, tournament.id, flightMap)

  const ownerTeamMembers = roster.slice(0, 4)
  const opponentTeamMembers = roster.slice(4, 8)
  const standbyIds = new Set([roster[8]?.id, roster[9]?.id].filter(Boolean) as string[])
  const remainingPlayers = roster.slice(8).filter((player) => !standbyIds.has(player.id))
  const remainingTeams = chunk(remainingPlayers, 4).filter((team) => team.length === 4)
  const allTeams = [ownerTeamMembers, opponentTeamMembers, ...remainingTeams]

  for (let pairIndex = 0; pairIndex * 2 + 1 < allTeams.length; pairIndex += 1) {
    const teamAMembers = allTeams[pairIndex * 2]
    const teamBMembers = allTeams[pairIndex * 2 + 1]
    const teamAScoringUser = teamAMembers[0]
    const teamBScoringUser = teamBMembers[0]

    const teamA = await createTournamentTeam({
      adminSupabase,
      tournamentId: tournament.id,
      ownerId: owner.id,
      name: buildTeamName('Ironman', pairIndex * 2, teamAMembers),
      captainUserId: teamAScoringUser.id,
      members: teamAMembers,
    })

    const teamB = await createTournamentTeam({
      adminSupabase,
      tournamentId: tournament.id,
      ownerId: owner.id,
      name: buildTeamName('Ironman', pairIndex * 2 + 1, teamBMembers),
      captainUserId: teamBScoringUser.id,
      members: teamBMembers,
    })

    const pairing = await createTournamentPairing<{ id: string }>({
      adminSupabase,
      tournamentId: tournament.id,
      ownerId: owner.id,
      teamAId: teamA.id,
      teamBId: teamB.id,
    })

    const flightName = flightMap.get(teamAMembers[0].id) ?? 'Flight A'
    const [teamARelative, teamBRelative] = ironmanPairRelative(pairIndex, flightName)
    const teamAScores = buildScoresFromRelative(teamARelative)
    const teamBScores = buildScoresFromRelative(teamBRelative)

    if (pairIndex === 0) continue

    await createRoundForTeam({
      adminSupabase,
      tournamentId: tournament.id,
      ownerId: owner.id,
      scoringUserId: teamAScoringUser.id,
      teamId: teamA.id,
      pairingId: pairing.id,
      playerCount: teamAMembers.length,
      scoreArray: teamAScores,
      opponentScoreArray: teamBScores,
    })

    await createRoundForTeam({
      adminSupabase,
      tournamentId: tournament.id,
      ownerId: owner.id,
      scoringUserId: teamBScoringUser.id,
      teamId: teamB.id,
      pairingId: pairing.id,
      playerCount: teamBMembers.length,
      scoreArray: teamBScores,
      opponentScoreArray: teamAScores,
    })
  }

  return tournament
}

export async function createTestTournamentsAction() {
  const { profile } = await requireAdminUser()
  const adminSupabase = createAdminClient()

  await cleanupOldSeedTournaments(adminSupabase, profile.id)
  const seedUsers = await ensureSeedUsers(adminSupabase)
  const roster = buildRoster(profile, seedUsers)

  await seedScrambleTournament(adminSupabase, profile, roster)
  await seedIronmanTournament(adminSupabase, profile, roster)

  revalidatePath('/dashboard')
  revalidatePath('/tournaments')
  redirect('/tournaments')
}
