import Link from 'next/link'
import { AdminShell } from '@/components/AdminShell'
import { AdminCard } from '@/components/AdminCard'
import { TournamentCalendarCard } from '@/components/dashboard/TournamentCalendarCard'
import { requireAdmin } from '@/lib/auth/require-admin'
import { getDashboardCounts, getOwnedTournamentCalendarItems } from '@/lib/queries/admin'

function StatCard({
  label,
  value,
  tone,
  href,
  helper,
}: {
  label: string
  value: number
  tone: string
  href: string
  helper: string
}) {
  return (
    <Link href={href} className="block">
      <AdminCard className="overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
        <div className={`h-1 rounded-full ${tone}`} />
        <div className="mt-5 text-sm font-semibold uppercase tracking-[0.18em] text-[#8A857B]">
          {label}
        </div>
        <div className="mt-3 text-5xl font-black tracking-tight text-[#18341D]">{value}</div>
        <div className="mt-3 text-sm leading-6 text-[#5F655C]">{helper}</div>
      </AdminCard>
    </Link>
  )
}

export default async function DashboardPage() {
  const { user, profile } = await requireAdmin()
  const [counts, calendarItems] = await Promise.all([
    getDashboardCounts(user.id),
    getOwnedTournamentCalendarItems(user.id),
  ])

  return (
    <AdminShell
      title="Coal Creek Admin"
      subtitle="Manage tournaments, rounds, players, and scoring workflows."
    >
      <div className="grid gap-5 md:grid-cols-4">
        <StatCard
          label="Active Tournaments"
          value={counts.activeTournaments}
          tone="bg-[#2F5A35]"
          href="/tournaments"
          helper={counts.activeTournaments === 0 ? 'No tournaments yet.' : 'Open your tournament list.'}
        />
        <StatCard
          label="Pending Rounds"
          value={counts.pendingRounds}
          tone="bg-[#B6924F]"
          href="/rounds/pending"
          helper={counts.pendingRounds === 0 ? 'No pending rounds.' : 'Review rounds waiting for confirmation.'}
        />
        <StatCard
          label="Disputed Rounds"
          value={counts.disputedRounds}
          tone="bg-[#A33A2B]"
          href="/rounds/disputed"
          helper={counts.disputedRounds === 0 ? 'No disputes to review.' : 'Open the dispute queue.'}
        />
        <StatCard
          label="Scheduled Events"
          value={calendarItems.length}
          tone="bg-[#6A7D4F]"
          href="/tournaments/calendar"
          helper={calendarItems.length === 0 ? 'No tournaments scheduled.' : 'Open the tournament calendar.'}
        />
      </div>

      <div className="mt-8 grid gap-5 md:grid-cols-2">
        <AdminCard>
          <TournamentCalendarCard
            items={calendarItems}
            initialView="day"
            fullPageHref="/tournaments/calendar"
          />
        </AdminCard>

        <AdminCard>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Quick Actions</div>
          <div className="mt-3 text-2xl font-black text-[#18341D]">Common Admin Workflows</div>
          <div className="mt-4 grid gap-3">
            <Link
              href="/tournaments/new"
              className="rounded-2xl bg-white px-4 py-4 transition hover:-translate-y-0.5 hover:shadow-lg"
            >
              <div className="text-sm font-black text-[#18341D]">Create Tournament</div>
              <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                Set up a new tournament, players, competitions, and tee sheet.
              </div>
            </Link>
            <Link
              href="/tournaments"
              className="rounded-2xl bg-white px-4 py-4 transition hover:-translate-y-0.5 hover:shadow-lg"
            >
              <div className="text-sm font-black text-[#18341D]">Open tournaments</div>
              <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                Review event setup, players, invite codes, and live scoring access.
              </div>
            </Link>
            <Link
              href="/tournaments/calendar"
              className="rounded-2xl bg-white px-4 py-4 transition hover:-translate-y-0.5 hover:shadow-lg"
            >
              <div className="text-sm font-black text-[#18341D]">Open calendar</div>
              <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                Review the tournament schedule by day, week, or month.
              </div>
            </Link>
            <Link
              href="/rounds/pending"
              className="rounded-2xl bg-white px-4 py-4 transition hover:-translate-y-0.5 hover:shadow-lg"
            >
              <div className="text-sm font-black text-[#18341D]">Review pending rounds</div>
              <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                Clear rounds waiting on confirmation or acceptance rules.
              </div>
            </Link>
            <Link
              href="/rounds/disputed"
              className="rounded-2xl bg-white px-4 py-4 transition hover:-translate-y-0.5 hover:shadow-lg"
            >
              <div className="text-sm font-black text-[#18341D]">Review disputes</div>
              <div className="mt-2 text-sm leading-6 text-[#5F655C]">
                Resolve scoring mismatches before they block tournament results.
              </div>
            </Link>
          </div>
        </AdminCard>
      </div>

      <div className="mt-8 grid gap-5 md:grid-cols-2">
        <AdminCard>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">
            Tournament Readiness
          </div>
          <div className="mt-3 text-2xl font-black text-[#18341D]">Staff-friendly starting point</div>
          <div className="mt-3 text-sm leading-6 text-[#5F655C]">
            {calendarItems.length === 0
              ? 'Create your first tournament to begin managing players and rounds.'
              : `You currently have ${calendarItems.length} tournament${calendarItems.length === 1 ? '' : 's'} available for management.`}
          </div>
        </AdminCard>

        <AdminCard>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Signed In</div>
          <div className="mt-3 text-2xl font-black text-[#18341D]">
            {profile.first_name} {profile.last_name}
          </div>
          <div className="mt-3 text-sm leading-6 text-[#5F655C]">
            Admin access is verified against the `profiles.is_admin` flag before protected pages render.
          </div>
        </AdminCard>
      </div>
    </AdminShell>
  )
}
