import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { AdminButton } from '@/components/AdminButton'
import { AdminCard } from '@/components/AdminCard'
import { AdminShell } from '@/components/AdminShell'
import { ConfirmSubmitButton } from '@/components/ConfirmSubmitButton'
import { RyderCupSetup } from '@/components/tournaments/RyderCupSetup'
import { requireAdmin } from '@/lib/auth/require-admin'
import { getOwnedTournamentById, getTournamentControlCenterData } from '@/lib/queries/admin'
import { getTournamentPlayers, searchUsersForTournamentAdd } from '@/lib/queries/players'
import {
  assignRyderCupTeamMemberAction,
  removeRyderCupTeamMemberAction,
  repairRyderCupDefaultTeamsAction,
  saveRyderCupTeamsAction,
} from '../actions'
import {
  addPlayerToTournamentAction,
  createManualPlayerToTournamentAction,
  removePlayerFromTournamentAction,
} from './actions'

function SummaryPill({
  label,
  value,
}: {
  label: string
  value: string | number
}) {
  return (
    <div className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-3">
      <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">{label}</div>
      <div className="mt-1 text-lg font-black text-[#18341D]">{value}</div>
    </div>
  )
}

function CompactSection({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <div className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
      <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">{title}</div>
      {description ? <div className="mt-2 text-sm leading-6 text-[#5F655C]">{description}</div> : null}
      <div className="mt-4">{children}</div>
    </div>
  )
}

