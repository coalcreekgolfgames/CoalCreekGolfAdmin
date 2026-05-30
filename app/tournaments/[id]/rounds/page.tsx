import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AdminCard } from '@/components/AdminCard'
import { AdminButton } from '@/components/AdminButton'
import { AdminShell } from '@/components/AdminShell'
import { requireAdmin } from '@/lib/auth/require-admin'
import { getOwnedTournamentById, getOwnedTournamentRoundSummaries } from '@/lib/queries/admin'

function statusTone(status: string | null | undefined) {
  if (status === 'confirmed') return 'bg-[#E5F5E8] text-[#1E6B34]'
  if (status === 'pending_confirmation') return 'bg-[#FFF4E5] text-[#9A651F]'
  if (status === 'disputed') return 'bg-[#FFEAE7] text-[#8E2C20]'
  return 'bg-[#F1EEE6] text-[#5F655C]'
}

function roundScoreLabel(round: any) {
  if (round.has_score_data) return 'Score saved'
  if (round.submitted_at) return 'Submitted'
  return 'No score yet'
}

export default async function TournamentRoundsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { user } = await requireAdmin()
  const { id } = await params

  const tournament = await getOwnedTournamentById(user.id, id).catch(() => null)
  if (!tournament) notFound()

  const rounds = await getOwnedTournamentRoundSummaries(user.id, id).catch(() => [])

  return (
    <AdminShell
      title={`${tournament.name} Rounds`}
      subtitle="Read-only tournament round queue with status, scoring state, and leaderboard access."
    >
      <div className="mb-6 flex flex-wrap gap-3">
        <Link href={`/tournaments/${tournament.id}`}>
          <AdminButton variant="secondary">Back to Tournament</AdminButton>
        </Link>
        <Link href={`/tournaments/${tournament.id}/live`}>
          <AdminButton>Open Leaderboard</AdminButton>
        </Link>
      </div>

      {rounds.length === 0 ? (
        <AdminCard>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">No tournament rounds yet</div>
          <div className="mt-3 text-2xl font-black text-[#18341D]">No tournament rounds yet.</div>
          <div className="mt-3 text-sm leading-6 text-[#5F655C]">
            Rounds will appear here once players begin saving or submitting scoring data.
          </div>
        </AdminCard>
      ) : (
        <div className="grid gap-4">
          {rounds.map((round) => (
            <AdminCard key={round.id}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Round</div>
                  <div className="mt-2 text-2xl font-black text-[#18341D]">{round.round_date || 'Date not set'}</div>
                  <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                    {round.course_name || 'Course not set'} | {round.round_mode || 'tournament'} | Players: {round.player_count ?? 0}
                  </div>
                </div>

                <div className="flex flex-col items-end gap-2">
                  <span className={`rounded-full px-3 py-2 text-xs font-bold uppercase tracking-[0.16em] ${statusTone(round.status)}`}>
                    {round.status || 'unknown'}
                  </span>
                  <div className="text-sm font-semibold text-[#5F655C]">{roundScoreLabel(round)}</div>
                </div>
              </div>
            </AdminCard>
          ))}
        </div>
      )}
    </AdminShell>
  )
}
