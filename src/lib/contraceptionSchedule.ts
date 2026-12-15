import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'
import type { ContraceptionEventType, ContraceptionMethod, ContraceptionMethodType } from './types'

export type ContraceptionAction = 'take' | 'change' | 'remove' | 'insert'
export type ContraceptionPhase = 'active' | 'break' | 'none'

export type ContraceptionDayInfo = {
  phase: ContraceptionPhase
  action: ContraceptionAction | null
  unitNumber: number | null
  unitsTotal: number | null
  breakDay: number | null
  nextActionDate: string | null
}

export type ContraceptionTemplate = {
  method_type: ContraceptionMethodType
  name: string
  unit_days: number | null
  units_per_cycle: number | null
  break_days: number | null
  is_hormonal: boolean
}

export const contraceptionTemplates: ContraceptionTemplate[] = [
  { method_type: 'pill_21_7', name: 'Pille 21+7', unit_days: 1, units_per_cycle: 21, break_days: 7, is_hormonal: true },
  { method_type: 'pill_continuous', name: 'Pille durchgehend', unit_days: 1, units_per_cycle: 28, break_days: 0, is_hormonal: true },
  { method_type: 'patch', name: 'Pflaster', unit_days: 7, units_per_cycle: 3, break_days: 7, is_hormonal: true },
  { method_type: 'ring', name: 'Ring', unit_days: 21, units_per_cycle: 1, break_days: 7, is_hormonal: true },
  { method_type: 'injection', name: 'Spritze', unit_days: null, units_per_cycle: null, break_days: null, is_hormonal: true },
  { method_type: 'implant', name: 'Implantat', unit_days: null, units_per_cycle: null, break_days: null, is_hormonal: true },
  { method_type: 'hormonal_iud', name: 'Hormonspirale', unit_days: null, units_per_cycle: null, break_days: null, is_hormonal: true },
  { method_type: 'copper_iud', name: 'Kupferspirale', unit_days: null, units_per_cycle: null, break_days: null, is_hormonal: false },
  { method_type: 'none', name: 'Keine', unit_days: null, units_per_cycle: null, break_days: null, is_hormonal: false },
]

export type CurrentCyclePosition =
  | { phase: 'active'; unitNumber: number }
  | { phase: 'break'; breakDay: number }

export function getCycleStartDate(
  methodType: 'pill_21_7' | 'patch' | 'ring',
  position: CurrentCyclePosition,
  anchorDate: string,
): string {
  let elapsedDays: number
  if (methodType === 'pill_21_7') {
    if (position.phase === 'active') {
      if (position.unitNumber < 1 || position.unitNumber > 21) throw new RangeError('Pill number must be between 1 and 21.')
      elapsedDays = position.unitNumber - 1
    } else {
      if (position.breakDay < 1 || position.breakDay > 7) throw new RangeError('Break day must be between 1 and 7.')
      elapsedDays = 21 + position.breakDay - 1
    }
  } else if (position.phase === 'break') {
    elapsedDays = 21
  } else if (methodType === 'patch') {
    if (position.unitNumber < 1 || position.unitNumber > 3) throw new RangeError('Patch number must be between 1 and 3.')
    elapsedDays = (position.unitNumber - 1) * 7
  } else {
    if (position.unitNumber !== 1) throw new RangeError('Ring cycle has one active unit.')
    elapsedDays = 0
  }
  return format(addDays(parseISO(anchorDate), -elapsedDays), 'yyyy-MM-dd')
}

