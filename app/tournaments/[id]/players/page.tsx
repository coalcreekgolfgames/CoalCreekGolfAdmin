import { notFound } from 'next/navigation'
import { AdminShell } from '@/components/AdminShell'
import { PlayerSearchAdd } from '@/components/players/PlayerSearchAdd'
import { TournamentPlayerTable } from '@/components/players/TournamentPlayerTable'
import { requireAdmin } from '@/lib/auth/require-admin'
import { getOwnedTournamentById } from '@/lib/queries/admin'
import { getTournamentPlayers, searchUsersForTournamentAdd } from '@/lib/queries/players'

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

  const [players, results] = await Promise.all([
    getTournamentPlayers(tournament.id),
    search ? searchUsersForTournamentAdd(search) : Promise.resolve([]),
  ])

  return (
    <AdminShell
      title={`${tournament.name} · Players`}
      subtitle="Manage tournament membership, search the player base, and keep the roster current."
    >
      <div className="grid gap-5 xl:grid-cols-[1fr_1.2fr]">
        <PlayerSearchAdd tournamentId={tournament.id} search={search} results={results} />
        <TournamentPlayerTable tournamentId={tournament.id} players={players} />
      </div>
    </AdminShell>
  )
}
