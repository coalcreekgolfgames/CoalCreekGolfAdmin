import { notFound } from 'next/navigation'
import { AdminCard } from '@/components/AdminCard'
import { AdminShell } from '@/components/AdminShell'
import { requireAdmin } from '@/lib/auth/require-admin'
import {
  getOwnedTournamentById,
  getTournamentLiveLeaderboard,
  getTournamentStablefordHoleTallies,
  getTournamentStablefordStandings,
  type StablefordHoleTallyRow,
  type StablefordStandingsRow,
} from '@/lib/queries/admin'

const PARS = [4, 4, 3, 5, 4, 4, 3, 5, 4, 4, 5, 3, 4, 4, 4, 3, 5, 4]
const FULL_COURSE_PAR = PARS.reduce((sum, value) => sum + value, 0)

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

function isTeamFormat(formatType: string | null | undefined) {
  return formatType === 'scramble' || formatType === 'ironman_team_scramble'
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
  const teamFormat = isTeamFormat(formatType)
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
  const [liveRows, stablefordStandingsResult, stablefordHoleTalliesResult] = await Promise.all([
    getTournamentLiveLeaderboard(user.id, id),
    stablefordFormat ? getTournamentStablefordStandings(user.id, id) : Promise.resolve([] as StablefordStandingsRow[]),
    stablefordFormat ? getTournamentStablefordHoleTallies(user.id, id, 6) : Promise.resolve({
      is_visible: false,
      hidden_reason: null,
      hole_number: 6,
      tallies: [] as StablefordHoleTallyRow[],
    }),
  ])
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
  const teamFormat = isTeamFormat(tournament.format_type)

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

      {stablefordFormat ? (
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

      {teamFormat ? (
        <div className="mt-4 text-sm leading-6 text-[#5F655C]">
          Team-format rankings are shown as score to par: live rows use par through the last hole entered, and final rows use full-course par.
        </div>
      ) : null}
    </AdminShell>
  )
}
