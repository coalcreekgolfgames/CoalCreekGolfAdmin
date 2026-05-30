import Link from 'next/link'
import { AdminShell } from '@/components/AdminShell'
import { AdminCard } from '@/components/AdminCard'
import { AdminButton } from '@/components/AdminButton'
import { requireAdmin } from '@/lib/auth/require-admin'
import { getOwnedRoundQueueByStatus } from '@/lib/queries/admin'

export default async function DisputedRoundsPage() {
  const { user } = await requireAdmin()
  const rows = await getOwnedRoundQueueByStatus(user.id, 'disputed')

  return (
    <AdminShell
      title="Disputed Rounds"
      subtitle="Rounds flagged for review, mismatch resolution, or admin intervention."
    >
      {rows.length === 0 ? (
        <AdminCard>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">No disputed rounds</div>
          <div className="mt-3 text-2xl font-black text-[#18341D]">No disputes to review.</div>
          <div className="mt-3 text-sm leading-6 text-[#5F655C]">
            Disputed scorecards will appear here when they need admin attention.
          </div>
        </AdminCard>
      ) : (
        <div className="grid gap-4">
          {rows.map((row: any) => (
            <AdminCard key={row.id}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Disputed</div>
                  <div className="mt-2 text-2xl font-black text-[#18341D]">{row.tournaments?.name ?? 'Tournament'}</div>
                  <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                    {row.round_date} | {row.course_name || 'Course not set'} | Players: {row.player_count ?? '-'}
                  </div>
                </div>
                <Link href={`/tournaments/${row.tournament_id}/live`}>
                  <AdminButton type="button">Open Leaderboard</AdminButton>
                </Link>
                <Link href={`/tournaments/${row.tournament_id}/disputes`}>
                  <AdminButton type="button" variant="secondary">Open Queue</AdminButton>
                </Link>
              </div>
            </AdminCard>
          ))}
        </div>
      )}
    </AdminShell>
  )
}
