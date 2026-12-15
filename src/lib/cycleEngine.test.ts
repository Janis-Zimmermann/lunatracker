import { describe, expect, it } from 'vitest'
import { getCycleStats } from './cycleEngine'
import type { Period } from './types'

describe('cycleEngine', () => {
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
