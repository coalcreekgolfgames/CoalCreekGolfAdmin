import { AdminButton } from '@/components/AdminButton'
import { AdminCard } from '@/components/AdminCard'
import type { RyderCupControlData, RyderCupMatch, RyderCupSession, RyderCupTeam, TournamentMatch } from '@/lib/queries/admin'

type Props = {
  tournament: any
  roster: any[]
  ryderCup: RyderCupControlData | null | undefined
  matchPlayMatches: TournamentMatch[]
  createEventAction: (formData: FormData) => Promise<void>
  saveTeamsAction: (formData: FormData) => Promise<void>
  assignTeamMemberAction: (formData: FormData) => Promise<void>
  removeTeamMemberAction: (formData: FormData) => Promise<void>
  createSessionAction: (formData: FormData) => Promise<void>
  createSinglesMatchAction: (formData: FormData) => Promise<void>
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
  createEventAction,
  saveTeamsAction,
  assignTeamMemberAction,
  removeTeamMemberAction,
  createSessionAction,
  createSinglesMatchAction,
}: Props) {
  const event = ryderCup?.event ?? null
  const activeRoster = roster.filter((player) => player.is_active)
  const teams = sortTeams(ryderCup?.teams ?? [])
  const teamA = teams[0] ?? null
  const teamB = teams[1] ?? null
  const teamMembers = ryderCup?.teamMembers?.filter((member) => member.is_active !== false) ?? []
  const sessions = sortSessions(ryderCup?.sessions ?? [])
  const matches = sortMatches(ryderCup?.matches ?? [])
  const assignedPlayerIds = new Set(teamMembers.map((member) => member.tournament_player_id))
  const unassignedPlayers = activeRoster.filter((player) => !assignedPlayerIds.has(player.id))
  const membersByTeamId = new Map<string, typeof teamMembers>()

  for (const member of teamMembers) {
    const next = membersByTeamId.get(member.team_id) ?? []
    next.push(member)
    membersByTeamId.set(member.team_id, next)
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

  if (!event) {
    return (
      <div className="space-y-5">
        <AdminCard>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Ryder Cup</div>
          <div className="mt-2 text-2xl font-black text-[#18341D]">Create Ryder Cup setup</div>
          <div className="mt-2 text-sm leading-6 text-[#5F655C]">
            Start one Ryder Cup event for this tournament. The first save creates the event and two default teams.
          </div>
          <form action={createEventAction} className="mt-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
            <input type="hidden" name="tournament_id" value={tournament.id} />
            <input type="hidden" name="return_view" value="ryder-cup" />
            <input name="name" defaultValue="Ryder Cup" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
            <AdminButton type="submit">Create Ryder Cup Event</AdminButton>
          </form>
        </AdminCard>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <AdminCard>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Ryder Cup</div>
            <div className="mt-2 text-2xl font-black text-[#18341D]">{event.name || 'Ryder Cup'}</div>
            <div className="mt-2 text-sm leading-6 text-[#5F655C]">
              Singles setup is wired to tournament matches. Four-Ball, Foursomes, and Scramble sessions can be planned here, with match creation coming later.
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
      </AdminCard>

      <AdminCard>
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Teams</div>
        <form action={saveTeamsAction} className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <input type="hidden" name="tournament_id" value={tournament.id} />
          <input type="hidden" name="event_id" value={event.id} />
          <input type="hidden" name="return_view" value="ryder-cup" />
          {teams.slice(0, 2).map((team) => (
            <input
              key={team.id}
              name={`team_name_${team.id}`}
              defaultValue={team.name}
              className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"
            />
          ))}
          <AdminButton type="submit">Save Teams</AdminButton>
        </form>
        {teams.length < 2 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm text-[#5F655C]">
            Two Ryder Cup teams were expected. Recreate the event or add team rows in the database before assigning players.
          </div>
        ) : null}
      </AdminCard>

      <div className="grid gap-5 xl:grid-cols-2">
        {teams.slice(0, 2).map((team) => {
          const members = [...(membersByTeamId.get(team.id) ?? [])].sort((a, b) => (a.member_order ?? 999) - (b.member_order ?? 999))

          return (
            <AdminCard key={team.id}>
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">{team.name}</div>
              <div className="mt-4 grid gap-3">
                {members.length > 0 ? members.map((member) => (
                  <div key={member.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E1D9CA] bg-white px-4 py-3">
                    <div className="font-semibold text-[#18341D]">{playerLabelById(member.tournament_player_id, roster)}</div>
                    <form action={removeTeamMemberAction}>
                      <input type="hidden" name="tournament_id" value={tournament.id} />
                      <input type="hidden" name="event_id" value={event.id} />
                      <input type="hidden" name="member_id" value={member.id} />
                      <input type="hidden" name="return_view" value="ryder-cup" />
                      <AdminButton type="submit" variant="secondary" className="px-3 py-2 text-xs">Remove</AdminButton>
                    </form>
                  </div>
                )) : (
                  <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm text-[#5F655C]">No players assigned.</div>
                )}
              </div>
              <form action={assignTeamMemberAction} className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
                <input type="hidden" name="tournament_id" value={tournament.id} />
                <input type="hidden" name="event_id" value={event.id} />
                <input type="hidden" name="team_id" value={team.id} />
                <input type="hidden" name="return_view" value="ryder-cup" />
                <select name="tournament_player_id" defaultValue="" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">
                  <option value="" disabled>Assign player</option>
                  {unassignedPlayers.map((player) => (
                    <option key={`${team.id}-${player.id}`} value={player.id}>{playerName(player)}</option>
                  ))}
                </select>
                <AdminButton type="submit">Assign</AdminButton>
              </form>
            </AdminCard>
          )
        })}
      </div>

      <AdminCard>
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Sessions</div>
        <form action={createSessionAction} className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_12rem_12rem_auto]">
          <input type="hidden" name="tournament_id" value={tournament.id} />
          <input type="hidden" name="event_id" value={event.id} />
          <input type="hidden" name="return_view" value="ryder-cup" />
          <input name="name" placeholder="Session name" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
          <select name="match_format" defaultValue="singles" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">
            <option value="singles">Singles</option>
            <option value="four_ball">Four-Ball later</option>
            <option value="foursomes">Foursomes later</option>
            <option value="scramble">Scramble later</option>
          </select>
          <input type="date" name="scheduled_date" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]" />
          <AdminButton type="submit">Create Session</AdminButton>
        </form>
      </AdminCard>

      <div className="grid gap-5">
        {sessions.length > 0 ? sessions.map((session) => {
          const sessionMatches = matches.filter((match) => match.session_id === session.id)
          const isSingles = (session.match_format ?? session.session_type ?? 'singles') === 'singles'
          const teamAMembers = teamA ? membersByTeamId.get(teamA.id) ?? [] : []
          const teamBMembers = teamB ? membersByTeamId.get(teamB.id) ?? [] : []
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

              {isSingles && teamA && teamB ? (
                <form action={createSinglesMatchAction} className="mt-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_12rem_auto]">
                  <input type="hidden" name="tournament_id" value={tournament.id} />
                  <input type="hidden" name="event_id" value={event.id} />
                  <input type="hidden" name="session_id" value={session.id} />
                  <input type="hidden" name="team_a_id" value={teamA.id} />
                  <input type="hidden" name="team_b_id" value={teamB.id} />
                  <input type="hidden" name="return_view" value="ryder-cup" />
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
                  <select name="scoring_mode" defaultValue="net" className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]">
                    <option value="net">Net</option>
                    <option value="gross">Gross</option>
                  </select>
                  <AdminButton type="submit">Create Singles</AdminButton>
                </form>
              ) : (
                <div className="mt-5 rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm text-[#5F655C]">
                  Match creation for this format is coming later.
                </div>
              )}

              <div className="mt-5 grid gap-3">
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
              </div>
            </AdminCard>
          )
        }) : (
          <AdminCard>
            <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm text-[#5F655C]">
              No Ryder Cup sessions have been created yet.
            </div>
          </AdminCard>
        )}
      </div>
    </div>
  )
}
