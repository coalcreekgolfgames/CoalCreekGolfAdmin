import Link from 'next/link'
import { AdminShell } from '@/components/AdminShell'
import { AdminCard } from '@/components/AdminCard'
import { TournamentCalendarCard } from '@/components/dashboard/TournamentCalendarCard'
import { requireAdmin } from '@/lib/auth/require-admin'
import { getOwnedTournamentCalendarItems } from '@/lib/queries/admin'
import { parseIsoDate, type CalendarViewMode } from '@/lib/tournamentCalendar'

function normalizeView(value?: string): CalendarViewMode {
  if (value === 'week' || value === 'month') return value
  return 'day'
}

export default async function TournamentCalendarPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
  const { user } = await requireAdmin()
  const params = (await searchParams) ?? {}
  const view = normalizeView(typeof params.view === 'string' ? params.view : undefined)
  const date = typeof params.date === 'string' && parseIsoDate(params.date) ? params.date : undefined
  const calendarItems = await getOwnedTournamentCalendarItems(user.id)

  return (
    <AdminShell
      title="Tournament Calendar"
      subtitle="Review scheduled tournaments by day, week, or month and open the event you need."
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm leading-6 text-[#5F655C]">
          Multi-day tournaments appear on every day from their start date through their end date.
        </div>
        <Link
          href="/tournaments"
          className="rounded-full border border-[#D7D0C2] bg-white px-4 py-2 text-sm font-semibold text-[#18341D] transition hover:-translate-y-0.5 hover:shadow-lg"
        >
          Back to Tournaments
        </Link>
      </div>

      <div className="mt-6">
        <AdminCard>
          <TournamentCalendarCard
            items={calendarItems}
            initialView={view}
            initialDate={date}
            fullPageHref="/tournaments/calendar"
            showOpenCalendarButton={false}
          />
        </AdminCard>
      </div>
    </AdminShell>
  )
}
