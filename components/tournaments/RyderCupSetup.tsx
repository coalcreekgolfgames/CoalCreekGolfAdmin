'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { AdminButton } from '@/components/AdminButton'
import { AdminCard } from '@/components/AdminCard'
import type { RyderCupControlData, RyderCupMatch, RyderCupSession, RyderCupTeam, TournamentMatch } from '@/lib/queries/admin'

type Props = {
  tournament: any
  roster: any[]
  ryderCup: RyderCupControlData | null | undefined
  matchPlayMatches: TournamentMatch[]
  section?: 'full' | 'main' | 'teams' | 'sessions' | 'scoreboard'
  hideTeamNameEditor?: boolean
  createEventAction?: (formData: FormData) => Promise<void>
  saveTeamsAction?: (formData: FormData) => Promise<void>
  assignTeamMemberAction?: (formData: FormData) => Promise<void>
  removeTeamMemberAction?: (formData: FormData) => Promise<void>
  repairTeamsAction?: (formData: FormData) => Promise<void>
  createSessionAction?: (formData: FormData) => Promise<void>
  createSinglesMatchAction?: (formData: FormData) => Promise<void>
}

function playerName(playerOrProfile: any) {
  const player = playerOrProfile ?? {}
  const profile = player.profile ?? player.profiles ?? player
  const fullName = `${profile?.first_name ?? ''} ${profile?.last_name ?? ''}`.trim()
  return player.display_name || player.guest_name || profile?.display_name || fullName || player.email || profile?.email || 'Guest Player'
}

function playerLabelById(tournamentPlayerId: string | null | undefined, roster: any[]) {
  if (!tournamentPlayerId) return 'Player pending'
  const player = roster.find((row) => row.id === tournamentPlayerId)
  return player ? playerName(player) : 'Player pending'
}

function teamNameById(teamId: string | null | undefined, teams: RyderCupTeam[]) {
  if (!teamId) return 'Team'
  return teams.find((team) => team.id === teamId)?.name ?? 'Team'
}

function matchTournamentRow(match: RyderCupMatch, matchPlayMatches: TournamentMatch[]) {
  if (!match.tournament_match_id) return null
  return matchPlayMatches.find((row) => row.id === match.tournament_match_id) ?? null
}

function matchStatus(match: RyderCupMatch, matchPlayMatches: TournamentMatch[]) {
  const linked = matchTournamentRow(match, matchPlayMatches)
  return linked?.status ?? match.status ?? 'scheduled'
}

function statusCount(matches: RyderCupMatch[], matchPlayMatches: TournamentMatch[], status: string) {
  return matches.filter((match) => matchStatus(match, matchPlayMatches) === status).length
}

function sortTeams(teams: RyderCupTeam[]) {
  return [...teams].sort((a, b) => {
    const aOrder = a.display_order ?? 999
    const bOrder = b.display_order ?? 999
    if (aOrder !== bOrder) return aOrder - bOrder
    return a.name.localeCompare(b.name)
  })
}

function sortSessions(sessions: RyderCupSession[]) {
  return [...sessions].sort((a, b) => {
    const aOrder = a.session_order ?? 999
    const bOrder = b.session_order ?? 999
    if (aOrder !== bOrder) return aOrder - bOrder
    return a.name.localeCompare(b.name)
  })
}

function sortMatches(matches: RyderCupMatch[]) {
  return [...matches].sort((a, b) => {
    const aOrder = a.match_order ?? 999
    const bOrder = b.match_order ?? 999
    if (aOrder !== bOrder) return aOrder - bOrder
    return String(a.created_at ?? '').localeCompare(String(b.created_at ?? ''))
  })
}

function numberValue(value: number | null | undefined) {
  return Number.isFinite(Number(value)) ? Number(value) : 0
}

function StatBox({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">{label}</div>
      <div className="mt-2 text-xl font-black text-[#18341D]">{value}</div>
      {note ? <div className="mt-1 text-sm text-[#5F655C]">{note}</div> : null}
    </div>
  )
}

