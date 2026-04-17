
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

const PROJECT_ROOT = process.cwd()
loadEnvFile(path.join(PROJECT_ROOT, '.env.local'))

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const TEST_OWNER_EMAIL = process.env.TEST_OWNER_EMAIL
const TEST_OWNER_USER_ID = process.env.TEST_OWNER_USER_ID

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local')
}

if (!TEST_OWNER_EMAIL && !TEST_OWNER_USER_ID) {
  throw new Error('Set TEST_OWNER_EMAIL or TEST_OWNER_USER_ID before running the seed script.')
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
})

const PARS = [4,4,3,5,4,4,3,5,4,4,5,3,4,4,4,3,5,4]
const PAR_TOTAL = PARS.reduce((sum, value) => sum + value, 0)

const SCRAMBLE_NAME = '[Seed] Scramble QA 114'
const IRONMAN_NAME = '[Seed] Ironman QA 114'
const SEED_PASSWORD = 'CoalCreek123!'
const TOTAL_ROSTER = 114
const SEEDED_USERS = TOTAL_ROSTER - 1

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return
  const text = fs.readFileSync(filePath, 'utf8')
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/)
    if (!match) continue
    const key = match[1]
    let value = match[2].trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    if (!(key in process.env)) {
      process.env[key] = value
    }
  }
}

function randomInviteCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase()
}

function todayDate() {
  return new Date().toISOString().slice(0, 10)
}

function nowIso() {
  return new Date().toISOString()
}

function seedEmail(index) {
  return `seed.golf.player${String(index).padStart(3, '0')}@example.com`
}

