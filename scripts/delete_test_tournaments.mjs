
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
  throw new Error('Set TEST_OWNER_EMAIL or TEST_OWNER_USER_ID before running the cleanup script.')
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
})

const SCRAMBLE_NAME = '[Seed] Scramble QA 114'
const IRONMAN_NAME = '[Seed] Ironman QA 114'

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

async function resolveOwnerId() {
  if (TEST_OWNER_USER_ID) return TEST_OWNER_USER_ID

  const { data, error } = await supabase
    .from('profiles')
    .select('id')
    .eq('email', TEST_OWNER_EMAIL)
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error(`Owner profile not found for ${TEST_OWNER_EMAIL}`)
  return data.id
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

async function main() {
  const ownerId = await resolveOwnerId()

  const { data: tournaments, error } = await supabase
    .from('tournaments')
    .select('id, name')
    .eq('owner_user_id', ownerId)
    .in('name', [SCRAMBLE_NAME, IRONMAN_NAME])

  if (error) throw error
  const tournamentIds = (tournaments ?? []).map((row) => row.id)

  if (tournamentIds.length === 0) {
    console.log('No seed tournaments found.')
    return
  }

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

  console.log('Deleted seed tournaments.')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
