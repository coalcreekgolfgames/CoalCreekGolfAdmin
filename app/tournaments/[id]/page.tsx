import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AdminButton } from '@/components/AdminButton'
import { AdminCard } from '@/components/AdminCard'
import { AdminShell } from '@/components/AdminShell'
import { RyderCupSetup } from '@/components/tournaments/RyderCupSetup'
import { TournamentAdminControlCenter } from '@/components/tournaments/TournamentAdminControlCenter'
import { TournamentCompetitionsBuilder } from '@/components/tournaments/TournamentCompetitionsBuilder'
import { requireAdmin } from '@/lib/auth/require-admin'
import { buildStrokeCompetitionResultSections } from '@/lib/tournamentCompetitionResults'
import {
  addCompetitionQualifierAction,
  assignRyderCupTeamMemberAction,
  createRyderCupEventAction,
  createRyderCupSessionAction,
  createRyderCupSinglesMatchAction,
  createTournamentMatchPlayMatchAction,
  createTournamentCompetitionAction,
  deactivateTournamentCompetitionAction,
  generateTournamentMatchPlayBracketAction,
  overrideTournamentBracketMatchWinnerAction,
  pickCompetitionRandomWinnerAction,
  removeRyderCupTeamMemberAction,
  removeCompetitionQualifierAction,
  removeTournamentMatchAction,
  removeTournamentCompetitionAction,
  repairRyderCupDefaultTeamsAction,
  saveRyderCupTeamsAction,
  saveUserScoredCompetitionSetupAction,
  saveUserScoredCompetitionWinnersAction,
  updateTournamentCompetitionAction,
} from './actions'
import { formatTournamentFormat } from '@/lib/tournamentFormats'
import { getOwnedTournamentById, getOwnedTournamentRoundSummaries, getTournamentControlCenterData, getTournamentLiveLeaderboard, type RyderCupControlData, type TournamentCompetition, type TournamentEventAddOn, type TournamentMatch } from '@/lib/queries/admin'
import { normalizeTournamentFieldType, resolveClosestToPinSetup, resolveLongestDriveSetup, type TournamentAddOnType } from '@/lib/tournaments/add-ons'

const SETTINGS_VIEWS = ['basics', 'details', 'scoring', 'groups', 'pairings', 'cross-cards', 'remove-players'] as const

function statusTone(status: string | null | undefined) {
  if (status === 'active' || status === 'confirmed') return 'bg-[#E5F5E8] text-[#1E6B34]'
  if (status === 'pending_confirmation') return 'bg-[#FFF4E5] text-[#9A651F]'
  if (status === 'disputed' || status === 'closed') return 'bg-[#FFEAE7] text-[#8E2C20]'
  return 'bg-[#F1EEE6] text-[#5F655C]'
}

function formatDateRange(startDate: string | null | undefined, endDate: string | null | undefined) {
  if (!startDate && !endDate) return 'Dates not set'
  if (startDate && endDate && startDate !== endDate) return `${startDate} to ${endDate}`
  return startDate ?? endDate ?? 'Dates not set'
}

