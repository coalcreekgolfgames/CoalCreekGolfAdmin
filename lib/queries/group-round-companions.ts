import { createClient } from '@/lib/supabase/server'

export type GroupRoundParticipantCompanionAccessRow = {
  round_id: string
  created_by_user_id: string
  scoring_user_id?: string | null
  round_date?: string | null
  course_name?: string | null
  status: string
  round_participant_id: string
  user_id: string
  guest_profile_id?: string | null
  display_name: string
  participant_order?: number | null
  is_scorer: boolean
  companion_id?: string | null
  wants_score_entry: boolean
  wants_stats_entry: boolean
  watch_only: boolean
  companion_created_at?: string | null
  companion_updated_at?: string | null
}

export type GroupRoundParticipantCompanionModeRow = {
  id: string
  round_id: string
  round_participant_id: string
  user_id: string
  wants_score_entry: boolean
  wants_stats_entry: boolean
  watch_only: boolean
  created_at: string
  updated_at: string
}

export type GroupRoundParticipantCrossCardScoreRow = {
  id: string
  companion_id: string
  round_id: string
  round_participant_id: string
  user_id: string
  hole_number: number
  strokes: number
  official_strokes?: number | null
  official_score_source?: string | null
  score_delta?: number | null
  notes?: string | null
  created_at: string
  updated_at: string
}

export type GroupRoundParticipantHoleStatsRow = {
  id: string
  companion_id: string
  round_id: string
  round_participant_id: string
  user_id: string
  hole_number: number
  fairway_hit?: boolean | null
  green_in_regulation?: boolean | null
  putts?: number | null
  penalties?: number | null
  sand_shots?: number | null
  up_and_down_attempted?: boolean | null
  up_and_down_success?: boolean | null
  stat_json: Record<string, any>
  created_at: string
  updated_at: string
}

export type GroupRoundParticipantScoreMismatchReviewRow = {
  cross_card_score_id: string
  companion_id: string
  round_id: string
  round_participant_id: string
  user_id: string
  display_name: string
  participant_order?: number | null
  hole_number: number
  official_strokes?: number | null
  participant_strokes: number
  official_score_source?: 'standard' | 'bingo_bango_bongo' | 'skins' | string | null
  official_score_record_id?: string | null
  round_game_id?: string | null
  score_delta?: number | null
  mismatch_exists: boolean
  resolution_id?: string | null
  review_status: 'no_mismatch' | 'mismatch_exists' | 'reviewed' | 'corrected' | 'accepted_as_official'
  resolution_status?: 'reviewed' | 'corrected' | 'accepted_as_official' | null
  official_strokes_at_review?: number | null
  participant_strokes_at_review?: number | null
  corrected_strokes?: number | null
  reviewed_by_user_id?: string | null
  resolution_notes?: string | null
  resolution_created_at?: string | null
  resolution_updated_at?: string | null
  participant_notes?: string | null
  participant_score_created_at: string
  participant_score_updated_at: string
}

export type GroupRoundParticipantScoreMismatchResolutionRow = {
  id: string
  round_id: string
  round_participant_id: string
  user_id: string
  hole_number: number
  resolution_status: 'reviewed' | 'corrected' | 'accepted_as_official'
  official_strokes_at_review?: number | null
  participant_strokes_at_review?: number | null
  corrected_strokes?: number | null
  reviewed_by_user_id: string
  notes?: string | null
  created_at: string
  updated_at: string
}

export type UpsertGroupRoundCompanionModeInput = {
  userId: string
  roundId: string
  roundParticipantId: string
  wantsScoreEntry: boolean
  wantsStatsEntry: boolean
}

export type UpsertGroupRoundCrossCardScoreInput = {
  companionId: string
  roundId: string
  roundParticipantId: string
  userId: string
  holeNumber: number
  strokes: number
  notes?: string | null
}

export type UpsertGroupRoundHoleStatsInput = {
  companionId: string
  roundId: string
  roundParticipantId: string
  userId: string
  holeNumber: number
  fairwayHit?: boolean | null
  greenInRegulation?: boolean | null
  putts?: number | null
  penalties?: number | null
  sandShots?: number | null
  upAndDownAttempted?: boolean | null
  upAndDownSuccess?: boolean | null
  statJson?: Record<string, any>
}

export type ResolveGroupRoundParticipantScoreMismatchInput = {
  roundId: string
  roundParticipantId: string
  holeNumber: number
  resolutionStatus: 'reviewed' | 'corrected' | 'accepted_as_official'
  correctedStrokes?: number | null
  notes?: string | null
  applyOfficialCorrection?: boolean
}

