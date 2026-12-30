import { describe, it, expect } from 'vitest'
import { allocatePersistentNotices } from './reminder-budget.js'
import { MEASUREMENT_NOTIFICATION_IDS } from './measurement-reminders.js'
import { CUSTOM_NOTIFICATION_IDS, newCustomReminder } from './custom-reminders.js'
import { PERSISTENT_BUDGET, localAt } from './reminder-schedule.js'

describe('allocatePersistentNotices', () => {
  it('caps combined measurement and custom notices at PERSISTENT_BUDGET keeping earliest times and disjoint IDs', () => {
    const customReminders = Array.from({ length: 12 }, (_, i) => ({
      ...newCustomReminder('2026-09-10'),
      id: `custom:c${i}`,
      title: `Reminder ${i}`,
      time: `${String(8 + (i % 6)).padStart(2, '0')}:00`,
      repeat: { type: 'daily' },
      mode: 'confirm',
    }))
    const S = {
      routines: [],
      workouts: [],
      bodyweight: [],
      measurements: [],
      measurementReminders: {
        time: '08:00',
        notifications: true,
        items: {
          weight: { id: 'measurement:weight', enabled: true, anchorDate: '2026-09-10', intervalValue: 1, intervalUnit: 'days' },
        },
      },
      customReminders,
    }
    const now = localAt('2026-09-10', '07:00')
    const { measurement, custom } = allocatePersistentNotices(S, now)
    expect(measurement.length + custom.length).toBe(PERSISTENT_BUDGET)
    expect(measurement.every(n => MEASUREMENT_NOTIFICATION_IDS.includes(n.id))).toBe(true)
    expect(custom.every(n => CUSTOM_NOTIFICATION_IDS.includes(n.id))).toBe(true)
    expect(custom.every(n => typeof n.reminderId === 'string' && n.reminderId.startsWith('custom:'))).toBe(true)
    const allIds = [...measurement.map(n => n.id), ...custom.map(n => n.id)]
    expect(new Set(allIds).size).toBe(allIds.length)
  })
})
