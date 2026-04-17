import { addPlayerToTournamentAction } from '@/app/tournaments/[id]/players/actions'
import { AdminCard } from '@/components/AdminCard'
import { AdminButton } from '@/components/AdminButton'

export function PlayerSearchAdd({
  tournamentId,
  search,
  results,
}: {
  tournamentId: string
  search: string
  results: Array<{
    id: string
    first_name: string
    last_name: string
    email: string
    is_active: boolean
  }>
}) {
  return (
    <AdminCard>
      <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Add Player</div>
      <div className="mt-3 text-2xl font-black text-[#18341D]">Search golfers</div>
      <p className="mt-3 text-sm leading-6 text-[#5F655C]">
        Search existing users by name or email and add them to this tournament.
      </p>

      <form method="get" className="mt-6 grid gap-4">
        <input type="hidden" name="tournamentId" value={tournamentId} />
        <div className="grid gap-4 md:grid-cols-[1fr_auto]">
          <input
            name="search"
            defaultValue={search}
            placeholder="Search by name or email"
            className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"
          />
          <AdminButton type="submit">Search</AdminButton>
        </div>
      </form>

      {search ? (
        <div className="mt-6 grid gap-4">
          {results.length === 0 ? (
            <div className="rounded-2xl border border-[#F2C49A] bg-[#FFF6EB] p-4 text-sm text-[#9A5A17]">
              No users found for that search.
            </div>
          ) : (
            results.map((user) => (
              <div key={user.id} className="rounded-2xl border border-[#E1D9CA] bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-lg font-black text-[#18341D]">
                      {user.first_name} {user.last_name}
                    </div>
                    <div className="mt-1 text-sm text-[#5F655C]">{user.email}</div>
                  </div>

                  <form action={addPlayerToTournamentAction}>
                    <input type="hidden" name="tournament_id" value={tournamentId} />
                    <input type="hidden" name="user_id" value={user.id} />
                    <AdminButton type="submit">Add to Tournament</AdminButton>
                  </form>
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}
    </AdminCard>
  )
}