export async function getGroupRoundParticipantCompanionAccess(userId: string, roundId: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('v_group_round_participant_companion_access')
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
      companion_id,
      wants_score_entry,
      wants_stats_entry,
      watch_only,
      companion_created_at,
      companion_updated_at
    `)
    .eq('round_id', roundId)
    .eq('user_id', userId)
    .maybeSingle()

  if (error) throw error
  return data as GroupRoundParticipantCompanionAccessRow | null
}

export async function upsertGroupRoundParticipantCompanionMode(input: UpsertGroupRoundCompanionModeInput) {
  const supabase = await createClient()
  const watchOnly = !input.wantsScoreEntry && !input.wantsStatsEntry

  const { data, error } = await supabase
    .from('round_participant_companions')
    .upsert(
      {
        round_id: input.roundId,
        round_participant_id: input.roundParticipantId,
        user_id: input.userId,
        wants_score_entry: input.wantsScoreEntry,
        wants_stats_entry: input.wantsStatsEntry,
        watch_only: watchOnly,
      },
      { onConflict: 'round_id,user_id' },
    )
    .select(`
      id,
      round_id,
      round_participant_id,
      user_id,
      wants_score_entry,
      wants_stats_entry,
      watch_only,
      created_at,
      updated_at
    `)
    .single()

  if (error) throw error
  return data as GroupRoundParticipantCompanionModeRow
}

export async function getGroupRoundParticipantCrossCardScores(userId: string, roundId: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('v_group_round_participant_cross_card_scores')
    .select(`
      id,
      companion_id,
      round_id,
      round_participant_id,
      user_id,
      hole_number,
      strokes,
      official_strokes,
      official_score_source,
      score_delta,
      notes,
      created_at,
      updated_at
    `)
    .eq('round_id', roundId)
    .eq('user_id', userId)
    .order('hole_number', { ascending: true })

  if (error) throw error
  return (data ?? []) as GroupRoundParticipantCrossCardScoreRow[]
}

export async function upsertGroupRoundParticipantCrossCardScore(input: UpsertGroupRoundCrossCardScoreInput) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('round_participant_cross_card_scores')
    .upsert(
      {
        companion_id: input.companionId,
        round_id: input.roundId,
        round_participant_id: input.roundParticipantId,
        user_id: input.userId,
        hole_number: input.holeNumber,
        strokes: input.strokes,
        notes: input.notes ?? null,
      },
      { onConflict: 'companion_id,hole_number' },
    )
    .select(`
      id,
      companion_id,
      round_id,
      round_participant_id,
      user_id,
      hole_number,
      strokes,
      notes,
      created_at,
      updated_at
    `)
    .single()

  if (error) throw error
  return data
}

export async function getGroupRoundParticipantHoleStats(userId: string, roundId: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('v_group_round_participant_hole_stats')
    .select(`
      id,
      companion_id,
      round_id,
      round_participant_id,
      user_id,
      hole_number,
      fairway_hit,
      green_in_regulation,
      putts,
      penalties,
      sand_shots,
      up_and_down_attempted,
      up_and_down_success,
      stat_json,
      created_at,
      updated_at
    `)
    .eq('round_id', roundId)
    .eq('user_id', userId)
    .order('hole_number', { ascending: true })

  if (error) throw error
  return (data ?? []) as GroupRoundParticipantHoleStatsRow[]
}

export async function upsertGroupRoundParticipantHoleStats(input: UpsertGroupRoundHoleStatsInput) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('round_participant_hole_stats')
    .upsert(
      {
        companion_id: input.companionId,
        round_id: input.roundId,
        round_participant_id: input.roundParticipantId,
        user_id: input.userId,
        hole_number: input.holeNumber,
        fairway_hit: input.fairwayHit ?? null,
        green_in_regulation: input.greenInRegulation ?? null,
        putts: input.putts ?? null,
        penalties: input.penalties ?? null,
        sand_shots: input.sandShots ?? null,
        up_and_down_attempted: input.upAndDownAttempted ?? null,
        up_and_down_success: input.upAndDownSuccess ?? null,
        stat_json: input.statJson ?? {},
      },
      { onConflict: 'companion_id,hole_number' },
    )
    .select(`
      id,
      companion_id,
      round_id,
      round_participant_id,
      user_id,
      hole_number,
      fairway_hit,
      green_in_regulation,
      putts,
      penalties,
      sand_shots,
      up_and_down_attempted,
      up_and_down_success,
      stat_json,
      created_at,
      updated_at
    `)
    .single()

  if (error) throw error
  return data as GroupRoundParticipantHoleStatsRow
}

export async function getGroupRoundParticipantScoreMismatchReview(roundId: string) {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('v_group_round_participant_score_mismatch_review')
    .select(`
      cross_card_score_id,
      companion_id,
      round_id,
      round_participant_id,
      user_id,
      display_name,
      participant_order,
      hole_number,
      official_strokes,
      participant_strokes,
      official_score_source,
      official_score_record_id,
      round_game_id,
      score_delta,
      mismatch_exists,
      resolution_id,
      review_status,
      resolution_status,
      official_strokes_at_review,
      participant_strokes_at_review,
      corrected_strokes,
      reviewed_by_user_id,
      resolution_notes,
      resolution_created_at,
      resolution_updated_at,
      participant_notes,
      participant_score_created_at,
      participant_score_updated_at
    `)
    .eq('round_id', roundId)
    .order('participant_order', { ascending: true, nullsFirst: false })
    .order('hole_number', { ascending: true })

  if (error) throw error
  return (data ?? []) as GroupRoundParticipantScoreMismatchReviewRow[]
}

export async function getGroupRoundParticipantUnresolvedScoreMismatches(roundId: string) {
  const rows = await getGroupRoundParticipantScoreMismatchReview(roundId)
  return rows.filter((row) => row.review_status === 'mismatch_exists')
}

export async function resolveGroupRoundParticipantScoreMismatch(
  input: ResolveGroupRoundParticipantScoreMismatchInput,
) {
  const supabase = await createClient()

  const { data, error } = await supabase.rpc('resolve_group_round_participant_score_mismatch', {
    p_round_id: input.roundId,
    p_round_participant_id: input.roundParticipantId,
    p_hole_number: input.holeNumber,
    p_resolution_status: input.resolutionStatus,
    p_corrected_strokes: input.correctedStrokes ?? null,
    p_notes: input.notes ?? null,
    p_apply_official_correction: input.applyOfficialCorrection ?? true,
  })

  if (error) throw error
  return data as GroupRoundParticipantScoreMismatchResolutionRow
}
