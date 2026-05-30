import Link from 'next/link'
import { AdminShell } from '@/components/AdminShell'
import { AdminCard } from '@/components/AdminCard'
import { AdminButton } from '@/components/AdminButton'
import { requireAdmin } from '@/lib/auth/require-admin'
import { getOwnedTournamentListSummaries } from '@/lib/queries/admin'
import { formatTournamentFormat } from '@/lib/tournamentFormats'

function badgeClass(status: string) {
  if (status === 'active') return 'bg-[#E5F5E8] text-[#1E6B34]'
  if (status === 'draft') return 'bg-[#F1EEE6] text-[#5F655C]'
  if (status === 'completed' || status === 'closed') return 'bg-[#FFEAE7] text-[#8E2C20]'
  return 'bg-[#EEF2F6] text-[#44505E]'
}

function formatDateRange(startDate: string | null, endDate: string | null) {
  if (!startDate && !endDate) return 'Dates not set'
  if (startDate && endDate && startDate !== endDate) return `${startDate} to ${endDate}`
  return startDate ?? endDate ?? 'Dates not set'
}

export default async function TournamentsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; notice?: string; error?: string }>
}) {
  const { user } = await requireAdmin()
  const { status = 'all', notice = '', error = '' } = await searchParams
  const statusFilter = status === 'active' || status === 'draft' || status === 'closed' ? status : 'all'
  const tournaments = await getOwnedTournamentListSummaries(user.id, statusFilter)

  console.info('[tournaments-list-debug]', {
    ownerUserId: user.id,
    loadedCount: tournaments.length,
    statuses: Array.from(new Set(tournaments.map((tournament) => tournament.status))),
    formats: Array.from(new Set(tournaments.map((tournament) => tournament.format_type ?? 'unknown'))),
    ids: tournaments.map((tournament) => tournament.id),
  })

  const filters = [
    { value: 'all', label: 'All' },
    { value: 'active', label: 'Active' },
    { value: 'draft', label: 'Draft' },
    { value: 'closed', label: 'Closed / Completed' },
  ] as const

  return (
    <AdminShell title="Tournaments" subtitle="Create, review, and manage Coal Creek tournaments from one staff-ready workspace.">
      {notice ? (
        <AdminCard className="mb-4 border border-[#D8E8D6] bg-[#F4FBF3] text-[#1E6B34]">
          {notice}
        </AdminCard>
      ) : null}
      {error ? (
        <AdminCard className="mb-4 border border-[#E7C9C3] bg-[#FFF4F2] text-[#8E2C20]">
          {error}
        </AdminCard>
      ) : null}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {filters.map((filter) => {
            const active = statusFilter === filter.value || (filter.value === 'all' && statusFilter === 'all')
            return (
              <Link
                key={filter.value}
                href={filter.value === 'all' ? '/tournaments' : `/tournaments?status=${filter.value}`}
                className={`rounded-full px-4 py-2 text-sm font-semibold ${
                  active ? 'bg-[#21452A] text-white' : 'border border-[#D7D0C2] bg-[#FFFDF8] text-[#18341D]'
                }`}
              >
                {filter.label}
              </Link>
            )
          })}
        </div>

        <Link href="/tournaments/new">
          <AdminButton>Create Tournament</AdminButton>
        </Link>
      </div>

      {tournaments.length === 0 ? (
        <AdminCard>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">No tournaments yet</div>
          <div className="mt-3 text-2xl font-black text-[#18341D]">Create your first tournament to begin managing players and rounds.</div>
          <div className="mt-3 text-sm leading-6 text-[#5F655C]">
            Coal Creek Admin will show roster counts, round queues, and invite information here as soon as your first event is created.
          </div>
        </AdminCard>
      ) : (
        <div className="grid gap-5">
          {tournaments.map((tournament) => (
            <Link key={tournament.id} href={`/tournaments/${tournament.id}`} className="block">
              <AdminCard className="transition hover:-translate-y-0.5 hover:shadow-lg">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Tournament</div>
                    <div className="mt-2 text-2xl font-black text-[#18341D]">{tournament.name}</div>
                    <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                      {formatDateRange(tournament.start_date, tournament.end_date)}
                    </div>
                    <div className="mt-1 text-sm leading-6 text-[#5F655C]">
                      {formatTournamentFormat(tournament.format_type || 'individual_stroke_play')}
                    </div>
                  </div>

                  <span className={`rounded-full px-3 py-2 text-xs font-bold uppercase tracking-[0.16em] ${badgeClass(tournament.status)}`}>
                    {tournament.status === 'completed' ? 'completed' : tournament.status}
                  </span>
                </div>

                <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
                  <div className="rounded-2xl bg-white p-4">
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Players</div>
                    <div className="mt-2 text-lg font-black text-[#18341D]">{tournament.active_player_count}</div>
                  </div>
                  <div className="rounded-2xl bg-white p-4">
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Rounds</div>
                    <div className="mt-2 text-lg font-black text-[#18341D]">{tournament.round_count}</div>
                  </div>
                  <div className="rounded-2xl bg-white p-4">
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Invite Code</div>
                    <div className="mt-2 text-lg font-black text-[#18341D]">{tournament.invite_code || 'Auto-generated'}</div>
                  </div>
                  <div className="rounded-2xl bg-white p-4">
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Confirmation</div>
                    <div className="mt-2 text-lg font-black text-[#18341D]">{tournament.confirmation_rule || 'Not set'}</div>
                  </div>
                  <div className="rounded-2xl bg-white p-4">
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Round Queue</div>
                    <div className="mt-2 text-sm font-black text-[#18341D]">
                      {tournament.pending_round_count} pending / {tournament.disputed_round_count} disputed
                    </div>
                  </div>
                </div>

                <div className="mt-4 text-sm leading-6 text-[#5F655C]">
                  {tournament.description || 'No description added yet.'}
                </div>
              </AdminCard>
            </Link>
          ))}
        </div>
      )}
    </AdminShell>
  )
}