function specialSeedName(index) {
  const special = {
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

function chunk(items, size) {
  const result = []
  for (let i = 0; i < items.length; i += size) {
    result.push(items.slice(i, i + size))
  }
  return result
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function buildScoresFromRelative(relativeToPar) {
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

function scrambleRelativeForTeam(teamIndex, flightName) {
  const flight = flightName ?? 'Flight A'
  if (flight === 'Flight A') return -5 + (teamIndex % 6)   // -5 .. 0
  if (flight === 'Flight B') return 1 + (teamIndex % 6)    // +1 .. +6
  return 6 + (teamIndex % 7)                               // +6 .. +12
}

function ironmanPairRelative(pairIndex, flightName) {
  const flight = flightName ?? 'Flight A'
  if (flight === 'Flight A') {
    return [-4 + (pairIndex % 4), -1 + (pairIndex % 5)]
  }
  if (flight === 'Flight B') {
    return [2 + (pairIndex % 5), 4 + (pairIndex % 5)]
  }
  return [7 + (pairIndex % 4), 10 + (pairIndex % 4)]
}

function buildFlightMap(roster) {
  const map = new Map()
  roster.forEach((player, idx) => {
    let flight = 'Flight C'
    if (idx < 38) flight = 'Flight A'
    else if (idx < 76) flight = 'Flight B'
    map.set(player.id, flight)
  })
  return map
}

async function resolveOwner() {
  if (TEST_OWNER_USER_ID) {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, first_name, last_name')
      .eq('id', TEST_OWNER_USER_ID)
      .maybeSingle()

    if (error) throw error
    if (!data) throw new Error(`Owner profile not found for TEST_OWNER_USER_ID=${TEST_OWNER_USER_ID}`)
    return data
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, first_name, last_name')
    .eq('email', TEST_OWNER_EMAIL)
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error(`Owner profile not found for TEST_OWNER_EMAIL=${TEST_OWNER_EMAIL}`)
  return data
}

async function listAllUsers() {
  const users = []
  let page = 1
  const perPage = 200

  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage })
    if (error) throw error
    const batch = data?.users ?? []
    users.push(...batch)
    if (batch.length < perPage) break
    page += 1
  }

  return users
}

async function ensureSeedUsers() {
  const existingUsers = await listAllUsers()
  const usersByEmail = new Map(
    existingUsers
      .filter((user) => user.email)
      .map((user) => [String(user.email).toLowerCase(), user])
  )

  const result = []

  for (let i = 1; i <= SEEDED_USERS; i += 1) {
    const email = seedEmail(i).toLowerCase()
    const [firstName, lastName] = specialSeedName(i)

    let authUser = usersByEmail.get(email)
    if (!authUser) {
      const createRes = await supabase.auth.admin.createUser({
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

    const profileRow = {
      id: authUser.id,
      email,
      first_name: firstName,
      last_name: lastName,
      is_active: true,
    }

    const { error: profileError } = await supabase
      .from('profiles')
      .upsert(profileRow, { onConflict: 'id' })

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

async function safeDelete(tableName, column, values) {
  if (!values || values.length === 0) return
  const { error } = await supabase
    .from(tableName)
    .delete()
    .in(column, values)

  if (error) {
    console.warn(`Warning: could not delete from ${tableName}: ${error.message}`)
  }
}

async function cleanupOldSeedTournaments(ownerId) {
  const { data: tournaments, error } = await supabase
    .from('tournaments')
    .select('id, name')
    .eq('owner_user_id', ownerId)
    .in('name', [SCRAMBLE_NAME, IRONMAN_NAME])

  if (error) throw error
  const tournamentIds = (tournaments ?? []).map((row) => row.id)
  if (tournamentIds.length === 0) return

  const { data: rounds, error: roundsLookupError } = await supabase
    .from('rounds')
    .select('id')
    .in('tournament_id', tournamentIds)

  if (roundsLookupError) throw roundsLookupError
  const roundIds = (rounds ?? []).map((row) => row.id)

  await safeDelete('hole_scores', 'round_id', roundIds)
  await safeDelete('round_players', 'round_id', roundIds)
  await safeDelete('round_participants', 'round_id', roundIds)
  await safeDelete('round_yardage_answers', 'round_id', roundIds)
  await safeDelete('round_yardage_stats', 'round_id', roundIds)
  await safeDelete('rounds', 'id', roundIds)
  await safeDelete('tournament_players', 'tournament_id', tournamentIds)
  await safeDelete('tournaments', 'id', tournamentIds)
}

async function createTournament(ownerId, name, formatType, description) {
  const payload = {
    owner_user_id: ownerId,
    name,
    description,
    invite_code: randomInviteCode(),
    start_date: todayDate(),
    end_date: todayDate(),
    status: 'active',
    confirmation_rule: formatType === 'ironman_team_scramble' ? 'all_players' : 'all_players',
    event_category: 'standard_tournament',
    format_type: formatType,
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

  const { data, error } = await supabase
    .from('tournaments')
    .insert(payload)
    .select('id, name, format_type')
    .single()

  if (error) throw error
  return data
}

async function addPlayersToTournament(tournamentId, ownerId, roster) {
  const rows = roster.map((player, idx) => ({
    tournament_id: tournamentId,
    user_id: player.id,
    added_by_user_id: ownerId,
    is_active: true,
    joined_at: new Date(Date.now() + idx * 1000).toISOString(),
  }))

  const { error } = await supabase
    .from('tournament_players')
    .insert(rows)

  if (error) throw error
}

async function tryApplyFlights(tournamentId, flightAssignments) {
  for (const [userId, flightName] of flightAssignments.entries()) {
    const { error } = await supabase
      .from('tournament_players')
      .update({ flight_name: flightName })
      .eq('tournament_id', tournamentId)
      .eq('user_id', userId)

    if (error) {
      console.warn(`Warning: could not assign flight_name on tournament_players: ${error.message}`)
      return
    }
  }
}

async function createRoundForPlayer({
  tournamentId,
  ownerId,
  userId,
  scoreArray,
  opponentScoreArray,
}) {
  const total = scoreArray.reduce((sum, value) => sum + value, 0)

  const { data: round, error: roundError } = await supabase
    .from('rounds')
    .insert({
      tournament_id: tournamentId,
      course_name: 'Coal Creek',
      round_date: todayDate(),
      created_by_user_id: ownerId,
      scoring_user_id: userId,
      round_mode: 'tournament',
      player_count: 1,
      status: 'draft',
    })
    .select('id')
    .single()

  if (roundError) throw roundError

  const { error: roundPlayersError } = await supabase
    .from('round_players')
    .insert({
      round_id: round.id,
      user_id: userId,
      player_order: 1,
      is_scorer: true,
      gross_total: total,
    })

  if (roundPlayersError) {
    console.warn(`Warning: round_players insert without gross_total fallback may be needed: ${roundPlayersError.message}`)
    const fallback = await supabase
      .from('round_players')
      .insert({
        round_id: round.id,
        user_id: userId,
        player_order: 1,
        is_scorer: true,
      })
    if (fallback.error) throw fallback.error
  }

  const holeRows = scoreArray.map((strokes, idx) => ({
    round_id: round.id,
    user_id: userId,
    hole_number: idx + 1,
    strokes,
    updated_at: nowIso(),
  }))

  const { error: holeScoresError } = await supabase
    .from('hole_scores')
    .insert(holeRows)

  if (holeScoresError) throw holeScoresError

  if (Array.isArray(opponentScoreArray)) {
    const answerRows = opponentScoreArray.map((value, idx) => ({
      round_id: round.id,
      user_id: userId,
      hole_number: idx + 1,
      question_key: 'opponent_score',
      answer_number: value,
      updated_at: nowIso(),
    }))

    const { error: answersError } = await supabase
      .from('round_yardage_answers')
      .insert(answerRows)

    if (answersError) {
      console.warn(`Warning: could not store Ironman opponent scores: ${answersError.message}`)
    }
  }

  const submitRes = await supabase.rpc('submit_round', {
    p_round_id: round.id,
    p_submitted_by: userId,
  })

  if (submitRes.error) {
    console.warn(`Warning: submit_round rpc did not complete for round ${round.id}: ${submitRes.error.message}`)
  }
}

function makeScrambleGroups(scoredPlayers, flightMap) {
  const groups = chunk(scoredPlayers, 4)
  return groups.map((team, teamIndex) => {
    const flightName = flightMap.get(team[0].id) ?? 'Flight A'
    const relative = scrambleRelativeForTeam(teamIndex, flightName)
    const scores = buildScoresFromRelative(relative)
    return {
      team,
      scores,
    }
  })
}

function makeIronmanPairs(scoredPlayers, flightMap) {
  const teams = chunk(scoredPlayers, 4)
  const pairs = chunk(teams, 2)

  return pairs.map((pair, pairIndex) => {
    const [teamA, teamB] = pair
    const flightName = flightMap.get(teamA[0].id) ?? 'Flight A'
    const [relA, relB] = ironmanPairRelative(pairIndex, flightName)
    return {
      teamA,
      teamB,
      scoresA: buildScoresFromRelative(relA),
      scoresB: buildScoresFromRelative(relB),
    }
  })
}

async function main() {
  console.log('Resolving owner...')
  const owner = await resolveOwner()
  console.log(`Owner: ${owner.email ?? owner.id}`)

  console.log('Cleaning old seed tournaments...')
  await cleanupOldSeedTournaments(owner.id)

  console.log('Ensuring seed users...')
  const seededUsers = await ensureSeedUsers()

  const roster = [
    {
      id: owner.id,
      email: owner.email,
      first_name: owner.first_name ?? 'Owner',
      last_name: owner.last_name ?? 'User',
    },
    ...seededUsers,
  ]

  if (roster.length !== TOTAL_ROSTER) {
    throw new Error(`Expected roster of ${TOTAL_ROSTER}, got ${roster.length}`)
  }

  console.log('Creating tournaments...')
  const scramble = await createTournament(
    owner.id,
    SCRAMBLE_NAME,
    'scramble',
    'Seeded scramble test tournament with 114-player roster. Owner group left blank for manual group-round testing. Two standby players have no rounds so foursomes stay clean.'
  )

  const ironman = await createTournament(
    owner.id,
    IRONMAN_NAME,
    'ironman_team_scramble',
    'Seeded Ironman test tournament with 114-player roster. Owner group and paired opponent group are left blank for manual dual-score testing. Two standby players have no rounds so foursomes stay clean.'
  )

  console.log('Adding tournament players...')
  await addPlayersToTournament(scramble.id, owner.id, roster)
  await addPlayersToTournament(ironman.id, owner.id, roster)

  const flightMapScramble = buildFlightMap(roster)
  flightMapScramble.set(owner.id, 'Flight A')
  flightMapScramble.set(seededUsers[0].id, 'Flight A')
  flightMapScramble.set(seededUsers[1].id, 'Flight A')
  flightMapScramble.set(seededUsers[2].id, 'Flight A')
  flightMapScramble.set(seededUsers[3].id, 'Flight C')
  flightMapScramble.set(seededUsers[4].id, 'Flight C')

  const flightMapIronman = buildFlightMap(roster)
  flightMapIronman.set(owner.id, 'Flight A')
  flightMapIronman.set(seededUsers[0].id, 'Flight A')
  flightMapIronman.set(seededUsers[1].id, 'Flight A')
  flightMapIronman.set(seededUsers[2].id, 'Flight A')
  flightMapIronman.set(seededUsers[3].id, 'Flight B')
  flightMapIronman.set(seededUsers[4].id, 'Flight B')
  flightMapIronman.set(seededUsers[5].id, 'Flight B')
  flightMapIronman.set(seededUsers[6].id, 'Flight B')
  flightMapIronman.set(seededUsers[7].id, 'Flight C')
  flightMapIronman.set(seededUsers[8].id, 'Flight C')

  console.log('Applying flights (if supported by schema)...')
  await tryApplyFlights(scramble.id, flightMapScramble)
  await tryApplyFlights(ironman.id, flightMapIronman)

  const scrambleReservedIds = new Set([
    owner.id,
    seededUsers[0].id,
    seededUsers[1].id,
    seededUsers[2].id,
    seededUsers[3].id,
    seededUsers[4].id,
  ])

  const ironmanReservedIds = new Set([
    owner.id,
    seededUsers[0].id,
    seededUsers[1].id,
    seededUsers[2].id,
    seededUsers[3].id,
    seededUsers[4].id,
    seededUsers[5].id,
    seededUsers[6].id,
    seededUsers[7].id,
    seededUsers[8].id,
  ])

  const scrambleScoredPlayers = roster.filter((player) => !scrambleReservedIds.has(player.id))
  const ironmanScoredPlayers = roster.filter((player) => !ironmanReservedIds.has(player.id))

  if (scrambleScoredPlayers.length !== 108) {
    throw new Error(`Expected 108 scored scramble players, got ${scrambleScoredPlayers.length}`)
  }

  if (ironmanScoredPlayers.length !== 104) {
    throw new Error(`Expected 104 scored ironman players, got ${ironmanScoredPlayers.length}`)
  }

  console.log('Creating scramble rounds...')
  const scrambleGroups = makeScrambleGroups(scrambleScoredPlayers, flightMapScramble)
  for (const group of scrambleGroups) {
    for (const player of group.team) {
      await createRoundForPlayer({
        tournamentId: scramble.id,
        ownerId: owner.id,
        userId: player.id,
        scoreArray: group.scores,
      })
    }
  }

  console.log('Creating ironman rounds...')
  const ironmanPairs = makeIronmanPairs(ironmanScoredPlayers, flightMapIronman)
  for (const pair of ironmanPairs) {
    for (const player of pair.teamA) {
      await createRoundForPlayer({
        tournamentId: ironman.id,
        ownerId: owner.id,
        userId: player.id,
        scoreArray: pair.scoresA,
        opponentScoreArray: pair.scoresB,
      })
    }
    for (const player of pair.teamB) {
      await createRoundForPlayer({
        tournamentId: ironman.id,
        ownerId: owner.id,
        userId: player.id,
        scoreArray: pair.scoresB,
        opponentScoreArray: pair.scoresA,
      })
    }
  }

  console.log('')
  console.log('Done.')
  console.log(`Created tournaments:`)
  console.log(`- ${SCRAMBLE_NAME}`)
  console.log(`- ${IRONMAN_NAME}`)
  console.log('')
  console.log('Reserved blank players:')
  console.log('- Scramble blank test group: you + Blank Group One/Two/Three')
  console.log('- Ironman blank group A: you + Blank Group One/Two/Three')
  console.log('- Ironman blank group B: Paired Group One/Two/Three/Four')
  console.log('- Standby users with no rounds: Standby One, Standby Two')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
