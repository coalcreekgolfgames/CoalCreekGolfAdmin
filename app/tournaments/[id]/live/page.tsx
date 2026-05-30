import { notFound } from 'next/navigation'
import { AdminCard } from '@/components/AdminCard'
import { AdminShell } from '@/components/AdminShell'
import { requireAdmin } from '@/lib/auth/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { buildStrokeCompetitionResultSections } from '@/lib/tournamentCompetitionResults'
import { isMatchPlayTournamentFormat, isTeamTournamentFormat } from '@/lib/tournamentFormats'
import {
  getTournamentBirdiePotResults,
  getTournamentControlCenterData,
  getOwnedTournamentById,
  getTournamentLiveLeaderboard,
  getTournamentStablefordHoleTallies,
  getTournamentStablefordStandings,
  type BirdiePotResultPlayerRow,
  type StablefordHoleTallyRow,
  type StablefordStandingsRow,
  type TournamentMatch,
} from '@/lib/queries/admin'

const PARS = [4, 4, 3, 5, 4, 4, 3, 5, 4, 4, 5, 3, 4, 4, 4, 3, 5, 4]
const MATCH_PLAY_STROKE_INDEXES = [9, 11, 5, 15, 7, 3, 17, 13, 1, 6, 2, 10, 16, 14, 4, 12, 18, 8]
const FULL_COURSE_PAR = PARS.reduce((sum, value) => sum + value, 0)
const MATCH_PLAY_HOLE_DEFS = PARS.map((par, index) => ({
  holeNumber: index + 1,
  par,
  strokeIndex: MATCH_PLAY_STROKE_INDEXES[index] ?? null,
}))

type LiveRow = {
  tournament_id: string
  entity_type?: string | null
  entity_id?: string | null
  user_id?: string | null
  team_id?: string | null
  first_name: string | null
  last_name: string | null
  display_name?: string | null
  flight_name: string
  rounds_started: number
  current_total_score: number | null
  last_hole_entered: number | null
  thru_label: string
  leaderboard_status: string
  overall_rank: number
  flight_rank: number
}

type DisplayLiveRow = LiveRow & {
  computed_overall_rank: number
  computed_flight_rank: number
  display_score: string
  display_name_resolved: string
}

type StablefordDisplayRow = StablefordStandingsRow & {
  display_name_resolved: string
}

type TournamentMatchHoleRow = {
  match_id: string
  hole_number: number
  par: number | null
  stroke_index: number | null
  player_a_gross: number | null
  player_b_gross: number | null
}

function fmtCurrency(value: number | null | undefined) {
  const numeric = Number(value ?? 0)
  if (!Number.isFinite(numeric)) return '$0.00'
  return `$${numeric.toFixed(2)}`
}

function resolveBirdiePotDisplayName(row: BirdiePotResultPlayerRow) {
  if (row.display_name?.trim()) return row.display_name.trim()
  return `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim() || 'Unknown Player'
}

function resolveStablefordDisplayName(row: StablefordStandingsRow | StablefordHoleTallyRow) {
  if (row.display_name?.trim()) return row.display_name.trim()
  return `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim() || 'Unknown Player'
}

function StablefordLeaderRow({
  row,
}: {
  row: StablefordDisplayRow
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#E1D9CA] bg-white px-4 py-3">
      <div className="flex items-center gap-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F4F0E7] text-sm font-black text-[#18341D]">
          {row.overall_rank ?? '-'}
        </div>
        <div>
          <div className="font-black text-[#18341D]">{row.display_name_resolved}</div>
          <div className="text-sm text-[#5F655C]">
            Counting rounds: {row.counting_rounds_count ?? 0}
            {typeof row.dropped_rounds_count === 'number' && row.dropped_rounds_count > 0
              ? ` · Dropped rounds: ${row.dropped_rounds_count}`
              : ''}
          </div>
        </div>
      </div>
      <div className="text-right">
        <div className="text-lg font-black text-[#18341D]">{row.stableford_points_total ?? 0} pts</div>
        <div className="text-sm text-[#5F655C]">
          Best counting round: {row.best_counting_round_total ?? '-'}
        </div>
      </div>
    </div>
  )
}

function StablefordHoleTallyRowCard({
  row,
}: {
  row: StablefordHoleTallyRow
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#E1D9CA] bg-white px-4 py-3">
      <div>
        <div className="font-black text-[#18341D]">{resolveStablefordDisplayName(row)}</div>
        <div className="text-sm text-[#5F655C]">Rank {row.overall_rank ?? '-'} · {row.stableford_points_total ?? 0} pts</div>
      </div>
      <div className="text-right">
        <div className="text-sm font-black text-[#18341D]">All Rounds: {row.all_rounds_stroke_total ?? 0}</div>
        <div className="text-sm text-[#5F655C]">Top Counting Rounds: {row.counting_rounds_stroke_total ?? 0}</div>
      </div>
    </div>
  )
}

function parThrough(lastHoleEntered: number | null | undefined) {
  const holeCount = Math.max(0, Math.min(Number(lastHoleEntered ?? 0), PARS.length))
  return PARS.slice(0, holeCount).reduce((sum, value) => sum + value, 0)
}

