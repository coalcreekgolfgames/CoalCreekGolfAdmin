import { createClient } from '@/lib/supabase/server'

export type RoundGameRow = {
  id: string
  round_id: string
  game_type: string
  status: string
  created_by_user_id: string
  name?: string | null
  buy_in_amount?: number | null
  buy_in_cents?: number | null
  skins_putt_off_winner_participant_id?: string | null
  skins_putt_off_awarded_skin_count?: number | null
  skins_putt_off_resolved_at?: string | null
  config_json?: Record<string, any> | null
  created_at?: string | null
  updated_at?: string | null
}

export type RegularRoundBackendHistoryRow = {
  round_id: string
  created_by_user_id: string
  scoring_user_id?: string | null
  round_mode: string
  status: string
  round_date?: string | null
  course_name?: string | null
  player_count?: number | null
  submitted_at?: string | null
  updated_at?: string | null
  exists_in_backend: boolean
  backend_player_count: number
  backend_hole_score_count: number
  backend_scored_hole_count: number
  backend_gross_total: number
  backend_game_count: number
  backend_game_types: string[]
}

export type StandardRoundLiveBoardRow = {
  round_id: string
  created_by_user_id: string
  scoring_user_id?: string | null
  round_date?: string | null
  course_name?: string | null
  status: string
  round_participant_id: string
  user_id?: string | null
  guest_profile_id?: string | null
  display_name: string
  participant_order?: number | null
  is_scorer: boolean
  holes_completed: number
  gross_total: number
  standing_rank: number
}

export type StandardRoundHoleHistoryRow = {
  round_id: string
  created_by_user_id: string
  scoring_user_id?: string | null
  round_date?: string | null
  course_name?: string | null
  status: string
  round_participant_id: string
  user_id?: string | null
  guest_profile_id?: string | null
  display_name: string
  participant_order?: number | null
  is_scorer: boolean
  hole_number?: number | null
  strokes?: number | null
}

export type RoundGameParticipantRow = {
  round_game_participant_id: string
  round_game_id?: string
  round_id?: string
  status?: string
  created_by_user_id?: string
  name?: string | null
  buy_in_cents?: number | null
  participant_id: string
  user_id?: string | null
  display_name: string
  seat_order?: number | null
  is_active: boolean
  bingo_count: number
  bango_count: number
  bongo_count: number
  total_bbb_points: number
  stroke_total: number
  standing_rank: number
}

export type RoundBbbHoleScoreSummary = {
  participant_id: string
  user_id?: string | null
  display_name: string
  seat_order?: number | null
  score: number | null
}

export type RoundBbbHoleSummary = {
  round_game_bbb_hole_id: string
  hole_number: number
  bingo_winner_participant_id?: string | null
  bingo_winner_display_name?: string | null
  bango_winner_participant_id?: string | null
  bango_winner_display_name?: string | null
  bongo_winner_participant_id?: string | null
  bongo_winner_display_name?: string | null
  scores: RoundBbbHoleScoreSummary[]
}

export type RoundBbbHistorySummary = {
  round_id: string
  round_game_id: string
  status: string
  created_by_user_id: string
  name?: string | null
  buy_in_cents?: number | null
  standings: RoundGameParticipantRow[]
  holes: RoundBbbHoleSummary[]
}

export type RoundSkinsStandingRow = {
  round_game_participant_id: string
  participant_id: string
  user_id?: string | null
  display_name: string
  seat_order?: string | number | null
  is_active: boolean
  skins_won: number
  total_skin_count_won: number
  gross_total: number
  active_player_count: number
  total_pot_cents: number
  total_awarded_skin_count: number
  unresolved_final_carryover_skin_count: number
  skins_putt_off_winner_participant_id?: string | null
  skins_putt_off_winner_display_name?: string | null
  skins_putt_off_awarded_skin_count?: number | null
  skins_putt_off_resolved_at?: string | null
  per_skin_value_cents?: number | null
  player_winnings_cents?: number | null
  standing_rank: number
}

export type RoundSkinsHoleScoreSummary = {
  participant_id: string
  user_id?: string | null
  display_name: string
  seat_order?: number | null
  score: number | null
}

