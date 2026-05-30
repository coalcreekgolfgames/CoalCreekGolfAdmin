import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AdminCard } from '@/components/AdminCard'
import { AdminButton } from '@/components/AdminButton'
import { AdminShell } from '@/components/AdminShell'
import { requireAdmin } from '@/lib/auth/require-admin'
import { getOwnedTournamentById, getOwnedTournamentRoundSummaries } from '@/lib/queries/admin'

function QueueSection({
  title,
  rows,
  empty,
}: {
  title: string
  rows: any[]
  empty: string
}) {
  return (
    <AdminCard>
      <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">{title}</div>
      <div className="mt-4 grid gap-3">
        {rows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm leading-6 text-[#5F655C]">
            {empty}
          </div>
        ) : (
          rows.map((round) => (
            <div key={round.id} className="rounded-2xl bg-white px-4 py-4">
              <div className="font-black text-[#18341D]">{round.round_date || 'Date not set'}</div>
              <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                {round.course_name || 'Course not set'} | Players: {round.player_count ?? 0}
              </div>
            </div>
          ))
        )}
      </div>
    </AdminCard>
  )
}

export default async function TournamentDisputesPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { user } = await requireAdmin()
  const { id } = await params

  const tournament = await getOwnedTournamentById(user.id, id).catch(() => null)
  if (!tournament) notFound()

  const [pendingRounds, disputedRounds] = await Promise.all([
    getOwnedTournamentRoundSummaries(user.id, id, 'pending_confirmation').catch(() => []),
    getOwnedTournamentRoundSummaries(user.id, id, 'disputed').catch(() => []),
  ])

  return (
    <AdminShell
      title={`${tournament.name} Round Queue`}
      subtitle="Tournament-specific confirmation and dispute review queue."
    >
      <div className="mb-6 flex flex-wrap gap-3">
        <Link href={`/tournaments/${tournament.id}`}>
          <AdminButton variant="secondary">Back to Tournament</AdminButton>
        </Link>
        <Link href="/rounds/pending">
          <AdminButton variant="secondary">Global Pending Queue</AdminButton>
        </Link>
        <Link href="/rounds/disputed">
          <AdminButton variant="secondary">Global Disputes Queue</AdminButton>
        </Link>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <QueueSection
          title="Pending Confirmations"
          rows={pendingRounds}
          empty="No pending rounds."
        />
        <QueueSection
          title="Disputed Rounds"
          rows={disputedRounds}
          empty="No disputes to review."
        />
      </div>
    </AdminShell>
  )
}
