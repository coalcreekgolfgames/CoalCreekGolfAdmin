export type TournamentCalendarItem = {
  id: string
  name: string
  status: string
  start_date: string | null
  end_date: string | null
  format_type?: string | null
  active_player_count?: number
}

export type CalendarViewMode = 'day' | 'week' | 'month'

const WEEKDAY_INDEX_SUNDAY = 0

export function formatIsoDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function parseIsoDate(value?: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  const result = new Date(year, month - 1, day)
  return Number.isNaN(result.getTime()) ? null : result
}

export function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function addDays(date: Date, amount: number) {
  const result = new Date(date)
  result.setDate(result.getDate() + amount)
  return startOfDay(result)
}

export function startOfWeek(date: Date) {
  const normalized = startOfDay(date)
  const offset = normalized.getDay() - WEEKDAY_INDEX_SUNDAY
  return addDays(normalized, -offset)
}

export function endOfWeek(date: Date) {
  return addDays(startOfWeek(date), 6)
}

export function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export function endOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0)
}

export function buildMonthGrid(date: Date) {
  const monthStart = startOfMonth(date)
  const monthEnd = endOfMonth(date)
  const gridStart = startOfWeek(monthStart)
  const gridEnd = addDays(startOfWeek(monthEnd), 6)
  const days: Date[] = []

  for (let cursor = gridStart; cursor <= gridEnd; cursor = addDays(cursor, 1)) {
    days.push(cursor)
  }

  return days
}

export function tournamentRunsOnDate(item: TournamentCalendarItem, date: Date) {
  const start = parseIsoDate(item.start_date)
  const end = parseIsoDate(item.end_date) ?? start
  if (!start) return false

  const target = startOfDay(date).getTime()
  return target >= startOfDay(start).getTime() && target <= startOfDay(end ?? start).getTime()
}

export function filterTournamentsForDate(items: TournamentCalendarItem[], date: Date) {
  return items.filter((item) => tournamentRunsOnDate(item, date))
}

export function filterTournamentsForRange(items: TournamentCalendarItem[], rangeStart: Date, rangeEnd: Date) {
  const startTime = startOfDay(rangeStart).getTime()
  const endTime = startOfDay(rangeEnd).getTime()
  return items.filter((item) => {
    const start = parseIsoDate(item.start_date)
    const end = parseIsoDate(item.end_date) ?? start
    if (!start) return false
    const tournamentStart = startOfDay(start).getTime()
    const tournamentEnd = startOfDay(end ?? start).getTime()
    return tournamentStart <= endTime && tournamentEnd >= startTime
  })
}

export function sortCalendarItems(items: TournamentCalendarItem[]) {
  return [...items].sort((a, b) => {
    const startCompare = String(a.start_date ?? '').localeCompare(String(b.start_date ?? ''))
    if (startCompare !== 0) return startCompare
    return a.name.localeCompare(b.name)
  })
}

export function formatCalendarRangeLabel(view: CalendarViewMode, selectedDate: Date) {
  if (view === 'day') {
    return selectedDate.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    })
  }

  if (view === 'week') {
    const start = startOfWeek(selectedDate)
    const end = endOfWeek(selectedDate)
    return `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} to ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
  }

  return selectedDate.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  })
}

export function formatTournamentDateRange(startDate: string | null, endDate: string | null) {
  if (!startDate && !endDate) return 'Unscheduled'
  if (startDate && endDate && startDate !== endDate) return `${startDate} to ${endDate}`
  return startDate ?? endDate ?? 'Unscheduled'
}