export type RoundSkinsHoleSummary = {
  round_game_skins_hole_id: string
  hole_number: number
  winner_participant_id?: string | null
  winner_display_name?: string | null
  winning_score?: number | null
  is_push: boolean
  carryover_skin_count: number
  awarded_skin_count: number
  scores: RoundSkinsHoleScoreSummary[]
}

export type RoundSkinsHistorySummary = {
  round_id: string
  round_game_id: string
  status: string
  created_by_user_id: string
  name?: string | null
  buy_in_cents?: number | null
  active_player_count: number
  total_pot_cents: number
  total_awarded_skin_count: number
  unresolved_final_carryover_skin_count: number
  skins_putt_off_winner_participant_id?: string | null
  skins_putt_off_winner_display_name?: string | null
  skins_putt_off_awarded_skin_count?: number | null
  skins_putt_off_resolved_at?: string | null
  per_skin_value_cents?: number | null
  player_winnings_cents?: number | null
  standings: RoundSkinsStandingRow[]
  holes: RoundSkinsHoleSummary[]
}

type RoundBbbLiveStandingViewRow = {
  round_game_id: string
  round_id: string
  status: string
  created_by_user_id: string
  name?: string | null
  buy_in_amount?: number | null
  buy_in_cents?: number | null
  config_json?: Record<string, any> | null
  round_game_participant_id: string
  participant_id: string
  user_id?: string | null
  display_name: string
  seat_order?: number | null
  is_active: boolean
  bingo_count?: number | null
  bango_count?: number | null
  bongo_count?: number | null
  total_bbb_points?: number | null
  stroke_total?: number | null
  standing_rank?: number | null
}

type RoundBbbHoleHistoryViewRow = {
  round_id: string
  round_game_id: string
  status: string
  created_by_user_id: string
  name?: string | null
  round_game_bbb_hole_id: string
  hole_number: number
  bingo_winner_participant_id?: string | null
  bango_winner_participant_id?: string | null
  bongo_winner_participant_id?: string | null
  bingo_winner_display_name?: string | null
  bango_winner_display_name?: string | null
  bongo_winner_display_name?: string | null
  participant_id?: string | null
  user_id?: string | null
  participant_display_name?: string | null
  seat_order?: number | null
  score?: number | null
  buy_in_cents?: number | null
}

type RoundSkinsLiveStandingViewRow = {
  round_game_id: string
  round_id: string
  status: string
  created_by_user_id: string
  name?: string | null
  buy_in_amount?: number | null
  buy_in_cents?: number | null
  skins_putt_off_winner_participant_id?: string | null
  skins_putt_off_awarded_skin_count?: number | null
  skins_putt_off_resolved_at?: string | null
  config_json?: Record<string, any> | null
  round_game_participant_id: string
  participant_id: string
  user_id?: string | null
  display_name: string
  seat_order?: number | null
  is_active: boolean
  skins_won?: number | null
  total_skin_count_won?: number | null
  gross_total?: number | null
  active_player_count?: number | null
  total_pot_cents?: number | null
  total_awarded_skin_count?: number | null
  unresolved_final_carryover_skin_count?: number | null
  skins_putt_off_winner_display_name?: string | null
  per_skin_value_cents?: number | string | null
  player_winnings_cents?: number | string | null
  standing_rank?: number | null
}

type RoundSkinsHoleHistoryViewRow = {
  round_id: string
  round_game_id: string
  status: string
  created_by_user_id: string
  name?: string | null
  round_game_skins_hole_id: string
  hole_number: number
  winner_participant_id?: string | null
  winner_display_name?: string | null
  winning_score?: number | null
  is_push: boolean
  carryover_skin_count?: number | null
  awarded_skin_count?: number | null
  participant_id?: string | null
  user_id?: string | null
  participant_display_name?: string | null
  seat_order?: number | null
  score?: number | null
}

