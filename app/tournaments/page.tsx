import Link from 'next/link'
import { AdminShell } from '@/components/AdminShell'
import { AdminCard } from '@/components/AdminCard'
import { AdminButton } from '@/components/AdminButton'
import { requireAdmin } from '@/lib/auth/require-admin'
import { getOwnedTournaments } from '@/lib/queries/admin'
import { createTestTournamentsAction } from './actions'

function badgeClass(status: string) {
  if (status === 'active') return 'bg-[#E5F5E8] text-[#1E6B34]'
  if (status === 'closed') return 'bg-[#FFEAE7] text-[#8E2C20]'
  return 'bg-[#F1EEE6] text-[#5F655C]'
}

export default async function TournamentsPage() {
  const { user } = await requireAdmin()
  const tournaments = await getOwnedTournaments(user.id)

  return (
    <AdminShell title="Tournaments" subtitle="Manage the events you own and move into player or dispute workflows quickly.">
      <div className="mb-6 flex flex-wrap justify-end gap-3">
        <form action={createTestTournamentsAction}>
          <AdminButton type="submit" variant="secondary">
            Create Test Tournaments
          </AdminButton>
        </form>

        <Link href="/tournaments/new">
          <AdminButton>Create Tournament</AdminButton>
        </Link>
      </div>

      <AdminCard className="mb-6">
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">QA Seeder</div>
        <div className="mt-3 text-2xl font-black text-[#18341D]">One-click scramble and Ironman test set</div>
        <div className="mt-3 text-sm leading-6 text-[#5F655C]">
          This creates two seeded tournaments owned by your admin account:
          {' '}<strong>[Seed] Scramble QA 114</strong> and <strong>[Seed] Ironman QA 114</strong>.
          Both use a 114-player roster. The scramble leaves your group blank for manual testing.
          The Ironman leaves both your group and the paired group blank for manual testing.
          All other seeded groups have 18-hole data across multiple flights so you can check leaderboard behavior.
        </div>
      </AdminCard>

      {tournaments.length === 0 ? (
        <AdminCard>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">No tournaments yet</div>
          <div className="mt-3 text-2xl font-black text-[#18341D]">Create your first tournament</div>
          <div className="mt-3 text-sm leading-6 text-[#5F655C]">
            Use the guided setup wizard to choose a format, verify the calendar, and generate an invite-ready event.
          </div>
        </AdminCard>
      ) : (
        <div className="grid gap-5">
          {tournaments.map((tournament) => (
            <Link key={tournament.id} href={`/tournaments/${tournament.id}`} className="block">
              <AdminCard className="transition hover:-translate-y-0.5 hover:shadow-lg">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">
                      Tournament
                    </div>
                    <div className="mt-2 text-2xl font-black text-[#18341D]">{tournament.name}</div>
                    <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                      {tournament.start_date} to {tournament.end_date}
                    </div>
                  </div>

                  <span className={`rounded-full px-3 py-2 text-xs font-bold uppercase tracking-[0.16em] ${badgeClass(tournament.status)}`}>
                    {tournament.status}
                  </span>
                </div>

                <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-2xl bg-white p-4">
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Invite Code</div>
                    <div className="mt-2 text-lg font-black text-[#18341D]">{tournament.invite_code}</div>
                  </div>
                  <div className="rounded-2xl bg-white p-4">
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Confirmation</div>
                    <div className="mt-2 text-lg font-black text-[#18341D]">{tournament.confirmation_rule}</div>
                  </div>
                  <div className="rounded-2xl bg-white p-4 md:col-span-2">
                    <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">Description</div>
                    <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                      {tournament.description || 'No description added yet.'}
                    </div>
                  </div>
                </div>
              </AdminCard>
            </Link>
          ))}
        </div>
      )}
    </AdminShell>
  )
}
