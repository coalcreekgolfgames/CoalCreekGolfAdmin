import { addPlayerToTournamentAction, removePlayerFromTournamentAction } from '@/app/tournaments/[id]/players/actions'
import { AdminCard } from '@/components/AdminCard'
import { AdminButton } from '@/components/AdminButton'
import { ConfirmSubmitButton } from '@/components/ConfirmSubmitButton'

export function TournamentPlayerTable({
  tournamentId,
  players,
}: {
  tournamentId: string
  players: any[]
}) {
  return (
    <AdminCard>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Roster</div>
          <div className="mt-2 text-2xl font-black text-[#18341D]">Tournament players</div>
          <div className="mt-2 text-sm leading-6 text-[#5F655C]">
            Active and inactive player memberships for this event.
          </div>
        </div>
        <div className="rounded-full bg-white px-4 py-2 text-sm font-bold text-[#18341D] shadow-sm">
          {players.length} total
        </div>
      </div>

      <div className="overflow-x-auto">
        {players.length === 0 ? (
          <div className="mb-4 rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm leading-6 text-[#5F655C]">
            No tournament players yet.
          </div>
        ) : null}
        <table className="min-w-full border-separate border-spacing-y-3">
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
            {players.map((row) => (
              <tr key={row.id} className="rounded-2xl">
                <td className="rounded-l-2xl border border-r-0 border-[#E1D9CA] bg-white px-3 py-4">
                  <div className="font-black text-[#18341D]">
                    {row.profiles?.first_name} {row.profiles?.last_name}
                  </div>
                </td>
                <td className="border border-x-0 border-[#E1D9CA] bg-white px-3 py-4 text-sm text-[#5F655C]">
                  {row.profiles?.email}
                </td>
                <td className="border border-x-0 border-[#E1D9CA] bg-white px-3 py-4 text-sm text-[#5F655C]">
                  {row.joined_at?.slice(0, 10) ?? '-'}
                </td>
                <td className="border border-x-0 border-[#E1D9CA] bg-white px-3 py-4">
                  <span
                    className={`rounded-full px-3 py-2 text-xs font-bold uppercase tracking-[0.16em] ${
                      row.is_active
                        ? 'bg-[#E5F5E8] text-[#1E6B34]'
                        : 'bg-[#F1EEE6] text-[#5F655C]'
                    }`}
                  >
                    {row.is_active ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="rounded-r-2xl border border-l-0 border-[#E1D9CA] bg-white px-3 py-4">
                  {row.is_active ? (
                    <form action={removePlayerFromTournamentAction}>
                      <input type="hidden" name="tournament_id" value={tournamentId} />
                      <input type="hidden" name="user_id" value={row.user_id} />
                      <ConfirmSubmitButton
                        type="submit"
                        variant="secondary"
                        confirmMessage={`Remove ${row.profiles?.first_name ?? 'this player'} from the tournament?`}
                      >
                        Remove
                      </ConfirmSubmitButton>
                    </form>
                  ) : (
                    <form action={addPlayerToTournamentAction}>
                      <input type="hidden" name="tournament_id" value={tournamentId} />
                      <input type="hidden" name="user_id" value={row.user_id} />
                      <AdminButton type="submit">Reactivate</AdminButton>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminCard>
  )
}
