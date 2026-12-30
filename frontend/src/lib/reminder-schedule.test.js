import { describe, it, expect } from 'vitest'
import {
  followUpHours,
  quietWindow,
  isQuiet,
  shiftOutOfQuiet,
  localAt,
  hhmm,
  persistentTimes,
} from './reminder-schedule.js'

describe('reminder-schedule', () => {
  it('normalizes followUpHours to 2, 3 or 4 with default 3', () => {
    expect(followUpHours({})).toBe(3)
    expect(followUpHours({ measurementReminders: { followUpHours: 2 } })).toBe(2)
    expect(followUpHours({ measurementReminders: { followUpHours: 4 } })).toBe(4)
    expect(followUpHours({ measurementReminders: { followUpHours: 6 } })).toBe(3)
    expect(followUpHours({ measurementReminders: { followUpHours: 'bad' } })).toBe(3)
  })

  it('handles overnight, daytime and equal-bound quiet windows', () => {
    const night = quietWindow({ reminder: { quietOn: true, quietStart: '22:00', quietEnd: '07:00' } })
    expect(isQuiet(localAt('2026-09-10', '23:00'), night)).toBe(true)
    expect(isQuiet(localAt('2026-09-10', '06:59'), night)).toBe(true)
    expect(isQuiet(localAt('2026-09-10', '07:00'), night)).toBe(false)
    expect(isQuiet(localAt('2026-09-10', '12:00'), night)).toBe(false)

    const shiftedLate = shiftOutOfQuiet(localAt('2026-09-10', '23:15'), night)
    expect(shiftedLate.getDate()).toBe(11)
    expect(hhmm(shiftedLate)).toBe('07:00')

    const shiftedEarly = shiftOutOfQuiet(localAt('2026-09-10', '05:30'), night)
    expect(shiftedEarly.getDate()).toBe(10)
    expect(hhmm(shiftedEarly)).toBe('07:00')

    const day = { on: true, start: '13:00', end: '15:00' }
    expect(isQuiet(localAt('2026-09-10', '14:00'), day)).toBe(true)
    expect(isQuiet(localAt('2026-09-10', '15:00'), day)).toBe(false)
    expect(hhmm(shiftOutOfQuiet(localAt('2026-09-10', '13:30'), day))).toBe('15:00')

    const equal = { on: true, start: '22:00', end: '22:00' }
    expect(isQuiet(localAt('2026-09-10', '22:00'), equal)).toBe(false)
    expect(shiftOutOfQuiet(localAt('2026-09-10', '22:00'), equal).getHours()).toBe(22)
  })

  it('schedules base + 3 same-day follow-ups and daily horizon', () => {
    const times = persistentTimes({
      firstDate: '2026-09-10',
      firstTime: '08:00',
      dailyTime: '08:00',
      now: localAt('2026-09-10', '07:00'),
      quiet: { on: false, start: '22:00', end: '07:00' },
      hours: 3,
    })
    expect(times.slice(0, 4).map(hhmm)).toEqual(['08:00', '11:00', '14:00', '17:00'])
    expect(times.slice(0, 4).every(d => d.getDate() === 10)).toBe(true)
    // Daily follow-ups for Sep 11..17 (7 days)
    expect(times.slice(4).map(d => d.getDate())).toEqual([11, 12, 13, 14, 15, 16, 17])
  })

  it('drops same-day follow-ups that fall into quiet hours or past midnight', () => {
    const times = persistentTimes({
      firstDate: '2026-09-10',
      firstTime: '08:00',
      dailyTime: '08:00',
      now: localAt('2026-09-10', '07:00'),
      quiet: { on: true, start: '19:00', end: '07:00' },
      hours: 4,
      untilDate: '2026-09-11',
    })
    // 08:00, 12:00, 16:00 kept; 20:00 falls in quiet [19:00, 07:00) and is dropped.
    expect(times.map(hhmm)).toEqual(['08:00', '12:00', '16:00'])
  })

  it('filters past times, respects untilDate and deduplicates within 30 minutes', () => {
    const times = persistentTimes({
      firstDate: '2026-09-10',
      firstTime: '23:45',
      dailyTime: '07:10',
      now: localAt('2026-09-10', '10:00'),
      quiet: { on: true, start: '22:00', end: '07:00' },
      hours: 3,
      untilDate: '2026-09-13',
    })
    // 2026-09-10 23:45 shifts to 2026-09-11 07:00; daily 07:10 on Sep 11 is within 30 min so deduped.
    expect(times.slice(0, 2).map(d => `${d.getDate()} ${hhmm(d)}`)).toEqual(['11 07:00', '11 10:00'])
    expect(times.every(d => d.getDate() < 13)).toBe(true)
    expect(times.every(d => d > localAt('2026-09-10', '10:00'))).toBe(true)
  })
})