function normalizeStandingRow(row: RoundBbbLiveStandingViewRow): RoundGameParticipantRow {
  return {
    round_game_participant_id: row.round_game_participant_id,
    round_game_id: row.round_game_id,
    round_id: row.round_id,
    status: row.status,
    created_by_user_id: row.created_by_user_id,
    name: row.name ?? null,
    buy_in_cents:
      row.buy_in_cents === null || row.buy_in_cents === undefined
        ? null
        : Number(row.buy_in_cents),
    participant_id: row.participant_id,
    user_id: row.user_id ?? null,
    display_name: row.display_name,
    seat_order: row.seat_order ?? null,
    is_active: row.is_active === true,
    bingo_count: Number(row.bingo_count ?? 0),
    bango_count: Number(row.bango_count ?? 0),
    bongo_count: Number(row.bongo_count ?? 0),
    total_bbb_points: Number(row.total_bbb_points ?? 0),
    stroke_total: Number(row.stroke_total ?? 0),
    standing_rank: Number(row.standing_rank ?? 0),
  }
}

function normalizeSkinsStandingRow(row: RoundSkinsLiveStandingViewRow): RoundSkinsStandingRow {
  return {
    round_game_participant_id: row.round_game_participant_id,
    participant_id: row.participant_id,
    user_id: row.user_id ?? null,
    display_name: row.display_name,
    seat_order: row.seat_order ?? null,
    is_active: row.is_active === true,
    skins_won: Number(row.skins_won ?? 0),
    total_skin_count_won: Number(row.total_skin_count_won ?? 0),
    gross_total: Number(row.gross_total ?? 0),
    active_player_count: Number(row.active_player_count ?? 0),
    total_pot_cents: Number(row.total_pot_cents ?? 0),
    total_awarded_skin_count: Number(row.total_awarded_skin_count ?? 0),
    unresolved_final_carryover_skin_count: Number(row.unresolved_final_carryover_skin_count ?? 0),
    skins_putt_off_winner_participant_id: row.skins_putt_off_winner_participant_id ?? null,
    skins_putt_off_winner_display_name: row.skins_putt_off_winner_display_name ?? null,
    skins_putt_off_awarded_skin_count:
      row.skins_putt_off_awarded_skin_count === null || row.skins_putt_off_awarded_skin_count === undefined
        ? null
        : Number(row.skins_putt_off_awarded_skin_count),
    skins_putt_off_resolved_at: row.skins_putt_off_resolved_at ?? null,
    per_skin_value_cents:
      row.per_skin_value_cents === null || row.per_skin_value_cents === undefined
        ? null
        : Number(row.per_skin_value_cents),
    player_winnings_cents:
      row.player_winnings_cents === null || row.player_winnings_cents === undefined
        ? null
        : Number(row.player_winnings_cents),
    standing_rank: Number(row.standing_rank ?? 0),
  }
}

async function getOwnedRegularRound(ownerUserId: string, roundId: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('rounds')
    .select('id, created_by_user_id, round_mode, status')
    .eq('id', roundId)
    .eq('created_by_user_id', ownerUserId)
    .neq('round_mode', 'tournament')
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error('Regular round not found.')
  return data
}

export async function getOwnedRoundGames(ownerUserId: string, roundId: string) {
  await getOwnedRegularRound(ownerUserId, roundId)
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('round_games')
    .select(`
      id,
      round_id,
      game_type,
      status,
      created_by_user_id,
      name,
      buy_in_amount,
      buy_in_cents,
      skins_putt_off_winner_participant_id,
      skins_putt_off_awarded_skin_count,
      skins_putt_off_resolved_at,
      config_json,
      created_at,
      updated_at
    `)
    .eq('round_id', roundId)
    .order('created_at', { ascending: true })

  if (error) throw error
  return (data ?? []) as RoundGameRow[]
}

export async function getOwnedRegularRoundBackendHistory(ownerUserId: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('v_regular_round_backend_history')
    .select(`
      round_id,
      created_by_user_id,
      scoring_user_id,
      round_mode,
      status,
      round_date,
      course_name,
      player_count,
      submitted_at,
      updated_at,
      exists_in_backend,
      backend_player_count,
      backend_hole_score_count,
      backend_scored_hole_count,
      backend_gross_total,
      backend_game_count,
      backend_game_types
    `)
    .eq('created_by_user_id', ownerUserId)
    .order('round_date', { ascending: false })
    .order('updated_at', { ascending: false })

  if (error) throw error
  return (data ?? []) as RegularRoundBackendHistoryRow[]
}