export function RyderCupSetup({
  tournament,
  roster,
  ryderCup,
  matchPlayMatches,
  section = 'full',
  hideTeamNameEditor = false,
  createEventAction,
  saveTeamsAction,
  assignTeamMemberAction,
  removeTeamMemberAction,
  repairTeamsAction,
  createSessionAction,
  createSinglesMatchAction,
}: Props) {
  const event = ryderCup?.event ?? null
  const activeRoster = roster.filter((player) => player.is_active)
  const teams = sortTeams(ryderCup?.teams ?? [])
  const teamA = teams.find((team) => team.team_key === 'team_a' || team.name.trim().toLowerCase() === 'team a') ?? teams[0] ?? null
  const teamB = teams.find((team) => team.team_key === 'team_b' || team.name.trim().toLowerCase() === 'team b') ?? teams.find((team) => team.id !== teamA?.id) ?? null
  const teamMembers = ryderCup?.teamMembers?.filter((member) => member.is_active !== false) ?? []
  const sessions = sortSessions(ryderCup?.sessions ?? [])
  const matches = sortMatches(ryderCup?.matches ?? [])
  const assignedPlayerIds = new Set(teamMembers.map((member) => member.tournament_player_id))
  const unassignedPlayers = activeRoster.filter((player) => !assignedPlayerIds.has(player.id))
  const assignedPlayersCount = activeRoster.filter((player) => assignedPlayerIds.has(player.id)).length
  const membersByTeamId = new Map<string, typeof teamMembers>()
  const teamIdByPlayerId = new Map<string, string>()

  for (const member of teamMembers) {
    const next = membersByTeamId.get(member.team_id) ?? []
    next.push(member)
    membersByTeamId.set(member.team_id, next)
    teamIdByPlayerId.set(member.tournament_player_id, member.team_id)
  }

  const teamAPoints = matches
    .filter((match) => !teamA || match.team_a_id === teamA.id || match.team_b_id === teamA.id)
    .reduce((total, match) => {
      if (teamA && match.team_b_id === teamA.id) return total + numberValue(match.team_b_points)
      return total + numberValue(match.team_a_points)
    }, 0)
  const teamBPoints = matches
    .filter((match) => !teamB || match.team_a_id === teamB.id || match.team_b_id === teamB.id)
    .reduce((total, match) => {
      if (teamB && match.team_a_id === teamB.id) return total + numberValue(match.team_a_points)
      return total + numberValue(match.team_b_points)
    }, 0)
  const showOverview = section === 'full' || section === 'main' || section === 'scoreboard'
  const showTeams = section === 'full' || section === 'teams'
  const showSessions = section === 'full' || section === 'main' || section === 'sessions'
  const sessionSummaryOnly = section === 'main'
  const sessionReturnView = section === 'sessions' || section === 'full' ? 'ryder-cup-sessions' : 'ryder-cup'
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null)
  const [singlesMatchErrors, setSinglesMatchErrors] = useState<Record<string, string>>({})
  const selectedPlayerTeamId = selectedPlayerId ? teamIdByPlayerId.get(selectedPlayerId) ?? null : null
  const selectedMember = selectedPlayerId ? teamMembers.find((member) => member.tournament_player_id === selectedPlayerId) ?? null : null

  const selectPlayer = (playerId: string) => {
    setSelectedPlayerId((current) => current === playerId ? null : playerId)
  }

  const renderAssignForm = (team: RyderCupTeam | null, label: string, variant: 'primary' | 'secondary' = 'primary') => {
    if (!event || !selectedPlayerId || !team?.id || !assignTeamMemberAction) return null
    if (selectedPlayerTeamId === team.id) return null

    return (
      <form action={assignTeamMemberAction}>
        <input type="hidden" name="tournament_id" value={tournament.id} />
        <input type="hidden" name="event_id" value={event.id} />
        <input type="hidden" name="team_id" value={team.id} />
        <input type="hidden" name="tournament_player_id" value={selectedPlayerId} />
        <input type="hidden" name="return_view" value="players" />
        <AdminButton type="submit" variant={variant === 'secondary' ? 'secondary' : undefined} className="w-full px-3 py-2 text-xs">{label}</AdminButton>
      </form>
    )
  }

  const renderUnassignForm = () => {
    if (!event || !selectedMember?.id || !removeTeamMemberAction) return null

    return (
      <form action={removeTeamMemberAction}>
        <input type="hidden" name="tournament_id" value={tournament.id} />
        <input type="hidden" name="event_id" value={event.id} />
        <input type="hidden" name="member_id" value={selectedMember.id} />
        <input type="hidden" name="return_view" value="players" />
        <AdminButton type="submit" variant="secondary" className="w-full px-3 py-2 text-xs">Unassign</AdminButton>
      </form>
    )
  }

  const renderUnassignedPlayerActions = (playerId: string) => {
    if (selectedPlayerId !== playerId || selectedPlayerTeamId) return null

    return (
      <div className="mt-2 grid gap-2 rounded-2xl border border-[#D7D0C2] bg-[#FCFBF7] px-3 py-3">
        {renderAssignForm(teamA, `Add to ${teamA?.name ?? 'Team A'}`)}
        {renderAssignForm(teamB, `Add to ${teamB?.name ?? 'Team B'}`, 'secondary')}
      </div>
    )
  }

  const renderAssignedPlayerActions = (member: { tournament_player_id: string }, otherTeam: RyderCupTeam | null, fallbackLabel: string) => {
    if (selectedPlayerId !== member.tournament_player_id) return null

    return (
      <div className="mt-2 grid gap-2 rounded-2xl border border-[#D7D0C2] bg-[#FCFBF7] px-3 py-3">
        {renderAssignForm(otherTeam, `Move to ${otherTeam?.name ?? fallbackLabel}`)}
        {renderUnassignForm()}
      </div>
    )
  }

  const handleSinglesMatchSubmit = (event: FormEvent<HTMLFormElement>, sessionId: string, hasTeamAPlayers: boolean, hasTeamBPlayers: boolean) => {
    const formData = new FormData(event.currentTarget)
    const teamAPlayerId = String(formData.get('team_a_player_id') ?? '').trim()
    const teamBPlayerId = String(formData.get('team_b_player_id') ?? '').trim()

    let message = ''
    if (!hasTeamAPlayers || !hasTeamBPlayers) {
      message = 'Add players to Team A and Team B before creating Singles matches.'
    } else if (!teamAPlayerId || !teamBPlayerId) {
      message = 'Choose one Team A player and one Team B player.'
    } else if (teamAPlayerId === teamBPlayerId) {
      message = 'Choose two different players.'
    }

    if (message) {
      event.preventDefault()
      setSinglesMatchErrors((current) => ({ ...current, [sessionId]: message }))
      return
    }

    setSinglesMatchErrors((current) => {
      const next = { ...current }
      delete next[sessionId]
      return next
    })
  }

  if (!event) {
    return (
      <div className="space-y-5">
        <AdminCard>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Ryder Cup</div>
          <div className="mt-2 text-2xl font-black text-[#18341D]">Create Ryder Cup setup</div>
          <div className="mt-2 text-sm leading-6 text-[#5F655C]">
            Start one Ryder Cup event for this tournament. The first save creates the event and two default teams.
          </div>
          {createEventAction ? (
            <form action={createEventAction} className="mt-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
              <input type="hidden" name="tournament_id" value={tournament.id} />
              <input type="hidden" name="return_view" value="ryder-cup" />
              <input name="name" defaultValue="Ryder Cup" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
              <AdminButton type="submit">Create Ryder Cup Event</AdminButton>
            </form>
          ) : null}
        </AdminCard>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {showOverview ? <AdminCard>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Ryder Cup</div>
            <div className="mt-2 text-2xl font-black text-[#18341D]">{event.name || 'Ryder Cup'}</div>
            <div className="mt-2 text-sm leading-6 text-[#5F655C]">
              Team A vs Team B. Captains assign players to each side, build sessions, and choose which players face each other. Match points feed the team scoreboard.
            </div>
          </div>
          <span className="rounded-full bg-[#E5F5E8] px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-[#1E6B34]">
            {event.status ?? 'draft'}
          </span>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          <StatBox label={teamA?.name ?? 'Team A'} value={teamAPoints} note="Total Ryder Cup points" />
          <StatBox label={teamB?.name ?? 'Team B'} value={teamBPoints} note="Total Ryder Cup points" />
          <StatBox label="Scheduled" value={statusCount(matches, matchPlayMatches, 'scheduled')} />
          <StatBox label="Active" value={statusCount(matches, matchPlayMatches, 'active')} />
          <StatBox label="Completed" value={statusCount(matches, matchPlayMatches, 'complete')} />
        </div>
      </AdminCard> : null}

      {showTeams ? <AdminCard>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Ryder Cup</div>
            <div className="mt-2 text-2xl font-black text-[#18341D]">Ryder Cup Assignment</div>
            <div className="mt-2 text-sm leading-6 text-[#5F655C]">
              Select a player, then add, move, or unassign them from Team A or Team B.
            </div>
          </div>
          {selectedPlayerId ? (
            <div className="rounded-2xl border border-[#D7D0C2] bg-[#FCFBF7] px-4 py-3 text-sm">
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Selected</div>
              <div className="mt-1 font-black text-[#18341D]">{playerLabelById(selectedPlayerId, roster)}</div>
            </div>
          ) : null}
        </div>

        {teams.length < 2 && repairTeamsAction ? (
          <div className="mt-5 rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4">
            <div className="text-sm text-[#5F655C]">Team A and Team B are required. Create default Ryder Cup teams.</div>
            <form action={repairTeamsAction} className="mt-3">
              <input type="hidden" name="tournament_id" value={tournament.id} />
              <input type="hidden" name="event_id" value={event.id} />
              <input type="hidden" name="return_view" value="players" />
              <AdminButton type="submit" variant="secondary">Create Team A / Team B</AdminButton>
            </form>
          </div>
        ) : null}

        <div className="mt-5 grid gap-3 rounded-2xl bg-[#F6F1E8] p-3 md:grid-cols-2">
          <div className="rounded-xl bg-white px-4 py-3">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Unassigned</div>
            <div className="mt-1 text-sm font-semibold text-[#18341D]">
              {unassignedPlayers.length} tournament player{unassignedPlayers.length === 1 ? '' : 's'} not on Team A or Team B
            </div>
          </div>
          <div className="rounded-xl bg-white px-4 py-3">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Assigned</div>
            <div className="mt-1 text-sm font-semibold text-[#18341D]">
              {assignedPlayersCount} tournament player{assignedPlayersCount === 1 ? '' : 's'} on Team A or Team B
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-3">
          <section className="rounded-2xl border border-[#E1D9CA] bg-[#FCFBF7] px-4 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Pool</div>
              <div className="mt-2 text-xl font-black text-[#18341D]">Unassigned Players</div>
            </div>
            <StatBox label="Players" value={unassignedPlayers.length} />
          </div>
          <div className="mt-4 grid gap-3">
            {unassignedPlayers.length > 0 ? unassignedPlayers.map((player) => (
              <div key={player.id}>
                <button
                  type="button"
                  onClick={() => selectPlayer(player.id)}
                  className={`w-full rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition ${
                    selectedPlayerId === player.id
                      ? 'border-[#18341D] bg-[#E8F3E9] text-[#18341D]'
                      : 'border-[#E1D9CA] bg-white text-[#18341D] hover:bg-[#F7F4EC]'
                  }`}
                >
                  {playerName(player)}
                </button>
                {renderUnassignedPlayerActions(player.id)}
              </div>
            )) : (
              <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm text-[#5F655C]">
                All active tournament players are assigned to a Ryder Cup team.
              </div>
            )}
          </div>
          </section>

        {[
          { key: 'team-a', label: teamA?.name ?? 'Team A', team: teamA, otherTeam: teamB },
          { key: 'team-b', label: teamB?.name ?? 'Team B', team: teamB, otherTeam: teamA },
        ].map(({ key, label, team, otherTeam }) => {
          const members = team ? [...(membersByTeamId.get(team.id) ?? [])].sort((a, b) => (a.member_order ?? 999) - (b.member_order ?? 999)) : []

          return (
            <section key={key} className="rounded-2xl border border-[#E1D9CA] bg-[#FCFBF7] px-4 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Ryder Cup Side</div>
                  <div className="mt-2 text-xl font-black text-[#18341D]">{label}</div>
                </div>
                <StatBox label="Players" value={members.length} />
              </div>

              {!team ? (
                <div className="mt-4 rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm text-[#5F655C]">
                  This side needs its default team row.
                </div>
              ) : null}

              <div className="mt-4 grid gap-3">
                {members.length > 0 ? members.map((member) => (
                  <div key={member.id}>
                    <button
                      type="button"
                      onClick={() => selectPlayer(member.tournament_player_id)}
                      className={`w-full rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition ${
                        selectedPlayerId === member.tournament_player_id
                          ? 'border-[#18341D] bg-[#E8F3E9] text-[#18341D]'
                          : 'border-[#E1D9CA] bg-white text-[#18341D] hover:bg-[#F7F4EC]'
                      }`}
                    >
                      {playerLabelById(member.tournament_player_id, roster)}
                    </button>
                    {renderAssignedPlayerActions(member, otherTeam, key === 'team-a' ? 'Team B' : 'Team A')}
                  </div>
                )) : (
                  <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm text-[#5F655C]">No players assigned.</div>
                )}
              </div>
            </section>
          )
        })}
        </div>
      </AdminCard> : null}

      {showSessions ? <AdminCard>
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Session Build</div>
        <div className="mt-2 text-sm leading-6 text-[#5F655C]">
          Captains choose Team A vs Team B matchups inside each session. Singles uses one Team A player against one Team B player.
        </div>
        {createSessionAction ? <form action={createSessionAction} className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_12rem_12rem_auto]">
          <input type="hidden" name="tournament_id" value={tournament.id} />
          <input type="hidden" name="event_id" value={event.id} />
          <input type="hidden" name="return_view" value="ryder-cup" />
          <input name="name" placeholder="Session name" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
          <select name="match_format" defaultValue="singles" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">
            <option value="singles">Singles</option>
            <option value="four_ball" disabled>Four-Ball - Coming Later</option>
            <option value="foursomes" disabled>Foursomes - Coming Later</option>
            <option value="scramble" disabled>Scramble - Coming Later</option>
          </select>
          <input type="date" name="scheduled_date" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
          <AdminButton type="submit">Create Session</AdminButton>
        </form> : null}
      </AdminCard> : null}

      {showSessions ? <div className="grid gap-5">
        {sessions.length > 0 ? sessions.map((session) => {
          const sessionMatches = matches.filter((match) => match.session_id === session.id)
          const isSingles = (session.match_format ?? session.session_type ?? 'singles') === 'singles'
          const teamAMembers = teamA ? membersByTeamId.get(teamA.id) ?? [] : []
          const teamBMembers = teamB ? membersByTeamId.get(teamB.id) ?? [] : []
          const canCreateSingles = teamAMembers.length > 0 && teamBMembers.length > 0
          const sessionTeamAPoints = sessionMatches.reduce((total, match) => total + numberValue(match.team_a_points), 0)
          const sessionTeamBPoints = sessionMatches.reduce((total, match) => total + numberValue(match.team_b_points), 0)

          return (
            <AdminCard key={session.id}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Session</div>
                  <div className="mt-1 text-xl font-black text-[#18341D]">{session.name}</div>
                  <div className="mt-1 text-sm text-[#5F655C]">
                    {(session.match_format ?? session.session_type ?? 'singles').replaceAll('_', ' ')}
                    {session.scheduled_date ? ` - ${session.scheduled_date}` : ''}
                  </div>
                </div>
                <div className="text-right text-sm font-semibold text-[#18341D]">
                  {teamA?.name ?? 'Team A'} {sessionTeamAPoints} - {sessionTeamBPoints} {teamB?.name ?? 'Team B'}
                </div>
              </div>

              {sessionSummaryOnly ? (
                <div className="mt-5 grid gap-4 md:grid-cols-[repeat(4,minmax(0,1fr))_auto] md:items-end">
                  <StatBox label="Matches" value={sessionMatches.length} />
                  <StatBox label="Scheduled" value={sessionMatches.filter((match) => matchStatus(match, matchPlayMatches) === 'scheduled').length} />
                  <StatBox label="Active" value={sessionMatches.filter((match) => matchStatus(match, matchPlayMatches) === 'active').length} />
                  <StatBox label="Completed" value={sessionMatches.filter((match) => matchStatus(match, matchPlayMatches) === 'complete').length} />
                  <Link href={`/tournaments/${tournament.id}?view=ryder-cup-sessions`} className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-[#21452A] bg-[#21452A] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#2D6233]">
                    Manage Matchups
                  </Link>
                </div>
              ) : null}

              {!sessionSummaryOnly && isSingles && teamA && teamB && createSinglesMatchAction ? (
                <div className="mt-5">
                  {!canCreateSingles ? (
                    <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm text-[#5F655C]">
                      Add players to Team A and Team B before creating Singles matches.
                    </div>
                  ) : (
                    <form
                      action={createSinglesMatchAction}
                      onSubmit={(event) => handleSinglesMatchSubmit(event, session.id, teamAMembers.length > 0, teamBMembers.length > 0)}
                      className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_12rem_auto]"
                    >
                      <input type="hidden" name="tournament_id" value={tournament.id} />
                      <input type="hidden" name="event_id" value={event.id} />
                      <input type="hidden" name="session_id" value={session.id} />
                      <input type="hidden" name="team_a_id" value={teamA.id} />
                      <input type="hidden" name="team_b_id" value={teamB.id} />
                      <input type="hidden" name="return_view" value={sessionReturnView} />
                      <select name="team_a_player_id" defaultValue="" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">
                        <option value="" disabled>{teamA.name} player</option>
                        {teamAMembers.map((member) => (
                          <option key={`${session.id}-a-${member.tournament_player_id}`} value={member.tournament_player_id}>
                            {playerLabelById(member.tournament_player_id, roster)}
                          </option>
                        ))}
                      </select>
                      <select name="team_b_player_id" defaultValue="" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">
                        <option value="" disabled>{teamB.name} player</option>
                        {teamBMembers.map((member) => (
                          <option key={`${session.id}-b-${member.tournament_player_id}`} value={member.tournament_player_id}>
                            {playerLabelById(member.tournament_player_id, roster)}
                          </option>
                        ))}
                      </select>
                      <select name="scoring_mode" defaultValue="gross" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">
                        <option value="gross">Gross</option>
                        <option value="net">Net</option>
                      </select>
                      <AdminButton type="submit">Create Singles Match</AdminButton>
                    </form>
                  )}
                  {singlesMatchErrors[session.id] ? (
                    <div className="mt-3 rounded-2xl border border-[#F2C7C0] bg-[#FFF4F1] px-4 py-3 text-sm font-semibold text-[#8E2C20]">
                      {singlesMatchErrors[session.id]}
                    </div>
                  ) : null}
                </div>
              ) : !sessionSummaryOnly ? (
                <div className="mt-5 rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm text-[#5F655C]">
                  Match creation for this format is coming later.
                </div>
              ) : null}

              {!sessionSummaryOnly ? <div className="mt-5 grid gap-3">
                {sessionMatches.length > 0 ? sessionMatches.map((match) => {
                  const linked = matchTournamentRow(match, matchPlayMatches)
                  const teamAPlayerId = match.team_a_player_id ?? match.team_a_player_1_id ?? linked?.player_a_participant_id
                  const teamBPlayerId = match.team_b_player_id ?? match.team_b_player_1_id ?? linked?.player_b_participant_id

                  return (
                    <div key={match.id} className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
                      <div className="text-sm font-black text-[#18341D]">
                        {teamNameById(match.team_a_id, teams)}: {playerLabelById(teamAPlayerId, roster)} vs {teamNameById(match.team_b_id, teams)}: {playerLabelById(teamBPlayerId, roster)}
                      </div>
                      <div className="mt-1 text-sm text-[#5F655C]">
                        {matchStatus(match, matchPlayMatches)} - Ryder points {numberValue(match.team_a_points)} - {numberValue(match.team_b_points)}
                      </div>
                      <div className="mt-1 text-xs font-semibold uppercase tracking-[0.14em] text-[#8A857B]">
                        Linked match: {match.tournament_match_id ?? 'not linked'}
                      </div>
                    </div>
                  )
                }) : (
                  <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm text-[#5F655C]">No matches in this session yet.</div>
                )}
              </div> : null}
            </AdminCard>
          )
        }) : (
          <AdminCard>
            <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm text-[#5F655C]">
              No Ryder Cup sessions have been created yet.
            </div>
          </AdminCard>
        )}
      </div> : null}
    </div>
  )
}