function formatToPar(value: number | null | undefined) {
  if (value == null || Number.isNaN(value)) return '-'
  if (value === 0) return 'E'
  return value > 0 ? `+${value}` : `${value}`
}

function resolveDisplayName(row: LiveRow, teamFormat: boolean) {
  if (row.display_name?.trim()) return row.display_name.trim()
  if (teamFormat && row.team_id) return `Team ${row.team_id.slice(0, 8)}`
  return `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim() || 'Unknown Player'
}

function sortKeyForRow(row: LiveRow, teamFormat: boolean) {
  if (!teamFormat) {
    return {
      primary: row.overall_rank ?? Number.MAX_SAFE_INTEGER,
      secondary: row.flight_rank ?? Number.MAX_SAFE_INTEGER,
    }
  }

  if (row.current_total_score == null) {
    return {
      primary: Number.MAX_SAFE_INTEGER,
      secondary: Number.MAX_SAFE_INTEGER,
    }
  }

  const isFinal = (row.last_hole_entered ?? 0) >= PARS.length || row.leaderboard_status?.toLowerCase().includes('final')
  const comparisonPar = isFinal ? FULL_COURSE_PAR : parThrough(row.last_hole_entered)

  return {
    primary: row.current_total_score - comparisonPar,
    secondary: row.current_total_score,
  }
}

function normalizeLiveRows(rows: LiveRow[], formatType: string | null | undefined) {
  const teamFormat = isTeamTournamentFormat(formatType)
  const filteredRows = teamFormat
    ? rows.filter((row) => row.entity_type === 'team' || (!!row.team_id && row.entity_type !== 'player'))
    : rows.filter((row) => row.entity_type !== 'team')

  const sortedRows = [...filteredRows].sort((a, b) => {
    const aKey = sortKeyForRow(a, teamFormat)
    const bKey = sortKeyForRow(b, teamFormat)

    if (aKey.primary !== bKey.primary) return aKey.primary - bKey.primary
    if (aKey.secondary !== bKey.secondary) return aKey.secondary - bKey.secondary

    const aName = resolveDisplayName(a, teamFormat)
    const bName = resolveDisplayName(b, teamFormat)
    return aName.localeCompare(bName)
  })

  const flightRankMap = new Map<string, number>()

  return sortedRows.map((row, idx) => {
    const flightKey = row.flight_name || 'Overall'
    const nextFlightRank = (flightRankMap.get(flightKey) ?? 0) + 1
    flightRankMap.set(flightKey, nextFlightRank)

    let displayScore = row.current_total_score === null ? '-' : String(row.current_total_score)
    if (teamFormat) {
      const key = sortKeyForRow(row, true)
      displayScore = key.primary === Number.MAX_SAFE_INTEGER ? '-' : formatToPar(key.primary)
    }

    return {
      ...row,
      computed_overall_rank: idx + 1,
      computed_flight_rank: nextFlightRank,
      display_score: displayScore,
      display_name_resolved: resolveDisplayName(row, teamFormat),
    }
  })
}

function LeaderRow({
  rank,
  name,
  score,
  thru,
  lastHoleEntered,
  status,
}: {
  rank: number
  name: string
  score: string
  thru: string
  lastHoleEntered: string
  status: string
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#E1D9CA] bg-white px-4 py-3">
      <div className="flex items-center gap-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F4F0E7] text-sm font-black text-[#18341D]">
          {rank}
        </div>
        <div>
          <div className="font-black text-[#18341D]">{name}</div>
          <div className="text-sm text-[#5F655C]">{status}</div>
        </div>
      </div>
      <div className="text-right">
        <div className="text-lg font-black text-[#18341D]">{score}</div>
        <div className="text-sm text-[#5F655C]">{thru}</div>
        <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8A857B]">
          Last hole entered: {lastHoleEntered}
        </div>
      </div>
    </div>
  )
}

function FlightSection({
  title,
  rows,
}: {
  title: string
  rows: DisplayLiveRow[]
}) {
  return (
    <AdminCard>
      <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Flight Leaderboard</div>
      <div className="mt-3 text-2xl font-black text-[#18341D]">{title}</div>
      <div className="mt-4 grid gap-3">
        {rows.map((row) => (
          <LeaderRow
            key={`${title}-${row.entity_id ?? row.team_id ?? row.user_id ?? row.display_name_resolved}`}
            rank={row.computed_flight_rank}
            name={row.display_name_resolved}
            score={row.display_score}
            thru={row.thru_label}
            lastHoleEntered={row.last_hole_entered ? String(row.last_hole_entered) : '-'}
            status={row.leaderboard_status}
          />
        ))}
      </div>
    </AdminCard>
  )
}

function StrokeCompetitionResultSectionCard({
  section,
}: {
  section: ReturnType<typeof buildStrokeCompetitionResultSections>[number]
}) {
  return (
    <AdminCard>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Competition</div>
          <div className="mt-2 text-2xl font-black text-[#18341D]">{section.competitionName}</div>
          <div className="mt-2 text-sm leading-6 text-[#5F655C]">
            Stroke Play · {section.handicapMode === 'net' ? 'Net' : 'Gross'} · All 18 Holes
          </div>
        </div>
        <span className="rounded-full bg-[#E5F5E8] px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-[#1E6B34]">Ready</span>
      </div>

      {section.state === 'ready' ? (
        <div className="mt-4 grid gap-3">
          {section.rows.map((row) => (
            <LeaderRow
              key={`${section.competitionId}-${row.rank}-${row.name}`}
              rank={row.rank}
              name={row.name}
              score={String(row.total)}
              thru={row.thruLabel}
              lastHoleEntered={row.lastHoleEntered ? String(row.lastHoleEntered) : '-'}
              status={
                section.handicapMode === 'net'
                  ? `${row.leaderboardStatus} · Gross ${row.grossTotal} · Handicap ${row.adjustedHandicap ?? 0}`
                  : row.leaderboardStatus
              }
            />
          ))}
        </div>
      ) : (
        <div className="mt-4 text-sm leading-6 text-[#5F655C]">{section.message}</div>
      )}
    </AdminCard>
  )
}

function matchPlayerName(match: TournamentMatch, side: 'a' | 'b', roster: any[]) {
  const participantId = side === 'a' ? match.player_a_participant_id : match.player_b_participant_id
  if (!participantId) return side === 'a' ? 'Player A' : 'Player B'
  const player = roster.find((entry: any) => entry.id === participantId) ?? null
  const fallback = side === 'a' ? 'Player A' : 'Player B'
  if (!player) return fallback
  const profile = player.profile ?? null
  const topLevelFullName = `${player.first_name ?? ''} ${player.last_name ?? ''}`.trim()
  const profileFullName = `${profile?.first_name ?? ''} ${profile?.last_name ?? ''}`.trim()
  const emailPrefix = String(player.email ?? profile?.email ?? '')
    .trim()
    .split('@')[0]
    ?.trim()
  const resolvedName =
    player.display_name
    || player.guest_name
    || profile?.display_name
    || profileFullName
    || topLevelFullName
    || emailPrefix
    || fallback
  console.info('[admin-live-match-player-name-debug]', {
    matchId: match.id,
    playerAId: match.player_a_participant_id ?? null,
    playerBId: match.player_b_participant_id ?? null,
    playerAName: side === 'a' ? resolvedName : null,
    playerBName: side === 'b' ? resolvedName : null,
    rawPlayerARow: side === 'a' ? player : null,
    rawPlayerBRow: side === 'b' ? player : null,
  })
  return resolvedName
}

function matchStatusSummary(match: TournamentMatch, roster: any[]) {
  if (match.final_result_label?.trim()) {
    const winnerName =
      match.winner_participant_id === match.player_a_participant_id
        ? matchPlayerName(match, 'a', roster)
        : match.winner_participant_id === match.player_b_participant_id
          ? matchPlayerName(match, 'b', roster)
          : 'Winner'
    return `${winnerName} wins ${match.final_result_label.trim()}`
  }

  const margin = Number(match.current_margin ?? 0)
  const completedHoles = Math.max(0, 18 - Math.max(0, Number(match.holes_remaining ?? 18)))
  if (!margin) {
    return completedHoles > 0 ? `All Square thru ${completedHoles}` : 'All Square'
  }

  const leaderName =
    match.current_leader_participant_id === match.player_a_participant_id
      ? matchPlayerName(match, 'a', roster)
      : match.current_leader_participant_id === match.player_b_participant_id
        ? matchPlayerName(match, 'b', roster)
        : 'Leader'

  const baseLabel = `${leaderName} ${Math.abs(margin)} Up`
  return completedHoles > 0 ? `${baseLabel} thru ${completedHoles}` : baseLabel
}

function normalizeMatchHandicap(value: number | null | undefined) {
  if (value == null) return null
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return null
  return Math.max(0, Math.round(numeric))
}

function buildMatchStrokeAllocation(match: TournamentMatch) {
  if ((match.handicap_mode ?? 'full_difference') !== 'full_difference') {
    return {
      playerAByHole: {} as Record<number, number>,
      playerBByHole: {} as Record<number, number>,
    }
  }

  const playerAHandicap = normalizeMatchHandicap(match.player_a_playing_handicap ?? null)
  const playerBHandicap = normalizeMatchHandicap(match.player_b_playing_handicap ?? null)
  if (playerAHandicap == null || playerBHandicap == null || playerAHandicap === playerBHandicap) {
    return {
      playerAByHole: {} as Record<number, number>,
      playerBByHole: {} as Record<number, number>,
    }
  }

  const playerAByHole: Record<number, number> = {}
  const playerBByHole: Record<number, number> = {}
  const receivingSide = playerAHandicap > playerBHandicap ? 'a' : 'b'
  const difference = Math.abs(playerAHandicap - playerBHandicap)
  const rankedHoles = [...MATCH_PLAY_HOLE_DEFS]
    .filter((hole) => Number.isFinite(Number(hole.strokeIndex ?? NaN)) && Number(hole.strokeIndex ?? 0) > 0)
    .sort((a, b) => {
      const strokeDiff = Number(a.strokeIndex ?? 0) - Number(b.strokeIndex ?? 0)
      if (strokeDiff !== 0) return strokeDiff
      return a.holeNumber - b.holeNumber
    })

  for (let index = 0; index < difference; index += 1) {
    const hole = rankedHoles[index % rankedHoles.length]
    if (receivingSide === 'a') {
      playerAByHole[hole.holeNumber] = (playerAByHole[hole.holeNumber] ?? 0) + 1
    } else {
      playerBByHole[hole.holeNumber] = (playerBByHole[hole.holeNumber] ?? 0) + 1
    }
  }

  return { playerAByHole, playerBByHole }
}

function recomputeMatchFromSavedHoles(match: TournamentMatch, roster: any[], savedHoles: TournamentMatchHoleRow[]) {
  const scoringMode = (match.scoring_mode ?? 'net').toLowerCase()
  const strokeAllocation = buildMatchStrokeAllocation(match)
  const validSavedHoles = MATCH_PLAY_HOLE_DEFS
    .map((definition) => {
      const savedHole = savedHoles.find((hole) => hole.hole_number === definition.holeNumber)
      if (!savedHole) return null
      const playerAGross = Number(savedHole.player_a_gross)
      const playerBGross = Number(savedHole.player_b_gross)
      if (!Number.isFinite(playerAGross) || !Number.isFinite(playerBGross)) return null
      const playerAStrokes = scoringMode === 'net' ? (strokeAllocation.playerAByHole[definition.holeNumber] ?? 0) : 0
      const playerBStrokes = scoringMode === 'net' ? (strokeAllocation.playerBByHole[definition.holeNumber] ?? 0) : 0
      const playerANet = playerAGross - playerAStrokes
      const playerBNet = playerBGross - playerBStrokes
      const result = playerANet === playerBNet ? 'halved' : playerANet < playerBNet ? 'a' : 'b'
      return {
        holeNumber: definition.holeNumber,
        strokeIndex: savedHole.stroke_index ?? definition.strokeIndex ?? null,
        playerAGross,
        playerBGross,
        playerAStrokes,
        playerBStrokes,
        playerANet,
        playerBNet,
        result,
      }
    })
    .filter((hole): hole is NonNullable<typeof hole> => hole !== null)

  let playerAHolesWon = 0
  let playerBHolesWon = 0
  let completedHoles = 0
  let holesRemaining = 18
  let finalResultLabel: string | null = null
  let winnerParticipantId: string | null = null

  for (const hole of validSavedHoles) {
    completedHoles = Math.max(completedHoles, hole.holeNumber)
    if (hole.result === 'a') playerAHolesWon += 1
    if (hole.result === 'b') playerBHolesWon += 1
    holesRemaining = Math.max(0, 18 - completedHoles)
    const marginNow = playerAHolesWon - playerBHolesWon
    if (Math.abs(marginNow) > holesRemaining) {
      winnerParticipantId = marginNow > 0 ? match.player_a_participant_id ?? null : match.player_b_participant_id ?? null
      finalResultLabel = holesRemaining > 0 ? `${Math.abs(marginNow)}&${holesRemaining}` : `${Math.abs(marginNow)} Up`
      break
    }
  }

  const computedMargin = playerAHolesWon - playerBHolesWon
  const computedLeaderId =
    computedMargin > 0
      ? match.player_a_participant_id ?? null
      : computedMargin < 0
        ? match.player_b_participant_id ?? null
        : null
  const displayStatus = finalResultLabel
    ? `${matchPlayerName({
        ...match,
        winner_participant_id: winnerParticipantId,
      }, winnerParticipantId === match.player_a_participant_id ? 'a' : 'b', roster)} wins ${finalResultLabel}`
    : computedMargin === 0
      ? completedHoles > 0 ? `All Square thru ${completedHoles}` : 'All Square'
      : (() => {
          const baseLabel = `${computedLeaderId === match.player_a_participant_id ? matchPlayerName(match, 'a', roster) : matchPlayerName(match, 'b', roster)} ${Math.abs(computedMargin)} Up`
          return completedHoles > 0 ? `${baseLabel} thru ${completedHoles}` : baseLabel
        })()

  console.info('[match-play-live-status-debug]', {
    matchId: match.id,
    playerAName: matchPlayerName(match, 'a', roster),
    playerBName: matchPlayerName(match, 'b', roster),
    playerAHandicap: match.player_a_playing_handicap ?? null,
    playerBHandicap: match.player_b_playing_handicap ?? null,
    savedHoleCount: validSavedHoles.length,
    holes: validSavedHoles,
    computedMargin: Math.abs(computedMargin),
    computedLeaderName:
      computedLeaderId === match.player_a_participant_id
        ? matchPlayerName(match, 'a', roster)
        : computedLeaderId === match.player_b_participant_id
          ? matchPlayerName(match, 'b', roster)
          : null,
    displayStatus,
  })

  return {
    ...match,
    status: finalResultLabel ? 'complete' : validSavedHoles.length > 0 ? 'active' : match.status ?? 'scheduled',
    current_margin: Math.abs(computedMargin),
    current_leader_participant_id: computedLeaderId,
    holes_remaining: holesRemaining,
    final_result_label: finalResultLabel,
    winner_participant_id: winnerParticipantId,
  }
}

function matchStatusPriority(status: string | null | undefined) {
  switch ((status ?? '').toLowerCase()) {
    case 'active':
      return 5
    case 'complete':
    case 'conceded':
    case 'tied':
      return 4
    case 'scheduled':
      return 3
    case 'cancelled':
      return 1
    default:
      return 2
  }
}

function unorderedMatchPairKey(match: TournamentMatch) {
  const a = match.player_a_participant_id ?? ''
  const b = match.player_b_participant_id ?? ''
  if (!a || !b) return `${match.match_type ?? 'match'}:${match.id}`
  return `${match.match_type ?? 'match'}:${[a, b].sort().join('::')}`
}

function dedupeVisibleMatches(matches: TournamentMatch[], tournamentId: string) {
  const grouped = matches.reduce((map, match) => {
    const key = unorderedMatchPairKey(match)
    const next = map.get(key) ?? []
    next.push(match)
    map.set(key, next)
    return map
  }, new Map<string, TournamentMatch[]>())

  const deduped: TournamentMatch[] = []

  for (const [pairKey, groupedMatches] of grouped.entries()) {
    const sorted = [...groupedMatches].sort((a, b) => {
      const savedHoleDiff = Number(b.saved_hole_count ?? 0) - Number(a.saved_hole_count ?? 0)
      if (savedHoleDiff !== 0) return savedHoleDiff

      const statusDiff = matchStatusPriority(b.status) - matchStatusPriority(a.status)
      if (statusDiff !== 0) return statusDiff

      const updatedDiff = (Date.parse(b.updated_at ?? b.created_at ?? '') || 0) - (Date.parse(a.updated_at ?? a.created_at ?? '') || 0)
      if (updatedDiff !== 0) return updatedDiff

      return String(b.id).localeCompare(String(a.id))
    })

    const canonical = sorted[0]
    const duplicates = sorted.slice(1)

    console.info('[match-play-duplicate-resolution-debug]', {
      tournamentId,
      competitionId: null,
      pairKey,
      canonicalMatchId: canonical?.id ?? null,
      duplicateMatchIds: duplicates.map((match) => match.id),
      canonicalStatus: canonical?.status ?? null,
      duplicateStatuses: duplicates.map((match) => match.status ?? null),
      canonicalSavedHoleCount: canonical?.saved_hole_count ?? 0,
      duplicateSavedHoleCounts: duplicates.map((match) => match.saved_hole_count ?? 0),
    })

    if (canonical) deduped.push(canonical)
  }

  return deduped
}

function matchRoundLabel(round: number, maxRound: number) {
  const remainingRounds = maxRound - round + 1
  if (remainingRounds === 1) return 'Final'
  if (remainingRounds === 2) return 'Semifinal'
  if (remainingRounds === 3) return 'Quarterfinal'
  if (remainingRounds === 4) return 'Round of 16'
  if (remainingRounds === 5) return 'Round of 32'
  return `Round ${round}`
}

export default async function TournamentLivePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { user } = await requireAdmin()
  const { id } = await params

  const tournament = await getOwnedTournamentById(user.id, id).catch(() => null)
  if (!tournament) notFound()

  const stablefordFormat = tournament.scoring_format === 'stableford'
  const [controlData, liveRows, stablefordStandingsResult, stablefordHoleTalliesResult, birdiePotResults] = await Promise.all([
    getTournamentControlCenterData(user.id, id),
    getTournamentLiveLeaderboard(user.id, id),
    stablefordFormat ? getTournamentStablefordStandings(user.id, id) : Promise.resolve([] as StablefordStandingsRow[]),
    stablefordFormat ? getTournamentStablefordHoleTallies(user.id, id, 6) : Promise.resolve({
      is_visible: false,
      hidden_reason: null,
      hole_number: 6,
      tallies: [] as StablefordHoleTallyRow[],
    }),
    getTournamentBirdiePotResults(user.id, id),
  ])
  const adminSupabase = createAdminClient()
  const rawMatchPlayMatches = controlData.matchPlayMatches ?? []
  const matchIds = rawMatchPlayMatches.map((match) => match.id).filter(Boolean)
  const matchHolesByMatchId = new Map<string, TournamentMatchHoleRow[]>()

  if (matchIds.length > 0) {
    const { data: matchHolesData, error: matchHolesError } = await adminSupabase
      .from('tournament_match_holes')
      .select('match_id, hole_number, par, stroke_index, player_a_gross, player_b_gross')
      .in('match_id', matchIds)
      .order('hole_number', { ascending: true })

    if (matchHolesError) {
      console.warn('match play live holes unavailable', matchHolesError.message)
    } else {
      for (const row of (matchHolesData ?? []) as TournamentMatchHoleRow[]) {
        const next = matchHolesByMatchId.get(row.match_id) ?? []
        next.push(row)
        matchHolesByMatchId.set(row.match_id, next)
      }
    }
  }

  const normalizedRows = normalizeLiveRows(liveRows as LiveRow[], tournament.format_type)
  const stablefordStandings = stablefordStandingsResult.map((row) => ({
    ...row,
    display_name_resolved: resolveStablefordDisplayName(row),
  }))
  const stablefordHoleTallies = stablefordHoleTalliesResult
  const grouped = new Map<string, LiveRow[]>()

  for (const row of normalizedRows) {
    const key = row.flight_name || 'Overall'
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key)!.push(row)
  }

  const flightNames = Array.from(grouped.keys())
  const hasFlights = flightNames.length > 1 || (flightNames.length === 1 && flightNames[0] !== 'Overall')
  const topRows = normalizedRows.slice(0, 3)
  const teamFormat = isTeamTournamentFormat(tournament.format_type)
  const matchPlayFormat = isMatchPlayTournamentFormat(tournament.format_type)
  const visibleMatchPlayMatches = dedupeVisibleMatches(
    rawMatchPlayMatches.map((match) => recomputeMatchFromSavedHoles(match, controlData.roster ?? [], matchHolesByMatchId.get(match.id) ?? [])),
    id,
  )
  const singlesMatches = visibleMatchPlayMatches.filter((match) => match.match_type === 'singles')
  const bracketMatches = visibleMatchPlayMatches.filter((match) => match.match_type === 'bracket')
  const bracketMaxRound = bracketMatches.reduce((max, match) => Math.max(max, Number(match.bracket_round ?? 0)), 0)
  const strokeCompetitionResults = buildStrokeCompetitionResultSections({
    competitions: controlData.competitions ?? [],
    leaderboardRows: liveRows as LiveRow[],
    roster: controlData.roster ?? [],
  })

  return (
    <AdminShell
      title={`${tournament.name} · Leaderboard`}
      subtitle="Admin view shows the tournament-wide leaderboard first, with last hole entered && flight sections when flights exist."
    >
      <AdminCard className="mb-6 overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Tournament Overview</div>
            <div className="mt-3 text-3xl font-black text-[#18341D]">{tournament.name}</div>
            <div className="mt-3 text-sm leading-6 text-[#5F655C]">
              This admin page is tournament-wide. It is not the user Yardage Book group-first view.
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Live Scoring</div>
              <div className="mt-2 text-lg font-black text-[#18341D]">
                {tournament.live_scoring_mode === 'round_end_only' ? 'Round-End Only' : 'Hole-by-Hole'}
              </div>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Leaderboard</div>
              <div className="mt-2 text-lg font-black text-[#18341D]">
                {hasFlights ? 'Broken into Flights' : 'Single Board'}
              </div>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Visibility</div>
              <div className="mt-2 text-lg font-black text-[#18341D]">
                {tournament.leaderboard_visibility === 'tournament_public'
                  ? 'Tournament Public'
                  : tournament.leaderboard_visibility === 'admin_only'
                    ? 'Admin Only'
                    : 'Participants Only'}
              </div>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Score Display</div>
              <div className="mt-2 text-lg font-black text-[#18341D]">
                {stablefordFormat ? 'Stableford Points' : teamFormat ? 'To Par' : 'Strokes'}
              </div>
            </div>
          </div>
        </div>
      </AdminCard>

      {matchPlayFormat ? (
        <div className="space-y-6">
          {singlesMatches.length > 0 ? (
            <AdminCard>
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Singles Match Play</div>
              <div className="mt-3 text-2xl font-black text-[#18341D]">Current matches</div>
              <div className="mt-4 grid gap-3">
                {singlesMatches.map((match) => (
                  <div key={match.id} className="flex items-center justify-between gap-4 rounded-2xl border border-[#E1D9CA] bg-white px-4 py-3">
                    <div>
                      <div className="font-black text-[#18341D]">
                        {matchPlayerName(match, 'a', controlData.roster ?? [])} vs {matchPlayerName(match, 'b', controlData.roster ?? [])}
                      </div>
                      <div className="text-sm text-[#5F655C]">{matchStatusSummary(match, controlData.roster ?? [])}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-black uppercase tracking-[0.14em] text-[#18341D]">{match.status ?? 'scheduled'}</div>
                      <div className="text-xs text-[#8A857B]">{(match.scoring_mode ?? 'net') === 'net' ? 'Net with Handicap Difference' : 'Gross Match Play'}</div>
                    </div>
                  </div>
                ))}
              </div>
            </AdminCard>
          ) : null}

          {bracketMatches.length > 0 ? (
            <AdminCard>
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Match Play Bracket</div>
              <div className="mt-3 text-2xl font-black text-[#18341D]">Bracket progress</div>
              <div className="mt-4 grid gap-5">
                {Array.from({ length: bracketMaxRound }, (_, index) => index + 1).map((round) => {
                  const roundMatches = bracketMatches.filter((match) => Number(match.bracket_round ?? 0) === round)
                  if (roundMatches.length === 0) return null
                  return (
                    <div key={`round-${round}`}>
                      <div className="text-sm font-black text-[#18341D]">{matchRoundLabel(round, bracketMaxRound)}</div>
                      <div className="mt-3 grid gap-3">
                        {roundMatches.map((match) => (
                          <div key={match.id} className="flex items-center justify-between gap-4 rounded-2xl border border-[#E1D9CA] bg-white px-4 py-3">
                            <div>
                              <div className="font-black text-[#18341D]">
                                {matchPlayerName(match, 'a', controlData.roster ?? [])} vs {matchPlayerName(match, 'b', controlData.roster ?? [])}
                              </div>
                              <div className="text-sm text-[#5F655C]">
                                {match.player_a_participant_id && match.player_b_participant_id
                                  ? matchStatusSummary(match, controlData.roster ?? [])
                                  : 'Awaiting opponent'}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-sm font-black uppercase tracking-[0.14em] text-[#18341D]">{match.status ?? 'scheduled'}</div>
                              <div className="text-xs text-[#8A857B]">Match {match.bracket_position ?? '-'}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </AdminCard>
          ) : null}

          {singlesMatches.length === 0 && bracketMatches.length === 0 ? (
            <AdminCard>
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Match Play</div>
              <div className="mt-2 text-2xl font-black text-[#18341D]">No matches have been created yet.</div>
              <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                Create matches or generate a bracket from the Competitions tab to start posting match results here.
              </div>
            </AdminCard>
          ) : null}
        </div>
      ) : stablefordFormat ? (
        <div className="space-y-6">
          <AdminCard>
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Stableford Standings</div>
            <div className="mt-3 text-2xl font-black text-[#18341D]">Tournament Points Board</div>
            <div className="mt-3 text-sm leading-6 text-[#5F655C]">
              Rankings are based on the sum of each player&apos;s counting Stableford rounds, with best-round limits applied by the event profile.
            </div>
            <div className="mt-4 grid gap-3">
              {stablefordStandings.length > 0 ? (
                stablefordStandings.map((row) => (
                  <StablefordLeaderRow key={`stableford-${row.user_id}`} row={row} />
                ))
              ) : (
                <div className="text-sm text-[#5F655C]">No Stableford standings are available yet.</div>
              )}
            </div>
          </AdminCard>

          <AdminCard>
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Hole 6 Tally</div>
            <div className="mt-3 text-2xl font-black text-[#18341D]">Special Hole Stroke Totals</div>
            {stablefordHoleTallies.is_visible ? (
              <>
                <div className="mt-3 text-sm leading-6 text-[#5F655C]">
                  All-round totals use actual strokes from every submitted event round. Top counting rounds totals use only the rounds currently counted toward each player&apos;s standings.
                </div>
                <div className="mt-4 grid gap-3">
                  {stablefordHoleTallies.tallies.length > 0 ? (
                    stablefordHoleTallies.tallies.map((row) => (
                      <StablefordHoleTallyRowCard key={`hole6-${row.user_id}`} row={row} />
                    ))
                  ) : (
                    <div className="text-sm text-[#5F655C]">No Hole 6 tally data is available yet.</div>
                  )}
                </div>
              </>
            ) : (
              <div className="mt-3 text-sm leading-6 text-[#5F655C]">
                {stablefordHoleTallies.hidden_reason ?? 'Special-hole tallies are hidden right now.'}
              </div>
            )}
          </AdminCard>
        </div>
      ) : strokeCompetitionResults.length > 0 ? (
        <>
          {strokeCompetitionResults.map((section) => (
            <StrokeCompetitionResultSectionCard key={section.competitionId} section={section} />
          ))}

          {normalizedRows.length === 0 ? (
            <AdminCard>
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">No live rows yet</div>
              <div className="mt-3 text-2xl font-black text-[#18341D]">No rounds have posted scoring data yet.</div>
              <div className="mt-3 text-sm leading-6 text-[#5F655C]">
                Once rounds begin saving holes or submitting scores, they will appear here automatically.
              </div>
            </AdminCard>
          ) : (
            <>
              <AdminCard className="mb-6">
                <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Overall Leaders</div>
                <div className="mt-4 grid gap-3">
                  {topRows.map((row) => (
                    <LeaderRow
                      key={`overall-${row.entity_id ?? row.team_id ?? row.user_id ?? row.display_name_resolved}`}
                      rank={row.computed_overall_rank}
                      name={row.display_name_resolved}
                      score={row.display_score}
                      thru={row.thru_label}
                      lastHoleEntered={row.last_hole_entered ? String(row.last_hole_entered) : '-'}
                      status={row.leaderboard_status}
                    />
                  ))}
                </div>
              </AdminCard>

              {hasFlights ? (
                <div className="grid gap-5 xl:grid-cols-2">
                  {flightNames.map((flight) => (
                    <FlightSection key={flight} title={flight} rows={(grouped.get(flight) ?? []) as DisplayLiveRow[]} />
                  ))}
                </div>
              ) : (
                <AdminCard>
                  <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Tournament Leaderboard</div>
                  <div className="mt-4 grid gap-3">
                    {((grouped.get(flightNames[0] ?? 'Overall') ?? []) as DisplayLiveRow[]).map((row) => (
                      <LeaderRow
                        key={`single-${row.entity_id ?? row.team_id ?? row.user_id ?? row.display_name_resolved}`}
                        rank={row.computed_overall_rank}
                        name={row.display_name_resolved}
                        score={row.display_score}
                        thru={row.thru_label}
                        lastHoleEntered={row.last_hole_entered ? String(row.last_hole_entered) : '-'}
                        status={row.leaderboard_status}
                      />
                    ))}
                  </div>
                </AdminCard>
              )}
            </>
          )}
        </>
      ) : normalizedRows.length === 0 ? (
        <AdminCard>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">No live rows yet</div>
          <div className="mt-3 text-2xl font-black text-[#18341D]">No rounds have posted scoring data yet.</div>
          <div className="mt-3 text-sm leading-6 text-[#5F655C]">
            Once rounds begin saving holes or submitting scores, they will appear here automatically.
          </div>
        </AdminCard>
      ) : (
        <>
          <AdminCard className="mb-6">
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Overall Leaders</div>
            <div className="mt-4 grid gap-3">
              {topRows.map((row) => (
                <LeaderRow
                  key={`overall-${row.entity_id ?? row.team_id ?? row.user_id ?? row.display_name_resolved}`}
                  rank={row.computed_overall_rank}
                  name={row.display_name_resolved}
                  score={row.display_score}
                  thru={row.thru_label}
                  lastHoleEntered={row.last_hole_entered ? String(row.last_hole_entered) : '-'}
                  status={row.leaderboard_status}
                />
              ))}
            </div>
          </AdminCard>

          {hasFlights ? (
            <div className="grid gap-5 xl:grid-cols-2">
              {flightNames.map((flight) => (
                <FlightSection key={flight} title={flight} rows={(grouped.get(flight) ?? []) as DisplayLiveRow[]} />
              ))}
            </div>
          ) : (
            <AdminCard>
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Tournament Leaderboard</div>
              <div className="mt-4 grid gap-3">
                {((grouped.get(flightNames[0] ?? 'Overall') ?? []) as DisplayLiveRow[]).map((row) => (
                  <LeaderRow
                    key={`single-${row.entity_id ?? row.team_id ?? row.user_id ?? row.display_name_resolved}`}
                    rank={row.computed_overall_rank}
                    name={row.display_name_resolved}
                    score={row.display_score}
                    thru={row.thru_label}
                    lastHoleEntered={row.last_hole_entered ? String(row.last_hole_entered) : '-'}
                    status={row.leaderboard_status}
                  />
                ))}
              </div>
            </AdminCard>
          )}
        </>
      )}

      <AdminCard className="mt-6">
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Birdie Pot</div>
        <div className="mt-3 text-2xl font-black text-[#18341D]">Birdie Pot Results</div>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Status</div>
            <div className="mt-2 text-lg font-black text-[#18341D]">
              {birdiePotResults.enabled ? 'Enabled' : 'Disabled'}
            </div>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Buy-In</div>
            <div className="mt-2 text-lg font-black text-[#18341D]">
              {fmtCurrency(birdiePotResults.buy_in_amount)}
            </div>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Entered Players</div>
            <div className="mt-2 text-lg font-black text-[#18341D]">
              {birdiePotResults.entered_players_count}
            </div>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Total Pot</div>
            <div className="mt-2 text-lg font-black text-[#18341D]">
              {fmtCurrency(birdiePotResults.total_pot_size)}
            </div>
          </div>
        </div>

        {!birdiePotResults.enabled ? (
          <div className="mt-4 text-sm leading-6 text-[#5F655C]">
            Birdie Pot is disabled for this tournament.
          </div>
        ) : (
          <div className="mt-4 grid gap-6 xl:grid-cols-3">
            <div>
              <div className="text-sm font-black text-[#18341D]">Entered Players</div>
              <div className="mt-3 grid gap-3">
                {birdiePotResults.entered_players.length > 0 ? (
                  birdiePotResults.entered_players.map((row) => (
                    <div key={`birdie-pot-entered-${row.user_id}`} className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-3">
                      <div className="font-black text-[#18341D]">{resolveBirdiePotDisplayName(row)}</div>
                      <div className="mt-1 text-sm text-[#5F655C]">
                        Birdies detected: {row.birdie_count ?? 0}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-sm text-[#5F655C]">No entered players yet.</div>
                )}
              </div>
            </div>
            <div>
              <div className="text-sm font-black text-[#18341D]">Players With At Least One Birdie</div>
              <div className="mt-3 grid gap-3">
                {birdiePotResults.birdie_makers.length > 0 ? (
                  birdiePotResults.birdie_makers.map((row) => (
                    <div key={`birdie-pot-maker-${row.user_id}`} className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-3">
                      <div className="font-black text-[#18341D]">{resolveBirdiePotDisplayName(row)}</div>
                      <div className="mt-1 text-sm text-[#5F655C]">
                        Birdies detected: {row.birdie_count ?? 0}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-sm text-[#5F655C]">No entered players have a submitted birdie yet.</div>
                )}
              </div>
            </div>
            <div>
              <div className="text-sm font-black text-[#18341D]">Winner Group</div>
              <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                v1 uses a shared-pot rule. Any entered player with at least one birdie joins the winner group.
              </div>
              <div className="mt-3 grid gap-3">
                {birdiePotResults.winner_group.length > 0 ? (
                  birdiePotResults.winner_group.map((row) => (
                    <div key={`birdie-pot-winner-${row.user_id}`} className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-3">
                      <div className="font-black text-[#18341D]">{resolveBirdiePotDisplayName(row)}</div>
                      <div className="mt-1 text-sm text-[#5F655C]">
                        Shares pot with all other eligible birdie makers.
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-sm text-[#5F655C]">No winner group yet because no entered player has a submitted birdie.</div>
                )}
              </div>
            </div>
          </div>
        )}
      </AdminCard>

      {teamFormat ? (
        <div className="mt-4 text-sm leading-6 text-[#5F655C]">
          Team-format rankings are shown as score to par: live rows use par through the last hole entered, and final rows use full-course par.
        </div>
      ) : null}
    </AdminShell>
  )
}
