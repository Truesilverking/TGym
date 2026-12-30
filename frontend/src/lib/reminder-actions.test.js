import { describe, it, expect } from 'vitest'
import { applyReminderAction } from './reminder-actions.js'
import { newCustomReminder } from './custom-reminders.js'
import { localAt } from './reminder-schedule.js'

describe('applyReminderAction', () => {
  it('handles measurement actions and ignores stale notifications after a new reading', () => {
    const S = {
      bodyweight: [{ d: '2026-09-03', w: 80 }],
      measurements: [],
      measurementReminders: {
        time: '08:00',
        notifications: true,
        items: { weight: { id: 'measurement:weight', enabled: true, intervalValue: 1, intervalUnit: 'weeks', anchorDate: '2026-09-03' } },
      },
    }
    const now = localAt('2026-09-10', '10:00')
    expect(applyReminderAction(S, { type: 'measurement', metrics: ['weight'] }, 'tap', now)).toEqual({
      changed: false,
      open: { kind: 'measurement', metric: 'weight' },
      toast: null,
    })
    expect(applyReminderAction(S, { type: 'measurement', metrics: ['weight'] }, 'later', now)).toMatchObject({
      changed: true,
      toast: 'Reminder postponed',
    })
    expect(S.measurementReminders.items.weight.overrideAt).toBe('12:00')

    // A new weigh-in moves due to 2026-09-17; a stale action must be a no-op.
    S.bodyweight.push({ d: '2026-09-10', w: 79.5 })
    expect(applyReminderAction(S, { type: 'measurement', metrics: ['weight'] }, 'skip', now)).toEqual({
      changed: false,
      open: null,
      toast: null,
    })
  })

  it('handles custom confirm actions with occurrence guard and tap links', () => {
    const S = {
      customReminders: [
        { ...newCustomReminder('2026-09-10'), id: 'custom:1', title: 'Water', time: '09:00', link: 'nutrition', mode: 'confirm' },
      ],
    }
    const now = localAt('2026-09-10', '10:00')
    expect(applyReminderAction(S, { type: 'custom', id: 'custom:1', occurrence: '2026-09-10', link: 'nutrition' }, 'tap', now)).toEqual({
      changed: false,
      open: { kind: 'custom', link: 'nutrition' },
      toast: null,
    })
    // Stale occurrence is ignored.
    expect(applyReminderAction(S, { type: 'custom', id: 'custom:1', occurrence: '2026-09-09' }, 'done', now).changed).toBe(false)
    expect(applyReminderAction(S, { type: 'custom', id: 'custom:1', occurrence: '2026-09-10' }, 'tomorrow', now)).toMatchObject({
      changed: true,
      toast: 'Reminder postponed',
    })
    expect(applyReminderAction(S, { type: 'custom', id: 'custom:1', occurrence: '2026-09-10' }, 'done', now)).toMatchObject({
      changed: true,
      toast: 'Reminder completed',
    })
    expect(S.customReminders[0].doneThrough).toBe('2026-09-10')
  })
})
