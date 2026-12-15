import { describe, expect, it } from 'vitest'
import { getCycleStartDate, getDayInfo, getNextBreakWindow } from './contraceptionSchedule'
import type { ContraceptionMethod, ContraceptionMethodType } from './types'

function method(
  methodType: ContraceptionMethodType,
  startDate: string,
  unitDays: number,
  units: number,
  breakDays: number,
): ContraceptionMethod {
  return {
    id: 'method-1',
    user_id: 'user-1',
    method_type: methodType,
    name: methodType,
    start_date: startDate,
    unit_days: unitDays,
    units_per_cycle: units,
    break_days: breakDays,
    reminder_time: '20:00',
    is_active: true,
    is_hormonal: true,
  }
}

describe('getDayInfo', () => {
  it('rechnet den aktuellen Zyklusstart für Pflaster, Ring und Pille zurück', () => {
    expect(getCycleStartDate('patch', { phase: 'active', unitNumber: 2 }, '2027-01-05')).toBe('2026-12-29')
    expect(getCycleStartDate('patch', { phase: 'active', unitNumber: 3 }, '2027-01-05')).toBe('2026-12-22')
    expect(getCycleStartDate('patch', { phase: 'break', breakDay: 1 }, '2027-01-12')).toBe('2026-12-22')
    expect(getCycleStartDate('ring', { phase: 'active', unitNumber: 1 }, '2027-01-05')).toBe('2027-01-05')
    expect(getCycleStartDate('ring', { phase: 'break', breakDay: 4 }, '2027-01-05')).toBe('2026-12-15')
    expect(getCycleStartDate('pill_21_7', { phase: 'active', unitNumber: 6 }, '2027-01-05')).toBe('2026-12-31')
    expect(getCycleStartDate('pill_21_7', { phase: 'break', breakDay: 3 }, '2027-01-05')).toBe('2026-12-13')
  })

  it('plant das Pflaster an Tag 0, 7 und 14 sowie Entfernen und Pause ab Tag 21', () => {
    const patch = method('patch', '2026-12-01', 7, 3, 7)

    expect(getDayInfo(patch, '2026-12-01')).toMatchObject({ phase: 'active', action: 'change', unitNumber: 1, nextActionDate: '2026-12-08' })
    expect(getDayInfo(patch, '2026-12-08')).toMatchObject({ phase: 'active', action: 'change', unitNumber: 2, nextActionDate: '2026-12-15' })
    expect(getDayInfo(patch, '2026-12-15')).toMatchObject({ phase: 'active', action: 'change', unitNumber: 3, nextActionDate: '2026-12-22' })
    expect(getDayInfo(patch, '2026-12-22')).toMatchObject({ phase: 'break', action: 'remove', breakDay: 1, nextActionDate: '2026-12-29' })
    expect(getDayInfo(patch, '2026-12-28')).toMatchObject({ phase: 'break', action: null, breakDay: 7, nextActionDate: '2026-12-29' })
    expect(getDayInfo(patch, '2026-12-29')).toMatchObject({ phase: 'active', action: 'change', unitNumber: 1 })
  })

  it('plant Ring einsetzen an Tag 0 und entfernen zu Beginn der Pause an Tag 21', () => {
    const ring = method('ring', '2026-12-01', 21, 1, 7)

    expect(getDayInfo(ring, '2026-12-01')).toMatchObject({ phase: 'active', action: 'insert', unitNumber: 1, nextActionDate: '2026-12-22' })
    expect(getDayInfo(ring, '2026-12-22')).toMatchObject({ phase: 'break', action: 'remove', breakDay: 1, nextActionDate: '2026-12-29' })
    expect(getDayInfo(ring, '2026-12-28')).toMatchObject({ phase: 'break', action: null, breakDay: 7, nextActionDate: '2026-12-29' })
    expect(getDayInfo(ring, '2026-12-29')).toMatchObject({ phase: 'active', action: 'insert' })
  })

  it('plant tägliche Pilleneinnahme mit Pause bei 21+7', () => {
    const pill = method('pill_21_7', '2026-12-01', 1, 21, 7)

    expect(getDayInfo(pill, '2026-12-01')).toMatchObject({ phase: 'active', action: 'take', unitNumber: 1 })
    expect(getDayInfo(pill, '2026-12-21')).toMatchObject({ phase: 'active', action: 'take', unitNumber: 21 })
    expect(getDayInfo(pill, '2026-12-22')).toMatchObject({ phase: 'break', action: null, breakDay: 1, nextActionDate: '2026-12-29' })
    expect(getDayInfo(pill, '2026-12-29')).toMatchObject({ phase: 'active', action: 'take', unitNumber: 1 })
  })

  it('plant die durchgehende Pille täglich ohne Pausentage', () => {
    const pill = method('pill_continuous', '2026-12-01', 1, 28, 0)

    expect(getDayInfo(pill, '2026-12-22')).toMatchObject({ phase: 'active', action: 'take', unitNumber: 22 })
    expect(getDayInfo(pill, '2026-12-29')).toMatchObject({ phase: 'active', action: 'take', unitNumber: 1 })
  })

  it('berechnet lokale Kalendertage über den Monatswechsel hinweg', () => {
    const patch = method('patch', '2026-01-29', 7, 3, 7)

    expect(getDayInfo(patch, '2026-02-05')).toMatchObject({ action: 'change', unitNumber: 2 })
    expect(getDayInfo(patch, '2026-02-19')).toMatchObject({ action: 'remove', phase: 'break', breakDay: 1 })
  })

  it('liefert das aktuelle erwartete Pausenfenster', () => {
    const ring = method('ring', '2026-12-01', 21, 1, 7)
    expect(getNextBreakWindow(ring, '2026-12-24')).toEqual({ start: '2026-12-22', end: '2026-12-28' })
  })
})