export default async function TournamentPlayersPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ search?: string }>
}) {
  const { user } = await requireAdmin()
  const { id } = await params
  const { search = '' } = await searchParams

  const tournament = await getOwnedTournamentById(user.id, id).catch(() => null)
  if (!tournament) notFound()

  const [players, results, controlData] = await Promise.all([
    getTournamentPlayers(tournament.id),
    search ? searchUsersForTournamentAdd(search) : Promise.resolve([]),
    getTournamentControlCenterData(user.id, tournament.id).catch(() => null),
  ])
  const activePlayers = players.filter((player) => player.is_active)
  const inactivePlayers = players.filter((player) => !player.is_active)
  const isRyderCupTournament = Boolean(controlData?.ryderCup?.event)

  return (
    <AdminShell
      title={`${tournament.name} Players`}
      subtitle="Manage tournament membership, search the player base, and keep the roster current."
    >
      <div className="space-y-5">
        <AdminCard>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Roster</div>
              <div className="mt-2 text-2xl font-black text-[#18341D]">Roster and Assignment Status</div>
              <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                Review current roster status first, then add existing golfers or create a new player without leaving this screen.
              </div>
            </div>
            <div className="rounded-full bg-white px-4 py-2 text-sm font-bold text-[#18341D] shadow-sm">
              {players.length} total
            </div>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-3">
            <SummaryPill label="Active" value={activePlayers.length} />
            <SummaryPill label="Inactive" value={inactivePlayers.length} />
            <SummaryPill label="Search Results" value={search ? results.length : 'Not searched'} />
          </div>

          <div className="mt-5 grid gap-4 xl:grid-cols-2">
            <CompactSection
              title="Add Existing Player"
              description="Search existing users by name or email, then add them directly to this tournament roster."
            >
              <form method="get" className="grid gap-3">
                <div className="grid gap-3 md:grid-cols-[1fr_auto]">
                  <input
                    name="search"
                    defaultValue={search}
                    placeholder="Search by name or email"
                    className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-4 text-sm text-[#18341D]"
                  />
                  <AdminButton type="submit">Search</AdminButton>
                </div>
              </form>

              {search ? (
                <div className="mt-4 grid gap-3">
                  {results.length === 0 ? (
                    <div className="rounded-xl border border-[#F2C49A] bg-[#FFF6EB] px-3 py-3 text-sm text-[#9A5A17]">
                      No users found for that search.
                    </div>
                  ) : (
                    results.map((user) => (
                      <div key={user.id} className="rounded-xl border border-[#E1D9CA] bg-[#FCFBF7] px-3 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-black text-[#18341D]">
                              {user.first_name} {user.last_name}
                            </div>
                            <div className="truncate text-xs text-[#5F655C]">{user.email}</div>
                          </div>
                          <form action={addPlayerToTournamentAction}>
                            <input type="hidden" name="tournament_id" value={tournament.id} />
                            <input type="hidden" name="return_view" value="players" />
                            <input type="hidden" name="user_id" value={user.id} />
                            <AdminButton type="submit" className="px-3 py-2 text-xs">Add</AdminButton>
                          </form>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : null}
            </CompactSection>

            <CompactSection
              title="Add New Player"
              description="Create a guest/manual player with just a name, or include an email to create a linked player account."
            >
              <form action={createManualPlayerToTournamentAction} className="grid gap-3">
                <input type="hidden" name="tournament_id" value={tournament.id} />
                <input type="hidden" name="return_view" value="players" />
                <div className="grid gap-3 md:grid-cols-2">
                  <input name="first_name" placeholder="First name" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-4 text-sm text-[#18341D]" />
                  <input name="last_name" placeholder="Last name" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-4 text-sm text-[#18341D]" />
                </div>
                <input name="email" type="email" placeholder="player@example.com (optional)" className="min-h-11 rounded-xl border border-[#D7D0C2] bg-white px-4 text-sm text-[#18341D]" />
                <div className="text-xs leading-5 text-[#5F655C]">
                  Leave email blank to add a guest/manual bracket player. If email is provided and does not exist yet, a player profile will be created.
                </div>
                <div>
                  <AdminButton type="submit">Create and Add</AdminButton>
                </div>
              </form>
            </CompactSection>
          </div>
        </AdminCard>

        {isRyderCupTournament && controlData ? (
          <RyderCupSetup
            tournament={tournament}
            roster={controlData.roster ?? players}
            ryderCup={controlData.ryderCup}
            matchPlayMatches={controlData.matchPlayMatches ?? []}
            section="teams"
            hideTeamNameEditor
            saveTeamsAction={saveRyderCupTeamsAction}
            assignTeamMemberAction={assignRyderCupTeamMemberAction}
            removeTeamMemberAction={removeRyderCupTeamMemberAction}
            repairTeamsAction={repairRyderCupDefaultTeamsAction}
          />
        ) : null}

        {!isRyderCupTournament ? <AdminCard>
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Player Management</div>
            <div className="mt-2 text-2xl font-black text-[#18341D]">Roster Tools</div>
            <div className="mt-2 text-sm leading-6 text-[#5F655C]">
              Use the grouped sections below to review memberships and manage active or inactive roster entries without a long stack of separate cards.
            </div>
          </div>

          <div className="mt-5 grid gap-4">
            <CompactSection
              title="Roster Memberships"
              description="Active and inactive player memberships for this tournament."
            >
              <div className="overflow-x-auto">
                {players.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#D7D0C2] bg-[#FCFBF7] px-4 py-4 text-sm leading-6 text-[#5F655C]">
                    No tournament players yet.
                  </div>
                ) : (
                  <table className="min-w-full border-separate border-spacing-y-2">
                    <thead>
                      <tr>
                        {['Name', 'Email', 'Joined', 'Status', 'Action'].map((label) => (
                          <th
                            key={label}
                            className="px-3 text-left text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]"
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {players.map((row: any) => (
                        <tr key={row.id} className="rounded-xl">
                          <td className="rounded-l-xl border border-r-0 border-[#E1D9CA] bg-white px-3 py-3">
                            <div className="font-black text-[#18341D]">
                              {row.profiles?.first_name} {row.profiles?.last_name}
                            </div>
                          </td>
                          <td className="border border-x-0 border-[#E1D9CA] bg-white px-3 py-3 text-sm text-[#5F655C]">
                            {row.profiles?.email}
                          </td>
                          <td className="border border-x-0 border-[#E1D9CA] bg-white px-3 py-3 text-sm text-[#5F655C]">
                            {row.joined_at?.slice(0, 10) ?? '-'}
                          </td>
                          <td className="border border-x-0 border-[#E1D9CA] bg-white px-3 py-3">
                            <span
                              className={`rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] ${
                                row.is_active
                                  ? 'bg-[#E5F5E8] text-[#1E6B34]'
                                  : 'bg-[#F1EEE6] text-[#5F655C]'
                              }`}
                            >
                              {row.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="rounded-r-xl border border-l-0 border-[#E1D9CA] bg-white px-3 py-3">
                            {row.is_active ? (
                              <form action={removePlayerFromTournamentAction}>
                                <input type="hidden" name="tournament_id" value={tournament.id} />
                                <input type="hidden" name="return_view" value="players" />
                                <input type="hidden" name="user_id" value={row.user_id} />
                                <ConfirmSubmitButton
                                  type="submit"
                                  variant="secondary"
                                  confirmMessage={`Remove ${row.profiles?.first_name ?? 'this player'} from the tournament?`}
                                  className="px-3 py-2 text-xs"
                                >
                                  Remove
                                </ConfirmSubmitButton>
                              </form>
                            ) : (
                              <form action={addPlayerToTournamentAction}>
                                <input type="hidden" name="tournament_id" value={tournament.id} />
                                <input type="hidden" name="return_view" value="players" />
                                <input type="hidden" name="user_id" value={row.user_id} />
                                <AdminButton type="submit" className="px-3 py-2 text-xs">Reactivate</AdminButton>
                              </form>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </CompactSection>
          </div>
        </AdminCard> : null}
      </div>
    </AdminShell>
  )
}