export async function getOwnedStandardRoundLiveBoard(ownerUserId: string, roundId: string) {
  await getOwnedRegularRound(ownerUserId, roundId)
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('v_standard_round_live_board')
    .select(`
      round_id,
      created_by_user_id,
      scoring_user_id,
      round_date,
      course_name,
      status,
      round_participant_id,
      user_id,
      guest_profile_id,
      display_name,
      participant_order,
      is_scorer,
      holes_completed,
      gross_total,
      standing_rank
    `)
    .eq('round_id', roundId)
    .order('standing_rank', { ascending: true })

  if (error) throw error
  return (data ?? []) as StandardRoundLiveBoardRow[]
}

export async function getOwnedStandardRoundHoleHistory(ownerUserId: string, roundId: string) {
  await getOwnedRegularRound(ownerUserId, roundId)
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('v_standard_round_hole_history')
    .select(`
      round_id,
      created_by_user_id,
      scoring_user_id,
      round_date,
      course_name,
      status,
      round_participant_id,
      user_id,
      guest_profile_id,
      display_name,
      participant_order,
      is_scorer,
      hole_number,
      strokes
    `)
    .eq('round_id', roundId)
    .order('hole_number', { ascending: true, nullsFirst: false })
    .order('participant_order', { ascending: true })

  if (error) throw error
  return (data ?? []) as StandardRoundHoleHistoryRow[]
}

export async function getOwnedRoundBbbLiveStandings(ownerUserId: string, roundId: string) {
  await getOwnedRegularRound(ownerUserId, roundId)
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('v_round_game_bbb_live_standings')
    .select(`
      round_game_id,
      round_id,
      status,
      created_by_user_id,
      name,
      buy_in_amount,
      buy_in_cents,
      config_json,
      round_game_participant_id,
      participant_id,
      user_id,
      display_name,
      seat_order,
      is_active,
      bingo_count,
      bango_count,
      bongo_count,
      total_bbb_points,
      stroke_total,
      standing_rank
    `)
    .eq('round_id', roundId)
    .order('standing_rank', { ascending: true })

  if (error) throw error
  return ((data ?? []) as RoundBbbLiveStandingViewRow[]).map(normalizeStandingRow)
}

export async function getOwnedRoundBbbHistorySummary(
  ownerUserId: string,
  roundId: string,
): Promise<RoundBbbHistorySummary | null> {
  await getOwnedRegularRound(ownerUserId, roundId)
  const supabase = await createClient()

  const [standingsRes, historyRes] = await Promise.all([
    supabase
      .from('v_round_game_bbb_live_standings')
      .select(`
        round_game_id,
        round_id,
        status,
        created_by_user_id,
        name,
        buy_in_amount,
        buy_in_cents,
        config_json,
        round_game_participant_id,
        participant_id,
        user_id,
        display_name,
        seat_order,
        is_active,
        bingo_count,
        bango_count,
        bongo_count,
        total_bbb_points,
        stroke_total,
        standing_rank
      `)
      .eq('round_id', roundId)
      .order('standing_rank', { ascending: true }),
    supabase
      .from('v_round_game_bbb_hole_history')
      .select(`
        round_id,
        round_game_id,
        status,
        created_by_user_id,
        name,
        round_game_bbb_hole_id,
        hole_number,
        bingo_winner_participant_id,
        bango_winner_participant_id,
        bongo_winner_participant_id,
        bingo_winner_display_name,
        bango_winner_display_name,
        bongo_winner_display_name,
        participant_id,
        user_id,
        participant_display_name,
        seat_order,
        score,
        buy_in_cents
      `)
      .eq('round_id', roundId)
      .order('hole_number', { ascending: true })
      .order('seat_order', { ascending: true }),
  ])

  if (standingsRes.error) throw standingsRes.error
  if (historyRes.error) throw historyRes.error

  const standings = ((standingsRes.data ?? []) as RoundBbbLiveStandingViewRow[]).map(normalizeStandingRow)
  const standingRows = (standingsRes.data ?? []) as RoundBbbLiveStandingViewRow[]
  const historyRows = (historyRes.data ?? []) as RoundBbbHoleHistoryViewRow[]

  if (standings.length === 0 && historyRows.length === 0) {
    return null
  }

  const anchorRow = historyRows[0] ?? standingRows[0]
  const standingAnchor = standingRows[0]
  const holesByNumber = new Map<number, RoundBbbHoleSummary>()

  for (const row of historyRows) {
    const existing = holesByNumber.get(row.hole_number) ?? {
      round_game_bbb_hole_id: row.round_game_bbb_hole_id,
      hole_number: row.hole_number,
      bingo_winner_participant_id: row.bingo_winner_participant_id ?? null,
      bingo_winner_display_name: row.bingo_winner_display_name ?? null,
      bango_winner_participant_id: row.bango_winner_participant_id ?? null,
      bango_winner_display_name: row.bango_winner_display_name ?? null,
      bongo_winner_participant_id: row.bongo_winner_participant_id ?? null,
      bongo_winner_display_name: row.bongo_winner_display_name ?? null,
      scores: [],
    }

    if (row.participant_id) {
      existing.scores.push({
        participant_id: row.participant_id,
        user_id: row.user_id ?? null,
        display_name: row.participant_display_name ?? 'Player',
        seat_order: row.seat_order ?? null,
        score: row.score ?? null,
      })
    }

    holesByNumber.set(row.hole_number, existing)
  }

  return {
    round_id: anchorRow?.round_id ?? roundId,
    round_game_id: anchorRow?.round_game_id ?? '',
    status: anchorRow?.status ?? 'active',
    created_by_user_id: anchorRow?.created_by_user_id ?? ownerUserId,
    name: anchorRow?.name ?? null,
    buy_in_cents: standingAnchor?.buy_in_cents ?? historyRows[0]?.buy_in_cents ?? null,
    standings,
    holes: Array.from(holesByNumber.values()).sort((a, b) => a.hole_number - b.hole_number),
  }
}

