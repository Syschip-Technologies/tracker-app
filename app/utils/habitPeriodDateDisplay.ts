import { formatShortYearSuffix } from '~/utils/dates'

type HabitPeriodLabelOptions = {
  uppercaseMonth?: boolean
  multiline?: boolean
}

function parseDateKeyUtc(dateKey: string): Date | null {
  const [year, month, day] = dateKey.split('-').map(value => Number.parseInt(value, 10))
  if (!year || !month || !day) return null
  return new Date(Date.UTC(year, month - 1, day))
}

function monthLabel(date: Date, uppercase: boolean): string {
  const label = new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' }).format(date)
  return uppercase ? label.toUpperCase() : label
}

function yearLabel(date: Date): string {
  return formatShortYearSuffix(date.getUTCFullYear())
}

function dateLabel(date: Date, uppercase: boolean, includeYear: boolean): string {
  const label = `${date.getUTCDate()} ${monthLabel(date, uppercase)}`
  return includeYear ? `${label} ${yearLabel(date)}` : label
}

export function formatHabitPeriodLabel(
  startKey: string,
  endKey: string,
  options: HabitPeriodLabelOptions = {}
): string {
  const start = parseDateKeyUtc(startKey)
  const end = parseDateKeyUtc(endKey)
  if (!start || !end) return startKey === endKey ? startKey : `${startKey}–${endKey}`

  const uppercase = options.uppercaseMonth ?? false
  if (startKey === endKey) return dateLabel(start, uppercase, false)

  const sameYear = start.getUTCFullYear() === end.getUTCFullYear()
  const sameMonth = sameYear && start.getUTCMonth() === end.getUTCMonth()
  if (sameMonth) {
    return `${start.getUTCDate()}–${end.getUTCDate()} ${monthLabel(end, uppercase)}`
  }

  const separator = options.multiline ? ' –\n' : '–'
  return `${dateLabel(start, uppercase, !sameYear)}${separator}${dateLabel(end, uppercase, !sameYear)}`
}
