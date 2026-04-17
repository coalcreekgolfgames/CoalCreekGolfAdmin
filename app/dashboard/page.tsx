import Link from 'next/link'
import { AdminShell } from '@/components/AdminShell'
import { AdminCard } from '@/components/AdminCard'
import { requireAdmin } from '@/lib/auth/require-admin'
import { getDashboardCounts } from '@/lib/queries/admin'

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
  const counts = await getDashboardCounts(user.id)

  return (
    <AdminShell
      title={`Welcome, ${profile.first_name}`}
      subtitle="Manage tournaments, players, round disputes, and event setup from one place."
    >
      <div className="grid gap-5 md:grid-cols-3">
        <StatCard
          label="Active Tournaments"
          value={counts.activeTournaments}
          tone="bg-[#2F5A35]"
          href="/tournaments"
          helper="Open your tournament list."
        />
        <StatCard
          label="Pending Rounds"
          value={counts.pendingRounds}
          tone="bg-[#B6924F]"
          href="/rounds/pending"
          helper="Review rounds waiting for confirmation."
        />
        <StatCard
          label="Disputed Rounds"
          value={counts.disputedRounds}
          tone="bg-[#A33A2B]"
          href="/rounds/disputed"
          helper="Open the dispute queue."
        />
      </div>

      <div className="mt-8 grid gap-5 md:grid-cols-2">
        <Link href="/tournaments" className="block">
          <AdminCard className="transition hover:-translate-y-0.5 hover:shadow-lg">
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Navigation</div>
            <div className="mt-3 text-2xl font-black text-[#18341D]">View Tournaments</div>
            <div className="mt-3 text-sm leading-6 text-[#5F655C]">
              Open and manage your current events, invite codes, players, and settings.
            </div>
          </AdminCard>
        </Link>

        <Link href="/tournaments/new" className="block">
          <AdminCard className="transition hover:-translate-y-0.5 hover:shadow-lg">
            <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Create</div>
            <div className="mt-3 text-2xl font-black text-[#18341D]">Create Tournament</div>
            <div className="mt-3 text-sm leading-6 text-[#5F655C]">
              Launch the new guided wizard to build an official event with calendar awareness.
            </div>
          </AdminCard>
        </Link>
      </div>
    </AdminShell>
  )
}