export async function getOwnedRoundSkinsLiveStandings(ownerUserId: string, roundId: string) {
  await getOwnedRegularRound(ownerUserId, roundId)
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('v_round_game_skins_live_standings')
    .select(`
      round_game_id,
      round_id,
      status,
      created_by_user_id,
      name,
      buy_in_amount,
      buy_in_cents,
      config_json,
      round_game_participant_id,
      participant_id,
      user_id,
      display_name,
      seat_order,
      is_active,
      skins_won,
      total_skin_count_won,
      gross_total,
      active_player_count,
      total_pot_cents,
      total_awarded_skin_count,
      unresolved_final_carryover_skin_count,
      skins_putt_off_winner_participant_id,
      skins_putt_off_winner_display_name,
      skins_putt_off_awarded_skin_count,
      skins_putt_off_resolved_at,
      per_skin_value_cents,
      player_winnings_cents,
      standing_rank
    `)
    .eq('round_id', roundId)
    .order('standing_rank', { ascending: true })

  if (error) throw error
  return ((data ?? []) as RoundSkinsLiveStandingViewRow[]).map(normalizeSkinsStandingRow)
}

export async function getOwnedRoundSkinsHistorySummary(
  ownerUserId: string,
  roundId: string,
): Promise<RoundSkinsHistorySummary | null> {
  await getOwnedRegularRound(ownerUserId, roundId)
  const supabase = await createClient()

  const [standingsRes, historyRes] = await Promise.all([
    supabase
      .from('v_round_game_skins_live_standings')
      .select(`
        round_game_id,
        round_id,
        status,
        created_by_user_id,
        name,
        buy_in_amount,
        buy_in_cents,
        skins_putt_off_winner_participant_id,
        skins_putt_off_winner_display_name,
        skins_putt_off_awarded_skin_count,
        skins_putt_off_resolved_at,
        config_json,
        round_game_participant_id,
        participant_id,
        user_id,
        display_name,
        seat_order,
        is_active,
        skins_won,
        total_skin_count_won,
        gross_total,
        active_player_count,
        total_pot_cents,
        total_awarded_skin_count,
        unresolved_final_carryover_skin_count,
        per_skin_value_cents,
        player_winnings_cents,
        standing_rank
      `)
      .eq('round_id', roundId)
      .order('standing_rank', { ascending: true }),
    supabase
      .from('v_round_game_skins_hole_history')
      .select(`
        round_id,
        round_game_id,
        status,
        created_by_user_id,
        name,
        round_game_skins_hole_id,
        hole_number,
        winner_participant_id,
        winner_display_name,
        winning_score,
        is_push,
        carryover_skin_count,
        awarded_skin_count,
        participant_id,
        user_id,
        participant_display_name,
        seat_order,
        score
      `)
      .eq('round_id', roundId)
      .order('hole_number', { ascending: true })
      .order('seat_order', { ascending: true }),
  ])

  if (standingsRes.error) throw standingsRes.error
  if (historyRes.error) throw historyRes.error

  const standings = ((standingsRes.data ?? []) as RoundSkinsLiveStandingViewRow[]).map(normalizeSkinsStandingRow)
  const standingRows = (standingsRes.data ?? []) as RoundSkinsLiveStandingViewRow[]
  const historyRows = (historyRes.data ?? []) as RoundSkinsHoleHistoryViewRow[]

  if (standings.length === 0 && historyRows.length === 0) {
    return null
  }

  const anchorRow = historyRows[0] ?? standingRows[0]
  const standingAnchor = standingRows[0]
  const holesByNumber = new Map<number, RoundSkinsHoleSummary>()

  for (const row of historyRows) {
    const existing = holesByNumber.get(row.hole_number) ?? {
      round_game_skins_hole_id: row.round_game_skins_hole_id,
      hole_number: row.hole_number,
      winner_participant_id: row.winner_participant_id ?? null,
      winner_display_name: row.winner_display_name ?? null,
      winning_score: row.winning_score ?? null,
      is_push: row.is_push === true,
      carryover_skin_count: Number(row.carryover_skin_count ?? 1),
      awarded_skin_count: Number(row.awarded_skin_count ?? 0),
      scores: [],
    }

    if (row.participant_id) {
      existing.scores.push({
        participant_id: row.participant_id,
        user_id: row.user_id ?? null,
        display_name: row.participant_display_name ?? 'Player',
        seat_order: row.seat_order ?? null,
        score: row.score ?? null,
      })
    }

    holesByNumber.set(row.hole_number, existing)
  }

  return {
    round_id: anchorRow?.round_id ?? roundId,
    round_game_id: anchorRow?.round_game_id ?? '',
    status: anchorRow?.status ?? 'active',
    created_by_user_id: anchorRow?.created_by_user_id ?? ownerUserId,
    name: anchorRow?.name ?? null,
    buy_in_cents: standingAnchor?.buy_in_cents ?? null,
    active_player_count: Number(standingAnchor?.active_player_count ?? 0),
    total_pot_cents: Number(standingAnchor?.total_pot_cents ?? 0),
    total_awarded_skin_count: Number(standingAnchor?.total_awarded_skin_count ?? 0),
    unresolved_final_carryover_skin_count: Number(standingAnchor?.unresolved_final_carryover_skin_count ?? 0),
    skins_putt_off_winner_participant_id: standingAnchor?.skins_putt_off_winner_participant_id ?? null,
    skins_putt_off_winner_display_name: standingAnchor?.skins_putt_off_winner_display_name ?? null,
    skins_putt_off_awarded_skin_count:
      standingAnchor?.skins_putt_off_awarded_skin_count === null || standingAnchor?.skins_putt_off_awarded_skin_count === undefined
        ? null
        : Number(standingAnchor.skins_putt_off_awarded_skin_count),
    skins_putt_off_resolved_at: standingAnchor?.skins_putt_off_resolved_at ?? null,
    per_skin_value_cents:
      standingAnchor?.per_skin_value_cents === null || standingAnchor?.per_skin_value_cents === undefined
        ? null
        : Number(standingAnchor.per_skin_value_cents),
    player_winnings_cents:
      standingAnchor?.player_winnings_cents === null || standingAnchor?.player_winnings_cents === undefined
        ? null
        : Number(standingAnchor.player_winnings_cents),
    standings,
    holes: Array.from(holesByNumber.values()).sort((a, b) => a.hole_number - b.hole_number),
  }
}