function playerLabel(row: any) {
  const fullName = `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim()
  return row.display_name || fullName || 'Player'
}

function normalizeTopSection(view: string) {
  if (view === 'event-add-ons') return 'competitions'
  if (view === 'players') return 'players'
  if (view === 'tee-sheet') return 'tee-sheet'
  if (view === 'rounds') return 'rounds'
  if (view === 'leaderboard') return 'leaderboard'
  if (view === 'competitions') return 'competitions'
  if (view === 'ryder-cup') return 'ryder-cup'
  if (view === 'ryder-cup-sessions') return 'ryder-cup-sessions'
  if (view === 'ryder-cup-scoreboard') return 'ryder-cup-scoreboard'
  if (view === 'queues') return 'queues'
  if ((SETTINGS_VIEWS as readonly string[]).includes(view)) return 'settings'
  return 'overview'
}

function topSectionHref(tournamentId: string, view: string) {
  return `/tournaments/${tournamentId}?view=${view}`
}

function settingsViewsForTournament(tournament: any) {
  const options = [
    { view: 'basics', label: 'Edit Basics', enabled: true },
    { view: 'details', label: 'Tournament Details', enabled: true },
    { view: 'scoring', label: 'Scoring Setup', enabled: true },
    { view: 'groups', label: 'Groups / Teams', enabled: true },
    { view: 'pairings', label: 'Pairings', enabled: tournament.format_type === 'ironman_team_scramble' },
    { view: 'cross-cards', label: 'Cross-Cards', enabled: tournament.format_type === 'individual_stroke_play' },
    { view: 'remove-players', label: 'Remove Players', enabled: true },
  ]

  return options.filter((option) => option.enabled)
}

function SmallStat({
  label,
  value,
  note,
}: {
  label: string
  value: string | number
  note?: string
}) {
  return (
    <div className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">{label}</div>
      <div className="mt-2 text-xl font-black text-[#18341D]">{value}</div>
      {note ? <div className="mt-1 text-sm text-[#5F655C]">{note}</div> : null}
    </div>
  )
}

function TopActionLink({
  href,
  label,
  active,
}: {
  href: string
  label: string
  active: boolean
}) {
  return (
    <Link
      href={href}
      className={`inline-flex min-h-11 items-center justify-center rounded-2xl px-4 py-2 text-sm font-semibold shadow-sm transition ${
        active
          ? 'border border-[#18341D] bg-[#18341D] text-white'
          : 'border border-[#D7D0C2] bg-[#FFFDF8] text-[#18341D] hover:bg-[#F4F0E7]'
      }`}
    >
      {label}
    </Link>
  )
}

function SecondaryActionLink({
  href,
  label,
  active,
}: {
  href: string
  label: string
  active: boolean
}) {
  return (
    <Link
      href={href}
      className={`inline-flex min-h-10 items-center justify-center rounded-2xl px-3 py-2 text-sm font-semibold transition ${
        active
          ? 'bg-[#E8F3E9] text-[#1E6B34]'
          : 'border border-[#D7D0C2] bg-white text-[#18341D] hover:bg-[#F7F4EC]'
      }`}
    >
      {label}
    </Link>
  )
}

function normalizeAddOnWinner(value: any) {
  if (!value || typeof value !== 'object') return null
  const name = typeof value.name === 'string' && value.name.trim() ? value.name.trim() : null
  const hole = Number.isInteger(Number(value.hole)) ? Number(value.hole) : null
  const playerId = typeof value.player_id === 'string' && value.player_id.trim() ? value.player_id.trim() : null
  if (!name && !hole && !playerId) return null
  return { name: name ?? 'Pending', hole, playerId }
}

function formatUserScoredCompetitionLabel(competitionKey: string | null | undefined) {
  switch (competitionKey) {
    case 'longest_drive':
      return 'Longest Drive'
    case 'closest_to_pin_prize':
      return 'Closest to the Pin - Prize'
    case 'closest_to_pin_pot':
      return 'Closest to the Pin - Pot'
    case 'ball_in_sand':
      return 'Ball in the Sand'
    case 'ball_in_water':
      return 'Ball in the Water'
    case 'hit_the_dozer':
      return 'Hit the Dozer'
    default:
      return 'User-Scored Competition'
  }
}

function getCompetitionWorkflowStatus(competition: TournamentCompetition) {
  if (competition.scoring_format === 'user_scored') {
    return 'Ready'
  }
  if (competition.competition_key === 'stroke_gross' || competition.competition_key === 'main_low_gross' || competition.competition_key === 'stroke_net' || competition.competition_key === 'main_low_net') {
    return 'Ready'
  }
  if (competition.competition_key === 'match_play' || competition.competition_key === 'singles_match_play') {
    return 'Ready'
  }
  if (competition.competition_key === 'match_play_bracket') {
    return 'Beta'
  }
  if (competition.scoring_format === 'skins') {
    return 'Coming soon'
  }
  return 'Setup only'
}

function buildPrizeCompetitionOverviewSummary(
  competition: TournamentCompetition,
  tournament: any,
  fallbackAddOn?: TournamentEventAddOn | null,
) {
  const config =
    competition.config_json && Object.keys(competition.config_json).length > 0
      ? competition.config_json
      : fallbackAddOn?.config_json ?? {}

  if (competition.competition_key === 'longest_drive' || competition.competition_key === 'closest_to_pin_prize' || competition.competition_key === 'closest_to_pin_pot') {
    const lines = buildUserScoredCompetitionResults(competition.competition_key, config, tournament)
    return lines.length > 0 ? lines.join(' · ') : 'No results recorded yet.'
  }

  if (competition.competition_key === 'ball_in_sand' || competition.competition_key === 'ball_in_water') {
    const qualifiers = Array.isArray(config.qualifiers) ? config.qualifiers.length : 0
    const winner = normalizeAddOnWinner(config.winner)
    return `${qualifiers} qualified · Winner: ${winner?.name ?? 'Pending'}`
  }

  if (competition.competition_key === 'hit_the_dozer') {
    const winners = Array.isArray(config.winners) ? config.winners.length : 0
    return winners > 0 ? `${winners} winners sharing pot` : 'No winners recorded yet.'
  }

  return 'No results recorded yet.'
}

function buildMatchPlayCompetitionOverviewSummary(
  competition: TournamentCompetition,
  matches: TournamentMatch[],
) {
  const matchType = competition.competition_key === 'match_play_bracket' ? 'bracket' : 'singles'
  const relevantMatches = matches.filter((match) => match.match_type === matchType)
  if (relevantMatches.length === 0) {
    return competition.competition_key === 'match_play_bracket'
      ? 'No bracket generated yet.'
      : 'No matches have been created yet.'
  }

  const completedCount = relevantMatches.filter((match) => match.status === 'complete').length
  return competition.competition_key === 'match_play_bracket'
    ? `${relevantMatches.length} bracket matches · ${completedCount} complete`
    : `${relevantMatches.length} matches · ${completedCount} complete`
}

function buildUserScoredCompetitionResults(
  competitionKey: string,
  config: Record<string, any> | null | undefined,
  tournament: any,
) {
  const fieldType = normalizeTournamentFieldType(tournament.event_template)
  const safeConfig = config ?? {}

  if (competitionKey === 'longest_drive') {
    const setup = resolveLongestDriveSetup(safeConfig, fieldType)
    const winners = {
      men: normalizeAddOnWinner(safeConfig.winners?.men),
      women: normalizeAddOnWinner(safeConfig.winners?.women),
    }

    const lines: string[] = []
    if (setup.division === 'men' || setup.division === 'both') {
      lines.push(`Men Hole ${setup.menHole ?? 'Pending'}: ${winners.men?.name ?? 'Pending'}`)
    }
    if (setup.division === 'women' || setup.division === 'both') {
      lines.push(`Women Hole ${setup.womenHole ?? 'Pending'}: ${winners.women?.name ?? 'Pending'}`)
    }
    return lines
  }

  if (competitionKey === 'closest_to_pin_prize' || competitionKey === 'closest_to_pin_pot') {
    const setup = resolveClosestToPinSetup(safeConfig, fieldType)
    const winnersByHole = safeConfig.winners_by_hole ?? {}
    const legacyWinners = safeConfig.winners ?? {}

    const winnerForHole = (side: 'men' | 'women', hole: number) => {
      const direct = normalizeAddOnWinner(winnersByHole?.[side]?.[String(hole)] ?? winnersByHole?.[side]?.[hole])
      if (direct) return direct
      const legacy = normalizeAddOnWinner(legacyWinners?.[side])
      if (legacy?.hole === hole || (legacy && (side === 'men' ? setup.menHoles : setup.womenHoles).length === 1)) {
        return { ...legacy, hole }
      }
      return null
    }

    const lines: string[] = []
    if (setup.division === 'men' || setup.division === 'both') {
      for (const hole of setup.menHoles) {
        lines.push(`Men Hole ${hole}: ${winnerForHole('men', hole)?.name ?? 'Pending'}`)
      }
    }
    if (setup.division === 'women' || setup.division === 'both') {
      for (const hole of setup.womenHoles) {
        lines.push(`Women Hole ${hole}: ${winnerForHole('women', hole)?.name ?? 'Pending'}`)
      }
    }
    return lines
  }

  return []
}

function UserScoredResultsCard({
  tournament,
  competitions,
}: {
  tournament: any
  competitions: TournamentCompetition[]
}) {
  const relevantCompetitionKeys: TournamentAddOnType[] = ['longest_drive', 'closest_to_pin_prize', 'closest_to_pin_pot']
  const relevantResults = competitions
    .filter((competition) => competition.is_active && relevantCompetitionKeys.includes(competition.competition_key as TournamentAddOnType))
    .map((competition) => {
      const config = competition.config_json && Object.keys(competition.config_json).length > 0
        ? competition.config_json
        : {}

      const lines = buildUserScoredCompetitionResults(competition.competition_key, config, tournament)
      if (lines.length === 0) return null

      return {
        key: competition.id,
        label: competition.name || formatUserScoredCompetitionLabel(competition.competition_key),
        lines,
      }
    })
    .filter((entry): entry is { key: string; label: string; lines: string[] } => Boolean(entry))

  if (relevantResults.length === 0) return null

  return (
    <AdminCard>
      <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">User-Scored Results</div>
      <div className="mt-4 grid gap-4">
        {relevantResults.map(({ key, label, lines }) => (
          <div key={key} className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
            <div className="text-lg font-black text-[#18341D]">{label}</div>
            <div className="mt-3 grid gap-2">
              {lines.map((line) => (
                <div key={`${key}-${line}`} className="text-sm text-[#5F655C]">{line}</div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </AdminCard>
  )
}

function StrokeCompetitionResultsCard({
  sections,
}: {
  sections: ReturnType<typeof buildStrokeCompetitionResultSections>
}) {
  if (sections.length === 0) return null

  return (
    <AdminCard>
      <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Competition Results</div>
      <div className="mt-4 grid gap-5">
        {sections.map((section) => (
          <div key={section.competitionId} className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-lg font-black text-[#18341D]">{section.competitionName}</div>
                <div className="mt-1 text-sm text-[#5F655C]">
                  Stroke Play · {section.handicapMode === 'net' ? 'Net' : 'Gross'} · All 18 Holes
                </div>
              </div>
              <span className="rounded-full bg-[#E5F5E8] px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-[#1E6B34]">
                Ready
              </span>
            </div>

            {section.state === 'ready' ? (
              <div className="mt-4 grid gap-3">
                {section.rows.map((row) => (
                  <div key={`${section.competitionId}-${row.rank}-${row.name}`} className="flex items-center justify-between gap-4 rounded-2xl border border-[#E1D9CA] bg-[#FCFBF7] px-4 py-3">
                    <div>
                      <div className="font-black text-[#18341D]">#{row.rank} {row.name}</div>
                      <div className="text-sm text-[#5F655C]">{row.leaderboardStatus} · {row.thruLabel}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-black text-[#18341D]">{row.total}</div>
                      <div className="text-sm text-[#5F655C]">
                        Gross {row.grossTotal}
                        {section.handicapMode === 'net' ? ` · Handicap ${row.adjustedHandicap ?? 0}` : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 text-sm leading-6 text-[#5F655C]">{section.message}</div>
            )}
          </div>
        ))}
      </div>
    </AdminCard>
  )
}

function CompetitionsOverviewCard({
  tournament,
  competitions,
  eventAddOns,
  strokeCompetitionResults,
  matchPlayMatches,
  ryderCup,
}: {
  tournament: any
  competitions: TournamentCompetition[]
  eventAddOns: TournamentEventAddOn[]
  strokeCompetitionResults: ReturnType<typeof buildStrokeCompetitionResultSections>
  matchPlayMatches: TournamentMatch[]
  ryderCup?: RyderCupControlData | null
}) {
  const prizeKeys: TournamentAddOnType[] = ['longest_drive', 'closest_to_pin_prize', 'closest_to_pin_pot', 'ball_in_sand', 'ball_in_water', 'hit_the_dozer']
  const prizeAddOnByKey = new Map(
    eventAddOns
      .filter((addOn) => prizeKeys.includes(addOn.add_on_type))
      .map((addOn) => [addOn.add_on_type, addOn]),
  )

  const mainScoringCompetitions = competitions.filter((competition) => !(competition.scoring_format === 'user_scored'))
  const prizeCompetitions = competitions.filter((competition) => competition.scoring_format === 'user_scored' && prizeKeys.includes(competition.competition_key as TournamentAddOnType))
  const strokeResultByCompetitionId = new Map(strokeCompetitionResults.map((section) => [section.competitionId, section]))
  const ryderCupEvent = ryderCup?.event ?? null
  const ryderCupTeamCount = ryderCup?.teams?.length ?? 0
  const ryderCupSessionCount = ryderCup?.sessions?.length ?? 0
  const ryderCupMatchCount = ryderCup?.matches?.length ?? 0

  return (
    <AdminCard>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Competitions</div>
          <div className="mt-2 text-2xl font-black text-[#18341D]">Competition summary</div>
          <div className="mt-2 text-sm leading-6 text-[#5F655C]">
            Review main scoring and prize contests, then jump straight into Competition management when updates are needed.
          </div>
        </div>
        <Link href={`/tournaments/${tournament.id}?view=competitions`}>
          <AdminButton variant="secondary">Manage Competitions</AdminButton>
        </Link>
      </div>

      {ryderCupEvent ? <div className="mt-5 rounded-2xl border border-[#D9C38F] bg-[#FFFCF2] px-4 py-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#B6924F]">Team Event</div>
            <div className="mt-2 text-lg font-black text-[#18341D]">Ryder Cup</div>
            <div className="mt-2 text-sm leading-6 text-[#5F655C]">
              Team A vs Team B event setup with sessions and matches. Singles match creation is available now; Four-Ball, Foursomes, and Scramble are planned for later.
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="rounded-full border border-[#E1D9CA] bg-white px-3 py-1 text-xs font-semibold text-[#5F655C]">
                {ryderCupEvent ? `${ryderCupTeamCount} teams` : 'No event yet'}
              </span>
              <span className="rounded-full border border-[#E1D9CA] bg-white px-3 py-1 text-xs font-semibold text-[#5F655C]">
                {ryderCupSessionCount} sessions
              </span>
              <span className="rounded-full border border-[#E1D9CA] bg-white px-3 py-1 text-xs font-semibold text-[#5F655C]">
                {ryderCupMatchCount} matches
              </span>
            </div>
          </div>
          <Link href={`/tournaments/${tournament.id}?view=ryder-cup`}>
            <AdminButton>Manage Ryder Cup</AdminButton>
          </Link>
        </div>
      </div> : null}

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <div className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
          <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#B6924F]">Main Scoring</div>
          <div className="mt-4 grid gap-3">
            {mainScoringCompetitions.length > 0 ? mainScoringCompetitions.map((competition) => {
              const status = getCompetitionWorkflowStatus(competition)
              const resultSection = strokeResultByCompetitionId.get(competition.id)
              const leader = resultSection?.rows?.[0]
              const note = resultSection
                ? resultSection.state === 'ready' && leader
                  ? `Leader: ${leader.name} · ${leader.total}`
                  : resultSection.message ?? 'No scores yet'
                : competition.competition_key === 'match_play' || competition.competition_key === 'singles_match_play' || competition.competition_key === 'match_play_bracket'
                  ? buildMatchPlayCompetitionOverviewSummary(competition, matchPlayMatches)
                  : 'No scores yet'

              return (
                <div key={competition.id} className="rounded-2xl border border-[#E1D9CA] bg-[#FCFBF7] px-4 py-3">
                  <div className="text-sm font-black text-[#18341D]">{competition.name}</div>
                  <div className="mt-1 text-sm text-[#5F655C]">
                    {status} · {competition.is_active ? 'Active' : 'Inactive'}
                  </div>
                  <div className="mt-1 text-sm text-[#5F655C]">{note}</div>
                </div>
              )
            }) : (
              <div className="text-sm leading-6 text-[#5F655C]">No main scoring competitions have been added yet.</div>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
          <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#B6924F]">Prize & User-Scored</div>
          <div className="mt-4 grid gap-3">
            {prizeCompetitions.length > 0 ? prizeCompetitions.map((competition) => (
              <div key={competition.id} className="rounded-2xl border border-[#E1D9CA] bg-[#FCFBF7] px-4 py-3">
                <div className="text-sm font-black text-[#18341D]">{competition.name || formatUserScoredCompetitionLabel(competition.competition_key)}</div>
                <div className="mt-1 text-sm text-[#5F655C]">
                  {getCompetitionWorkflowStatus(competition)} · {competition.is_active ? 'Active' : 'Inactive'}
                </div>
                <div className="mt-1 text-sm text-[#5F655C]">
                  {buildPrizeCompetitionOverviewSummary(
                    competition,
                    tournament,
                    prizeAddOnByKey.get(competition.competition_key as TournamentAddOnType) ?? null,
                  )}
                </div>
              </div>
            )) : (
              <div className="text-sm leading-6 text-[#5F655C]">No prize competitions have been added yet.</div>
            )}
          </div>
        </div>
      </div>
    </AdminCard>
  )
}

export default async function TournamentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ view?: string; notice?: string; error?: string; roster_tab?: string }>
}) {
  const { user } = await requireAdmin()
  const { id } = await params
  const { view = 'overview', notice = '', error = '', roster_tab = 'assigned' } = await searchParams

  const tournament = await getOwnedTournamentById(user.id, id).catch(() => null)
  if (!tournament) notFound()

  const [data, rounds, liveRows] = await Promise.all([
    getTournamentControlCenterData(user.id, id).catch((loadError) => ({
      tournament,
      roster: [],
      availableProfiles: [],
      availableProfilesError: loadError instanceof Error ? loadError.message : 'Control-center data failed to load.',
      availableProfilesSource: 'page fallback after getTournamentControlCenterData error',
      loaderDebug: [
        {
          query: 'page loader fallback',
          ok: false,
          message: loadError instanceof Error ? loadError.message : 'Control-center data failed to load.',
        },
      ],
      teams: [],
      pairings: [],
      playGroups: [],
      stablefordSpecialHoleRules: [],
      birdiePotAddon: null,
      eventAddOns: [],
      competitions: [],
      matchPlayMatches: [],
      birdiePotResults: {
        enabled: tournament.birdie_pot_enabled === true,
        buy_in_amount: Number(tournament.birdie_pot_amount ?? 0),
        entered_players_count: 0,
        total_pot_size: 0,
        entered_players: [],
        birdie_makers: [],
        winner_group: [],
      },
      ryderCup: {
        event: null,
        teams: [],
        teamMembers: [],
        sessions: [],
        matches: [],
      },
    })),
    getOwnedTournamentRoundSummaries(user.id, id).catch(() => []),
    getTournamentLiveLeaderboard(user.id, id).catch(() => []),
  ])

  const activePlayers = (data.roster ?? []).filter((player: any) => player.is_active)
  const pendingRounds = rounds.filter((round) => round.status === 'pending_confirmation')
  const disputedRounds = rounds.filter((round) => round.status === 'disputed')
  const playGroups = data.playGroups ?? []
  const teams = data.teams ?? []
  const pairings = data.pairings ?? []
  const competitions = data.competitions ?? []
  const strokeCompetitionResults = buildStrokeCompetitionResultSections({
    competitions,
    leaderboardRows: liveRows,
    roster: data.roster ?? [],
  })
  const visibleError = notice ? '' : error
  const isRyderCupTournament = Boolean(data.ryderCup?.event)
  const settingsViews = settingsViewsForTournament(data.tournament).filter((item) => (
    !isRyderCupTournament || ['basics', 'details', 'scoring'].includes(item.view)
  ))
  const settingsView = (SETTINGS_VIEWS as readonly string[]).includes(view) && settingsViews.some((item) => item.view === view) ? view : 'basics'
  const requestedSection = normalizeTopSection(view)
  const activeSection = isRyderCupTournament
    ? ['players', 'settings', 'ryder-cup-sessions', 'ryder-cup-scoreboard', 'ryder-cup'].includes(requestedSection)
      ? requestedSection
      : 'ryder-cup'
    : requestedSection

  let content = (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.8fr)]">
        <AdminCard>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Overview</div>
              <div className="mt-2 text-2xl font-black text-[#18341D]">Tournament summary</div>
              <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                {data.tournament.description || 'Use the action bar above to manage players, rounds, disputes, leaderboard, and tournament settings.'}
              </div>
            </div>
            <Link href={`/tournaments/${data.tournament.id}?view=basics`}>
              <AdminButton>Edit Tournament</AdminButton>
            </Link>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <SmallStat label="Players" value={activePlayers.length} note="Active rostered players" />
            <SmallStat label="Rounds" value={rounds.length} note={`${pendingRounds.length} pending, ${disputedRounds.length} disputed`} />
            <SmallStat label="Invite Code" value={data.tournament.invite_code || 'Auto'} note={data.tournament.invite_code ? 'Ready to share' : 'Generated when needed'} />
            <SmallStat label="Confirmation" value={data.tournament.confirmation_rule || 'Not set'} note="Current round confirmation rule" />
            <SmallStat label="Competitions" value={competitions.length} note={`${competitions.filter((competition: any) => competition.is_active).length} active definitions`} />
          </div>
        </AdminCard>

        <AdminCard>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Tournament details</div>
          <div className="mt-4 grid gap-3">
            <SmallStat label="Status" value={data.tournament.status || 'draft'} />
            <SmallStat label="Date range" value={formatDateRange(data.tournament.start_date, data.tournament.end_date)} />
            <SmallStat label="Format" value={isRyderCupTournament ? 'Ryder Cup' : formatTournamentFormat(data.tournament.format_type || 'individual_stroke_play')} />
            <SmallStat label="Leaderboard" value={liveRows.length > 0 ? 'Live rows available' : 'Waiting for scores'} />
          </div>
        </AdminCard>
      </div>

      <CompetitionsOverviewCard
        tournament={data.tournament}
        competitions={competitions}
        eventAddOns={data.eventAddOns ?? []}
        strokeCompetitionResults={strokeCompetitionResults}
        matchPlayMatches={data.matchPlayMatches ?? []}
        ryderCup={data.ryderCup}
      />

    </div>
  )

  if (activeSection === 'players') {
    content = isRyderCupTournament ? (
      <div className="space-y-5">
        <TournamentAdminControlCenter data={data} view="players" rosterTab={roster_tab} showNav={false} playersAddOnly hidePlayerManagementTools />
        <RyderCupSetup
          tournament={data.tournament}
          roster={data.roster ?? []}
          ryderCup={data.ryderCup}
          matchPlayMatches={data.matchPlayMatches ?? []}
          section="teams"
          hideTeamNameEditor
          saveTeamsAction={saveRyderCupTeamsAction}
          assignTeamMemberAction={assignRyderCupTeamMemberAction}
          removeTeamMemberAction={removeRyderCupTeamMemberAction}
          repairTeamsAction={repairRyderCupDefaultTeamsAction}
        />
      </div>
    ) : <TournamentAdminControlCenter data={data} view="players" rosterTab={roster_tab} showNav={false} />
  }

  if (activeSection === 'tee-sheet') {
    const teeSheetItems =
      data.tournament.format_type === 'individual_stroke_play'
        ? playGroups.length
        : Math.max(teams.length, pairings.length)

    content = (
      <div className="space-y-5">
        <AdminCard>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Tee Sheet</div>
          <div className="mt-2 text-2xl font-black text-[#18341D]">Create and manage tournament tee times, groups, and starting assignments.</div>
          <div className="mt-2 text-sm leading-6 text-[#5F655C]">
            Build the tee sheet, adjust starting holes, and keep the tournament lineup organized from one place.
          </div>
        </AdminCard>

        {teeSheetItems === 0 ? (
          <AdminCard>
            <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm leading-6 text-[#5F655C]">
              No tee sheet has been created yet.
              <br />
              Create tee times or groups to begin organizing this tournament.
            </div>
          </AdminCard>
        ) : null}

        <TournamentAdminControlCenter data={data} view="tee-sheet" rosterTab={roster_tab} showNav={false} />
      </div>
    )
  }

  if (activeSection === 'rounds') {
    content = (
      <div className="space-y-5">
        <AdminCard>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Rounds</div>
              <div className="mt-2 text-2xl font-black text-[#18341D]">Tournament rounds</div>
              <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                Review submitted round activity without leaving the tournament workflow.
              </div>
            </div>
            <Link href={`/tournaments/${data.tournament.id}/rounds`}>
              <AdminButton variant="secondary">Open Full Rounds Page</AdminButton>
            </Link>
          </div>
        </AdminCard>

        {rounds.length === 0 ? (
          <AdminCard>
            <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm leading-6 text-[#5F655C]">
              No tournament rounds yet.
            </div>
          </AdminCard>
        ) : (
          <div className="grid gap-4">
            {rounds.map((round) => (
              <AdminCard key={round.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-lg font-black text-[#18341D]">{round.round_date || 'Date not set'}</div>
                    <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                      {round.course_name || 'Course not set'} Â· {round.round_mode || 'Round mode not set'}
                    </div>
                  </div>
                  <span className={`rounded-full px-3 py-2 text-xs font-bold uppercase tracking-[0.16em] ${statusTone(round.status)}`}>
                    {round.status || 'unknown'}
                  </span>
                </div>
                <div className="mt-4 grid gap-3 md:grid-cols-3">
                  <SmallStat label="Players" value={round.player_count ?? 0} />
                  <SmallStat label="Scores" value={round.has_score_data ? 'Saved' : 'Not entered'} />
                  <SmallStat label="Last update" value={round.updated_at ? String(round.updated_at).slice(0, 10) : 'Not updated'} />
                </div>
              </AdminCard>
            ))}
          </div>
        )}
      </div>
    )
  }

  if (activeSection === 'leaderboard') {
    content = (
      <div className="space-y-5">
        <AdminCard>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Leaderboard</div>
              <div className="mt-2 text-2xl font-black text-[#18341D]">Tournament scoring view</div>
              <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                {liveRows.length > 0
                  ? 'Live ranking data is available for this tournament.'
                  : 'Leaderboard will appear once scores are available.'}
              </div>
            </div>
            <Link href={`/tournaments/${data.tournament.id}/live`}>
              <AdminButton variant="secondary">Open Full Leaderboard</AdminButton>
            </Link>
          </div>
        </AdminCard>

        <StrokeCompetitionResultsCard sections={strokeCompetitionResults} />

        {liveRows.length === 0 ? (
          <AdminCard>
            <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm leading-6 text-[#5F655C]">
              Leaderboard will appear once scores are available.
            </div>
          </AdminCard>
        ) : (
          <AdminCard>
            <div className="grid gap-3">
              {liveRows.slice(0, 12).map((row: any, index: number) => (
                <div key={`${row.entity_id ?? row.user_id ?? index}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
                  <div className="min-w-0">
                    <div className="text-sm font-bold uppercase tracking-[0.14em] text-[#8A857B]">#{row.overall_rank ?? index + 1}</div>
                    <div className="mt-1 truncate text-lg font-black text-[#18341D]">{playerLabel(row)}</div>
                    <div className="mt-1 text-sm text-[#5F655C]">
                      {row.flight_name || 'Overall'} Â· {row.thru_label || 'Not started'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold uppercase tracking-[0.14em] text-[#8A857B]">Score</div>
                    <div className="mt-1 text-2xl font-black text-[#18341D]">{row.current_total_score ?? 0}</div>
                  </div>
                </div>
              ))}
            </div>
          </AdminCard>
        )}

        <UserScoredResultsCard tournament={data.tournament} competitions={competitions} />
      </div>
    )
  }

  if (activeSection === 'competitions') {
    content = (
      <TournamentCompetitionsBuilder
        tournamentId={data.tournament.id}
        competitions={competitions}
        eventAddOns={data.eventAddOns ?? []}
        tournament={data.tournament}
        roster={data.roster ?? []}
        strokeCompetitionResults={strokeCompetitionResults}
        matchPlayMatches={data.matchPlayMatches ?? []}
        legacyEventAddOnsRedirect={view === 'event-add-ons'}
        createAction={createTournamentCompetitionAction}
        updateAction={updateTournamentCompetitionAction}
        createMatchPlayMatchAction={createTournamentMatchPlayMatchAction}
        generateBracketAction={generateTournamentMatchPlayBracketAction}
        overrideBracketWinnerAction={overrideTournamentBracketMatchWinnerAction}
        removeMatchAction={removeTournamentMatchAction}
        saveUserScoredSetupAction={saveUserScoredCompetitionSetupAction}
        saveUserScoredWinnersAction={saveUserScoredCompetitionWinnersAction}
        addQualifierAction={addCompetitionQualifierAction}
        removeQualifierAction={removeCompetitionQualifierAction}
        pickRandomWinnerAction={pickCompetitionRandomWinnerAction}
        deactivateAction={deactivateTournamentCompetitionAction}
        removeAction={removeTournamentCompetitionAction}
      />
    )
  }

  if (activeSection === 'ryder-cup') {
    content = (
      <RyderCupSetup
        tournament={data.tournament}
        roster={data.roster ?? []}
        ryderCup={data.ryderCup}
        matchPlayMatches={data.matchPlayMatches ?? []}
        section="main"
        createEventAction={createRyderCupEventAction}
        saveTeamsAction={saveRyderCupTeamsAction}
        assignTeamMemberAction={assignRyderCupTeamMemberAction}
        removeTeamMemberAction={removeRyderCupTeamMemberAction}
        repairTeamsAction={repairRyderCupDefaultTeamsAction}
        createSessionAction={createRyderCupSessionAction}
        createSinglesMatchAction={createRyderCupSinglesMatchAction}
      />
    )
  }

  if (activeSection === 'ryder-cup-sessions') {
    content = (
      <RyderCupSetup
        tournament={data.tournament}
        roster={data.roster ?? []}
        ryderCup={data.ryderCup}
        matchPlayMatches={data.matchPlayMatches ?? []}
        section="sessions"
        createSessionAction={createRyderCupSessionAction}
        createSinglesMatchAction={createRyderCupSinglesMatchAction}
      />
    )
  }

  if (activeSection === 'ryder-cup-scoreboard') {
    content = (
      <RyderCupSetup
        tournament={data.tournament}
        roster={data.roster ?? []}
        ryderCup={data.ryderCup}
        matchPlayMatches={data.matchPlayMatches ?? []}
        section="scoreboard"
      />
    )
  }

  if (activeSection === 'queues') {
    content = (
      <div className="grid gap-5 xl:grid-cols-2">
        <AdminCard>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Pending</div>
              <div className="mt-2 text-2xl font-black text-[#18341D]">Rounds awaiting confirmation</div>
            </div>
            <Link href={`/rounds/pending`}>
              <AdminButton variant="secondary">Open Global Queue</AdminButton>
            </Link>
          </div>
          <div className="mt-5 grid gap-3">
            {pendingRounds.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm leading-6 text-[#5F655C]">
                No pending rounds.
              </div>
            ) : (
              pendingRounds.map((round) => (
                <div key={round.id} className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
                  <div className="font-black text-[#18341D]">{round.round_date || 'Date not set'}</div>
                  <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                    {round.course_name || 'Course not set'} Â· Players: {round.player_count ?? 0}
                  </div>
                </div>
              ))
            )}
          </div>
        </AdminCard>

        <AdminCard>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Disputes</div>
              <div className="mt-2 text-2xl font-black text-[#18341D]">Rounds needing review</div>
            </div>
            <Link href={`/rounds/disputed`}>
              <AdminButton variant="secondary">Open Disputes Queue</AdminButton>
            </Link>
          </div>
          <div className="mt-5 grid gap-3">
            {disputedRounds.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm leading-6 text-[#5F655C]">
                No disputes to review.
              </div>
            ) : (
              disputedRounds.map((round) => (
                <div key={round.id} className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
                  <div className="font-black text-[#18341D]">{round.round_date || 'Date not set'}</div>
                  <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                    {round.course_name || 'Course not set'} Â· Players: {round.player_count ?? 0}
                  </div>
                </div>
              ))
            )}
          </div>
        </AdminCard>
      </div>
    )
  }

  if (activeSection === 'settings') {
    content = (
      <div className="space-y-5">
        <AdminCard>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Settings</div>
          <div className="mt-2 text-2xl font-black text-[#18341D]">Tournament configuration</div>
          <div className="mt-2 text-sm leading-6 text-[#5F655C]">
            Open one setup area at a time to keep edits focused and avoid an overloaded page.
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {settingsViews.map((item) => (
              <SecondaryActionLink
                key={item.view}
                href={topSectionHref(data.tournament.id, item.view)}
                label={item.label}
                active={settingsView === item.view}
              />
            ))}
          </div>
        </AdminCard>

        <TournamentAdminControlCenter data={data} view={settingsView} rosterTab={roster_tab} showNav={false} />
      </div>
    )
  }

  return (
    <AdminShell
      title="Tournament Management"
      subtitle="Manage players, rounds, scoring, and tournament setup without leaving the admin workflow."
    >
      {notice ? (
        <div className="mb-6 rounded-2xl border border-[#C8DEC7] bg-[#EDF8EE] px-4 py-3 text-sm font-semibold text-[#1E6B34]">
          {notice}
        </div>
      ) : null}
      {visibleError ? (
        <div className="mb-6 rounded-2xl border border-[#F2C7C0] bg-[#FFF4F1] px-4 py-3 text-sm font-semibold text-[#8E2C20]">
          {visibleError}
        </div>
      ) : null}

      <div className="rounded-[28px] border border-[#DDD4C5] bg-[#FFFDF8] p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <Link href="/tournaments" className="inline-flex items-center text-sm font-semibold text-[#2D6233] hover:text-[#18341D]">
              Back to Tournaments
            </Link>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <h2 className="text-3xl font-black tracking-tight text-[#18341D]">{data.tournament.name}</h2>
              <span className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] ${statusTone(data.tournament.status)}`}>
                {data.tournament.status || 'draft'}
              </span>
            </div>
            <div className="mt-2 text-sm text-[#5F655C]">
              {formatDateRange(data.tournament.start_date, data.tournament.end_date)}
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          {isRyderCupTournament ? (
            <>
              <TopActionLink href={topSectionHref(data.tournament.id, 'ryder-cup')} label="Ryder Cup" active={activeSection === 'ryder-cup'} />
              <TopActionLink href={topSectionHref(data.tournament.id, 'players')} label="Players & Teams" active={activeSection === 'players'} />
              <TopActionLink href={topSectionHref(data.tournament.id, 'ryder-cup-sessions')} label="Sessions / Matches" active={activeSection === 'ryder-cup-sessions'} />
              <TopActionLink href={topSectionHref(data.tournament.id, 'ryder-cup-scoreboard')} label="Scoreboard" active={activeSection === 'ryder-cup-scoreboard'} />
              <TopActionLink href={topSectionHref(data.tournament.id, settingsView)} label="Settings" active={activeSection === 'settings'} />
            </>
          ) : (
            <>
              <TopActionLink href={topSectionHref(data.tournament.id, 'overview')} label="Overview" active={activeSection === 'overview'} />
              <TopActionLink href={topSectionHref(data.tournament.id, 'players')} label="Players" active={activeSection === 'players'} />
              <TopActionLink href={topSectionHref(data.tournament.id, 'tee-sheet')} label="Tee Sheet" active={activeSection === 'tee-sheet'} />
              <TopActionLink href={topSectionHref(data.tournament.id, 'rounds')} label="Rounds" active={activeSection === 'rounds'} />
              <TopActionLink href={topSectionHref(data.tournament.id, 'leaderboard')} label="Leaderboard" active={activeSection === 'leaderboard'} />
              <TopActionLink href={topSectionHref(data.tournament.id, 'competitions')} label="Competitions" active={activeSection === 'competitions'} />
              <TopActionLink href={topSectionHref(data.tournament.id, 'queues')} label="Pending / Disputes" active={activeSection === 'queues'} />
              <TopActionLink href={topSectionHref(data.tournament.id, settingsView)} label="Settings" active={activeSection === 'settings'} />
            </>
          )}
        </div>
      </div>

      <div className="mt-6">
        {content}
      </div>
    </AdminShell>
  )
}

