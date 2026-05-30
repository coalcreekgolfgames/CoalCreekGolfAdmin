'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { AdminButton } from '@/components/AdminButton'
import { formatTournamentFormat } from '@/lib/tournamentFormats'
import {
  addDays,
  buildMonthGrid,
  filterTournamentsForDate,
  formatCalendarRangeLabel,
  formatIsoDate,
  formatTournamentDateRange,
  parseIsoDate,
  sortCalendarItems,
  startOfMonth,
  startOfWeek,
  type CalendarViewMode,
  type TournamentCalendarItem,
} from '@/lib/tournamentCalendar'

function statusTone(status: string) {
  if (status === 'active') return 'bg-[#E5F5E8] text-[#1E6B34]'
  if (status === 'draft') return 'bg-[#F1EEE6] text-[#5F655C]'
  if (status === 'closed' || status === 'completed') return 'bg-[#FFEAE7] text-[#8E2C20]'
  return 'bg-[#EEF2F6] text-[#44505E]'
}

function TournamentRow({ item }: { item: TournamentCalendarItem }) {
  return (
    <Link
      href={`/tournaments/${item.id}`}
      className="block rounded-2xl bg-white px-4 py-4 transition hover:-translate-y-0.5 hover:shadow-lg"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-black text-[#18341D]">{item.name}</div>
          <div className="mt-1 text-sm leading-6 text-[#5F655C]">
            {formatTournamentDateRange(item.start_date, item.end_date)} ·{' '}
            {formatTournamentFormat(item.format_type || 'individual_stroke_play')}
          </div>
          <div className="mt-1 text-sm leading-6 text-[#5F655C]">
            {item.active_player_count} player{item.active_player_count === 1 ? '' : 's'}
          </div>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] ${statusTone(item.status)}`}
        >
          {item.status}
        </span>
      </div>
    </Link>
  )
}

export function TournamentCalendarCard({
  items,
  initialView = 'day',
  initialDate,
  fullPageHref = '/tournaments/calendar',
  showOpenCalendarButton = true,
}: {
  items: TournamentCalendarItem[]
  initialView?: CalendarViewMode
  initialDate?: string
  fullPageHref?: string
  showOpenCalendarButton?: boolean
}) {
  const fallbackDate = new Date()
  const parsedInitialDate = parseIsoDate(initialDate) ?? fallbackDate
  const [view, setView] = useState<CalendarViewMode>(initialView)
  const [selectedDate, setSelectedDate] = useState(parsedInitialDate)

  const dayItems = useMemo(
    () => sortCalendarItems(filterTournamentsForDate(items, selectedDate)),
    [items, selectedDate],
  )

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, index) => addDays(startOfWeek(selectedDate), index)),
    [selectedDate],
  )

  const weekEntries = useMemo(
    () =>
      weekDays.map((day) => ({
        day,
        items: sortCalendarItems(filterTournamentsForDate(items, day)),
      })),
    [items, weekDays],
  )

  const monthDays = useMemo(() => buildMonthGrid(startOfMonth(selectedDate)), [selectedDate])

  const monthEntries = useMemo(
    () =>
      monthDays.map((day) => ({
        day,
        items: filterTournamentsForDate(items, day),
        inCurrentMonth: day.getMonth() === selectedDate.getMonth(),
      })),
    [items, monthDays, selectedDate],
  )

  const unscheduledItems = useMemo(
    () => sortCalendarItems(items.filter((item) => !item.start_date)),
    [items],
  )

  const currentRangeHref = `${fullPageHref}?view=${view}&date=${formatIsoDate(selectedDate)}`
  const todayIso = formatIsoDate(new Date())
  const selectedIso = formatIsoDate(selectedDate)
  const dayEmptyMessage =
    selectedIso === todayIso
      ? 'No tournaments scheduled today.'
      : `No tournaments scheduled for ${selectedDate.toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })}.`

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Calendar</div>
          <div className="mt-2 text-2xl font-black text-[#18341D]">
            {formatCalendarRangeLabel(view, selectedDate)}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(['day', 'week', 'month'] as CalendarViewMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => {
                setView(mode)
                if (mode === 'day') setSelectedDate((current) => new Date(current))
              }}
              className={`rounded-full px-4 py-2 text-sm font-semibold ${
                view === mode
                  ? 'bg-[#18341D] text-white'
                  : 'border border-[#D7D0C2] bg-white text-[#18341D]'
              }`}
            >
              {mode[0].toUpperCase() + mode.slice(1)}
            </button>
          ))}
          {showOpenCalendarButton ? (
            <Link href={currentRangeHref}>
              <AdminButton variant="secondary">Open Calendar</AdminButton>
            </Link>
          ) : null}
        </div>
      </div>

      {view === 'day' ? (
        <div className="space-y-3">
          {dayItems.length > 0 ? (
            dayItems.map((item) => <TournamentRow key={item.id} item={item} />)
          ) : (
            <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white px-4 py-4 text-sm leading-6 text-[#5F655C]">
              {dayEmptyMessage}
            </div>
          )}
          {unscheduledItems.length > 0 ? (
            <div className="rounded-2xl border border-[#E1D9CA] bg-white px-4 py-4">
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">
                Unscheduled
              </div>
              <div className="mt-3 grid gap-3">
                {unscheduledItems.map((item) => (
                  <TournamentRow key={`unscheduled-${item.id}`} item={item} />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {view === 'week' ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-7">
          {weekEntries.map((entry) => {
            const href = `${fullPageHref}?view=day&date=${formatIsoDate(entry.day)}`
            return (
              <Link
                key={formatIsoDate(entry.day)}
                href={href}
                className="rounded-2xl border border-[#E1D9CA] bg-white px-3 py-3 transition hover:-translate-y-0.5 hover:shadow-lg"
              >
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#8A857B]">
                  {entry.day.toLocaleDateString('en-US', { weekday: 'short' })}
                </div>
                <div className="mt-1 text-lg font-black text-[#18341D]">{entry.day.getDate()}</div>
                <div className="mt-3 text-sm text-[#5F655C]">
                  {entry.items.length === 0
                    ? 'No tournaments'
                    : `${entry.items.length} tournament${entry.items.length === 1 ? '' : 's'}`}
                </div>
                {entry.items.slice(0, 2).map((item) => (
                  <div key={`${entry.day}-${item.id}`} className="mt-2 text-sm font-semibold text-[#18341D]">
                    {item.name}
                  </div>
                ))}
              </Link>
            )
          })}
        </div>
      ) : null}

      {view === 'month' ? (
        <div className="grid grid-cols-7 gap-2">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label) => (
            <div
              key={label}
              className="px-2 py-1 text-center text-[11px] font-bold uppercase tracking-[0.16em] text-[#8A857B]"
            >
              {label}
            </div>
          ))}
          {monthEntries.map((entry) => {
            const href = `${fullPageHref}?view=day&date=${formatIsoDate(entry.day)}`
            return (
              <Link
                key={formatIsoDate(entry.day)}
                href={href}
                className={`min-h-[6.5rem] rounded-2xl border px-3 py-3 transition hover:-translate-y-0.5 hover:shadow-lg ${
                  entry.inCurrentMonth
                    ? 'border-[#E1D9CA] bg-white'
                    : 'border-[#EFE7D9] bg-[#F8F5EE]'
                }`}
              >
                <div
                  className={`text-sm font-black ${
                    entry.inCurrentMonth ? 'text-[#18341D]' : 'text-[#8A857B]'
                  }`}
                >
                  {entry.day.getDate()}
                </div>
                {entry.items.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {entry.items.slice(0, 3).map((item) => (
                      <span
                        key={`${entry.day}-${item.id}`}
                        className="rounded-full bg-[#E8F3E9] px-2 py-1 text-[11px] font-bold text-[#1E6B34]"
                      >
                        {item.name}
                      </span>
                    ))}
                    {entry.items.length > 3 ? (
                      <span className="rounded-full bg-[#F1EEE6] px-2 py-1 text-[11px] font-bold text-[#5F655C]">
                        +{entry.items.length - 3}
                      </span>
                    ) : null}
                  </div>
                ) : (
                  <div className="mt-2 text-xs text-[#8A857B]">No tournaments</div>
                )}
              </Link>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
