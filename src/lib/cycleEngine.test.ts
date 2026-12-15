import { describe, expect, it } from 'vitest'
import { getCycleStats, getMethodStatus, type MethodTemplate } from './cycleEngine'
import type { ContraceptionMethod, Period } from './types'

function method(template: MethodTemplate, startDate: string): ContraceptionMethod {
  return {
    id: 'method-1',
    user_id: 'user-1',
    name: template.name,
    unit_days: template.unitDays,
    units: template.units,
    break_days: template.breakDays,
    start_date: startDate,
    is_hormonal: template.hormonal,
    is_active: true,
  }
}

describe('cycleEngine', () => {
  it('berechnet den zweiten Pflaster-Wechseltag der Anwendung', () => {
    const status = getMethodStatus(method({
      name: 'Pflaster', unitDays: 7, units: 3, breakDays: 7, hormonal: true,
    }, '2026-12-14'), '2026-12-21')

    expect(status.label).toBe('Pflaster 2 von 3')
    expect(status.nextChangeDate).toBe('2026-12-28')
  })

  it('berechnet die Pillen-Pausenwoche nach 21 Tagen', () => {
    const status = getMethodStatus(method({
      name: 'Pille 21+7', unitDays: 1, units: 21, breakDays: 7, hormonal: true,
    }, '2026-12-01'), '2026-12-22')

    expect(status.label).toBe('Pausenwoche Tag 1/7')
    expect(status.nextChangeDate).toBe('2026-12-29')
  })

  it('prognostiziert Periode und Durchschnittswerte aus der Historie', () => {
    const periods: Period[] = [
      { id: '1', user_id: 'user-1', start_date: '2026-09-01', end_date: '2026-09-05' },
      { id: '2', user_id: 'user-1', start_date: '2026-09-29', end_date: '2026-10-03' },
      { id: '3', user_id: 'user-1', start_date: '2026-10-27', end_date: '2026-10-31' },
    ]

    expect(getCycleStats(periods, '2026-11-10')).toEqual({
      averageCycleLength: 28,
      averagePeriodLength: 5,
      nextPeriodDate: '2026-11-24',
      cycleDay: 15,
      daysUntilNextPeriod: 14,
    })
  })
})
