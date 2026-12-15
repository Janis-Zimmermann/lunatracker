import { addDays, differenceInCalendarDays, eachDayOfInterval, format, parseISO } from 'date-fns'
import type { Period } from './types'

export type CycleStats = {
  averageCycleLength: number | null
  averagePeriodLength: number | null
  nextPeriodDate: string | null
  cycleDay: number | null
  daysUntilNextPeriod: number | null
}

export function localDateString(date: Date): string {
  return format(date, 'yyyy-MM-dd')
}

export function todayLocal(): string {
  return localDateString(new Date())
}

export function getCalendarRange(from: string, to: string): string[] {
  if (from > to) return []
  return eachDayOfInterval({ start: parseISO(from), end: parseISO(to) }).map(localDateString)
}

export function getCycleStats(periods: Period[], today: string, averagePeriodLengthFallback?: number): CycleStats {
  const sorted = [...periods].sort((a, b) => a.start_date.localeCompare(b.start_date))
  const starts = sorted.map((period) => period.start_date)
  const cycleLengths = starts.slice(1).map((date, index) =>
    differenceInCalendarDays(parseISO(date), parseISO(starts[index])),
  ).filter((length) => length > 0)
  const periodLengths = sorted.flatMap((period) => period.end_date
    ? [differenceInCalendarDays(parseISO(period.end_date), parseISO(period.start_date)) + 1]
    : [])
    .filter((length) => length > 0)
  const averageCycleLength = mean(cycleLengths)
  const averagePeriodLength = mean(periodLengths) ?? averagePeriodLengthFallback ?? null
  const lastStart = starts[starts.length - 1]
  const nextPeriodDate = lastStart && averageCycleLength
    ? format(addDays(parseISO(lastStart), Math.round(averageCycleLength)), 'yyyy-MM-dd')
    : null
  const cycleDay = lastStart ? differenceInCalendarDays(parseISO(today), parseISO(lastStart)) + 1 : null
  const daysUntilNextPeriod = nextPeriodDate
    ? differenceInCalendarDays(parseISO(nextPeriodDate), parseISO(today))
    : null

  return { averageCycleLength, averagePeriodLength, nextPeriodDate, cycleDay, daysUntilNextPeriod }
}

export function getFertileWindow(periods: Period[], stats: CycleStats): { start: string; end: string } | null {
  if (periods.length < 2 || !stats.nextPeriodDate || !stats.averageCycleLength) return null
  const ovulationDate = addDays(parseISO(stats.nextPeriodDate), -14)
  const start = format(addDays(ovulationDate, -5), 'yyyy-MM-dd')
  const end = format(addDays(ovulationDate, 1), 'yyyy-MM-dd')
  return { start, end }
}

function mean(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
}