export function getDayInfo(method: ContraceptionMethod, date: string): ContraceptionDayInfo {
  const { unit_days: unitDays, units_per_cycle: units, break_days: breakDays } = method
  const noSchedule: ContraceptionDayInfo = {
    phase: 'none',
    action: null,
    unitNumber: null,
    unitsTotal: null,
    breakDay: null,
    nextActionDate: null,
  }

  if (!unitDays || !units || breakDays === null || !method.start_date) return noSchedule
  const elapsed = differenceInCalendarDays(parseISO(date), parseISO(method.start_date))
  if (elapsed < 0) {
    return { ...noSchedule, nextActionDate: method.start_date }
  }

  const activeDays = unitDays * units
  const cycleDays = activeDays + breakDays
  if (cycleDays <= 0) return noSchedule

  const cycleDay = elapsed % cycleDays
  const phase: ContraceptionPhase = cycleDay < activeDays ? 'active' : 'break'
  const breakDay = phase === 'break' ? cycleDay - activeDays + 1 : null
  let action: ContraceptionAction | null = null
  let unitNumber: number | null = null

  if (method.method_type === 'pill_21_7' || method.method_type === 'pill_continuous') {
    if (phase === 'active') {
      action = 'take'
      unitNumber = Math.floor(cycleDay / unitDays) + 1
    }
  } else if (method.method_type === 'patch') {
    if (phase === 'break' && breakDay === 1) action = 'remove'
    else if (phase === 'active') {
      unitNumber = Math.floor(cycleDay / unitDays) + 1
      if (cycleDay % unitDays === 0) action = 'change'
    }
  } else if (method.method_type === 'ring') {
    if (cycleDay === 0) {
      action = 'insert'
      unitNumber = 1
    } else if (phase === 'break' && breakDay === 1) {
      action = 'remove'
      unitNumber = 1
    } else if (phase === 'active') {
      unitNumber = 1
    }
  } else {
    return noSchedule
  }

  const nextActionDate = getNextActionDate(method, elapsed, cycleDay, cycleDays, activeDays, breakDays)
  return {
    phase,
    action,
    unitNumber,
    unitsTotal: phase === 'active' ? units : null,
    breakDay,
    nextActionDate,
  }
}

export function getNextBreakWindow(method: ContraceptionMethod, fromDate: string): { start: string; end: string } | null {
  if (!method.is_hormonal || !method.unit_days || !method.units_per_cycle || !method.break_days) return null
  const start = method.start_date > fromDate ? method.start_date : fromDate
  for (let offset = 0; offset < 400; offset += 1) {
    const date = format(addDays(parseISO(start), offset), 'yyyy-MM-dd')
    const info = getDayInfo(method, date)
    if (info.phase === 'break') {
      const startDate = info.breakDay === 1
        ? date
        : format(addDays(parseISO(date), 1 - (info.breakDay ?? 1)), 'yyyy-MM-dd')
      return {
        start: startDate,
        end: format(addDays(parseISO(startDate), method.break_days - 1), 'yyyy-MM-dd'),
      }
    }
  }
  return null
}

export function getActionPrompt(method: ContraceptionMethod, info: ContraceptionDayInfo): string {
  if (info.action === 'take') return 'Heute Pille nehmen'
  if (info.action === 'change') {
    const action = method.method_type === 'patch' ? 'Pflaster wechseln' : 'Methode wechseln'
    return `Heute ${action}`
  }
  if (info.action === 'remove') {
    return method.method_type === 'patch'
      ? 'Heute Pflaster entfernen – Pausenwoche beginnt'
      : 'Heute Ring entfernen'
  }
  if (info.action === 'insert') return 'Heute Ring einsetzen'
  return ''
}

export function getActionButtonLabel(method: ContraceptionMethod, info: ContraceptionDayInfo): string {
  if (info.action === 'take') return 'Pille genommen'
  if (info.action === 'change') return method.method_type === 'patch' ? 'Pflaster gewechselt' : 'Methode gewechselt'
  if (info.action === 'remove') return method.method_type === 'patch' ? 'Pflaster entfernt' : 'Ring entfernt'
  if (info.action === 'insert') return 'Ring eingesetzt'
  return 'Erledigt'
}

export function getEventTypeForAction(action: ContraceptionAction): ContraceptionEventType {
  return action === 'take' ? 'taken' : 'changed'
}

function getNextActionDate(
  method: ContraceptionMethod,
  elapsed: number,
  cycleDay: number,
  cycleDays: number,
  activeDays: number,
  breakDays: number,
): string | null {
  const firstActionAfter = Math.max(0, cycleDay + 1)
  const searchLimit = cycleDays + 1
  for (let offset = firstActionAfter; offset < searchLimit; offset += 1) {
    const cycleOffset = offset % cycleDays
    if (hasActionOnCycleDay(method, cycleOffset, activeDays, breakDays)) {
      return format(addDays(parseISO(method.start_date), elapsed - cycleDay + offset), 'yyyy-MM-dd')
    }
  }
  return null
}

function hasActionOnCycleDay(
  method: ContraceptionMethod,
  cycleDay: number,
  activeDays: number,
  breakDays: number,
): boolean {
  if (cycleDay >= activeDays) return (
    (method.method_type === 'patch' || method.method_type === 'ring') &&
    breakDays > 0 &&
    cycleDay === activeDays
  )
  if (method.method_type === 'pill_21_7' || method.method_type === 'pill_continuous') return true
  if (method.method_type === 'patch') return cycleDay % (method.unit_days ?? 1) === 0
  if (method.method_type === 'ring') return cycleDay === 0
  return false
}
