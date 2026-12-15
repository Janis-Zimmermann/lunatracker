import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'
import type { ContraceptionMethod, Period } from './types'

export type MethodTemplate = {
  name: string
  unitDays: number | null
  units: number | null
  breakDays: number | null
  hormonal: boolean
}

export type CycleStats = {
  averageCycleLength: number | null
  averagePeriodLength: number | null
  nextPeriodDate: string | null
  cycleDay: number | null
  daysUntilNextPeriod: number | null
}

export type MethodStatus = {
  label: string
  phase: 'active' | 'break' | 'unscheduled'
  phaseDay: number | null
  phaseLength: number | null
  nextChangeDate: string | null
}

export const methodTemplates: MethodTemplate[] = [
  { name: 'Pille 21+7', unitDays: 1, units: 21, breakDays: 7, hormonal: true },
  { name: 'Pille durchgehend', unitDays: 1, units: 28, breakDays: 0, hormonal: true },
  { name: 'Pflaster', unitDays: 7, units: 3, breakDays: 7, hormonal: true },
  { name: 'Ring', unitDays: 21, units: 1, breakDays: 7, hormonal: true },
  { name: 'Spritze', unitDays: null, units: null, breakDays: null, hormonal: true },
  { name: 'Implantat', unitDays: null, units: null, breakDays: null, hormonal: true },
  { name: 'Hormonspirale', unitDays: null, units: null, breakDays: null, hormonal: true },
  { name: 'Kupferspirale', unitDays: null, units: null, breakDays: null, hormonal: false },
  { name: 'Kondom', unitDays: null, units: null, breakDays: null, hormonal: false },
  { name: 'Keine', unitDays: null, units: null, breakDays: null, hormonal: false },
]

export function localDateString(date: Date): string {
  return format(date, 'yyyy-MM-dd')
}

export function todayLocal(): string {
  return localDateString(new Date())
}

export function getCycleStats(periods: Period[], today: string): CycleStats {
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
  const averagePeriodLength = mean(periodLengths)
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

export function getMethodStatus(method: ContraceptionMethod, today: string): MethodStatus {
  const { unit_days: unitDays, units, break_days: breakDays, start_date: startDate, name } = method
  if (!unitDays || !units || breakDays === null || (unitDays * units + breakDays) <= 0) {
    return { label: `${name} – kein Wechselplan`, phase: 'unscheduled', phaseDay: null, phaseLength: null, nextChangeDate: null }
  }

  const cycleLength = unitDays * units + breakDays
  const elapsedDays = differenceInCalendarDays(parseISO(today), parseISO(startDate))
  if (elapsedDays < 0) {
    return { label: `${name} – startet ${format(parseISO(startDate), 'dd.MM.')}`, phase: 'unscheduled', phaseDay: null, phaseLength: null, nextChangeDate: startDate }
  }

  const cycleDayIndex = elapsedDays % cycleLength
  const cycleStart = addDays(parseISO(startDate), elapsedDays - cycleDayIndex)
  if (cycleDayIndex < unitDays * units) {
    const activeDay = cycleDayIndex + 1
    const unitNumber = Math.floor(cycleDayIndex / unitDays) + 1
    const nextChangeOffset = (Math.floor(cycleDayIndex / unitDays) + 1) * unitDays - cycleDayIndex
    const nextChangeDate = format(addDays(parseISO(today), nextChangeOffset), 'yyyy-MM-dd')
    const label = unitDays === 1
      ? `${name} – Tag ${activeDay} von ${units}`
      : `${name} ${unitNumber} von ${units}`
    return { label, phase: 'active', phaseDay: unitNumber, phaseLength: units, nextChangeDate }
  }

  const breakDay = cycleDayIndex - unitDays * units + 1
  const nextChangeDate = format(addDays(cycleStart, cycleLength), 'yyyy-MM-dd')
  return {
    label: `Pausenwoche Tag ${breakDay}/${breakDays}`,
    phase: 'break',
    phaseDay: breakDay,
    phaseLength: breakDays,
    nextChangeDate,
  }
}

export function getExpectedWithdrawalBleedDate(method: ContraceptionMethod, today: string): string | null {
  if (!method.is_active || !method.is_hormonal || !method.unit_days || !method.units || !method.break_days) return null
  const status = getMethodStatus(method, today)
  if (status.phase === 'unscheduled') return null
  if (status.phase === 'break') return today
  const elapsedDays = differenceInCalendarDays(parseISO(today), parseISO(method.start_date))
  const cycleLength = method.unit_days * method.units + method.break_days!
  const index = elapsedDays % cycleLength
  return format(addDays(parseISO(today), method.unit_days * method.units - index), 'yyyy-MM-dd')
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
