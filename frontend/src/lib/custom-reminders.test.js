import { describe, it, expect } from 'vitest'
import {
  newCustomReminder,
  validateCustomReminder,
  occurrencesBetween,
  latestOccurrenceOnOrBefore,
  nextOccurrenceAfter,
  customReminderState,
  completeCustomReminder,
  skipCustomReminder,
  snoozeCustomReminder,
  customNotificationCandidates,
} from './custom-reminders.js'
import { createBackup, readBackup } from './backup.js'
import { mergeTGymStates } from './state-merge.js'
import { localAt, hhmm } from './reminder-schedule.js'

const makeReminder = (overrides = {}) => ({
  ...newCustomReminder('2026-09-01'),
  id: 'custom:r1',
  title: 'Take creatine',
  time: '09:00',
  ...overrides,
})

describe('custom-reminders', () => {
  it('validates title, note, time, repeat, link and mode', () => {
    expect(validateCustomReminder(makeReminder()).valid).toBe(true)
    expect(validateCustomReminder(makeReminder({ title: '   ' })).reason).toBe('Enter a reminder title')
    expect(validateCustomReminder(makeReminder({ title: 'a'.repeat(81) })).reason).toBe('Title is too long')
    expect(validateCustomReminder(makeReminder({ note: 'n'.repeat(301) })).reason).toBe('Note is too long')
    expect(validateCustomReminder(makeReminder({ time: '25:00' })).reason).toBe('Enter a valid time')
    expect(validateCustomReminder(makeReminder({ link: 'invalid' })).reason).toBe('Choose a valid section')
    expect(validateCustomReminder(makeReminder({ mode: 'other' })).valid).toBe(false)
    expect(validateCustomReminder(makeReminder({ repeat: { type: 'once', date: '2026-02-30' } })).reason).toBe('Enter a valid date')
    expect(validateCustomReminder(makeReminder({ repeat: { type: 'weekdays', days: [] } })).reason).toBe('Choose at least one day')
    expect(validateCustomReminder(makeReminder({ repeat: { type: 'interval', value: 13, unit: 'months' } })).reason).toBe('Enter a valid frequency')
    expect(validateCustomReminder(makeReminder({ repeat: { type: 'interval', value: 1, unit: 'months' }, startDate: 'bad' })).reason).toBe('Enter a valid date')
  })

  it('generates occurrences for once, daily, weekdays and interval without month-end drift', () => {
    const once = makeReminder({ repeat: { type: 'once', date: '2026-09-10' } })
    expect(occurrencesBetween(once, '2026-09-01', '2026-09-30')).toEqual(['2026-09-10'])

    const daily = makeReminder({ startDate: '2026-09-08', repeat: { type: 'daily' } })
    expect(occurrencesBetween(daily, '2026-09-07', '2026-09-10')).toEqual(['2026-09-08', '2026-09-09', '2026-09-10'])

    // 2026-09-07 is Monday (1), 09 is Wed (3), 11 is Fri (5)
    const weekdays = makeReminder({ startDate: '2026-09-07', repeat: { type: 'weekdays', days: [1, 3, 5] } })
    expect(occurrencesBetween(weekdays, '2026-09-07', '2026-09-13')).toEqual(['2026-09-07', '2026-09-09', '2026-09-11'])

    const every3Days = makeReminder({ startDate: '2026-09-01', repeat: { type: 'interval', value: 3, unit: 'days' } })
    expect(occurrencesBetween(every3Days, '2026-09-01', '2026-09-10')).toEqual(['2026-09-01', '2026-09-04', '2026-09-07', '2026-09-10'])

    const every2Weeks = makeReminder({ startDate: '2026-09-01', repeat: { type: 'interval', value: 2, unit: 'weeks' } })
    expect(occurrencesBetween(every2Weeks, '2026-09-01', '2026-10-05')).toEqual(['2026-09-01', '2026-09-15', '2026-09-29'])

    const monthly = makeReminder({ startDate: '2028-01-31', repeat: { type: 'interval', value: 1, unit: 'months' } })
    expect(occurrencesBetween(monthly, '2028-01-01', '2028-05-01')).toEqual(['2028-01-31', '2028-02-29', '2028-03-31', '2028-04-30'])
    expect(latestOccurrenceOnOrBefore(monthly, '2028-03-15')).toBe('2028-02-29')
    expect(nextOccurrenceAfter(monthly, '2028-03-15')).toBe('2028-03-31')
  })

  it('collapses missed confirm occurrences, completes, skips without breaking cadence, and handles once', () => {
    const S = { customReminders: [makeReminder({ startDate: '2026-09-08', repeat: { type: 'daily' }, mode: 'confirm' })] }
    const now = localAt('2026-09-10', '12:00')
    expect(customReminderState(S.customReminders[0], now)).toMatchObject({ status: 'pending', occurrence: '2026-09-10', nextOccurrence: '2026-09-11' })

    expect(completeCustomReminder(S, 'custom:r1', now, '2026-09-09')).toBe(false)
    expect(completeCustomReminder(S, 'custom:r1', now, '2026-09-10')).toBe(true)
    expect(customReminderState(S.customReminders[0], now)).toMatchObject({ status: 'upcoming', occurrence: '2026-09-11' })

    // Skipping keeps original cadence (next occurrence is still Sep 12).
    const S2 = { customReminders: [makeReminder({ startDate: '2026-09-10', repeat: { type: 'interval', value: 2, unit: 'days' }, mode: 'confirm' })] }
    expect(skipCustomReminder(S2, 'custom:r1', now, '2026-09-10')).toBe(true)
    expect(customReminderState(S2.customReminders[0], now)).toMatchObject({ status: 'upcoming', occurrence: '2026-09-12' })

    // Once completed -> done with no notifications.
    const S3 = { customReminders: [makeReminder({ repeat: { type: 'once', date: '2026-09-10' }, mode: 'confirm' })] }
    expect(completeCustomReminder(S3, 'custom:r1', now, '2026-09-10')).toBe(true)
    expect(customReminderState(S3.customReminders[0], now).status).toBe('done')
    expect(customNotificationCandidates(S3, now)).toEqual([])
  })

  it('snoozes later (respecting quiet hours) and tomorrow', () => {
    const S = {
      reminder: { quietOn: true, quietStart: '22:00', quietEnd: '07:00' },
      customReminders: [makeReminder({ startDate: '2026-09-10', repeat: { type: 'daily' }, mode: 'confirm' })],
    }
    const late = localAt('2026-09-10', '21:00')
    expect(snoozeCustomReminder(S, 'custom:r1', 'later', late, '2026-09-10')).toBe(true)
    const st = customReminderState(S.customReminders[0], late)
    expect(st.status).toBe('snoozed')
    expect(st.snoozedUntil.getDate()).toBe(11)
    expect(hhmm(st.snoozedUntil)).toBe('07:00')

    const noon = localAt('2026-09-10', '12:00')
    expect(snoozeCustomReminder(S, 'custom:r1', 'tomorrow', noon, '2026-09-10')).toBe(true)
    const st2 = customReminderState(S.customReminders[0], noon)
    expect(st2.status).toBe('snoozed')
    expect(st2.snoozedUntil.getDate()).toBe(11)
    expect(hhmm(st2.snoozedUntil)).toBe('09:00')
  })

  it('emits notify-only once per occurrence without follow-ups and skips disabled items', () => {
    const S = {
      customReminders: [
        makeReminder({ id: 'custom:n1', startDate: '2026-09-10', repeat: { type: 'daily' }, mode: 'notify', time: '09:00' }),
        makeReminder({ id: 'custom:off', enabled: false }),
      ],
    }
    const now = localAt('2026-09-10', '07:00')
    const cands = customNotificationCandidates(S, now)
    expect(cands.every(c => c.id === 'custom:n1' && !c.followUp)).toBe(true)
    expect(cands).toHaveLength(10)
    expect(cands.every(c => hhmm(c.at) === '09:00')).toBe(true)
  })

  it('preserves customReminders through portable backups and merges by id', () => {
    const r1 = makeReminder({ id: 'custom:a', title: 'Alpha' })
    const r2 = makeReminder({ id: 'custom:b', title: 'Beta' })
    const S = { routines: [], workouts: [], customReminders: [r1] }
    expect(readBackup(createBackup(S)).customReminders).toEqual([r1])

    const { merged, conflicts } = mergeTGymStates(
      { customReminders: [r1] },
      { customReminders: [r2] },
    )
    expect(conflicts).toEqual([])
    expect(merged.customReminders.map(r => r.id)).toEqual(['custom:a', 'custom:b'])
  })
})
