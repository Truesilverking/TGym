import { describe, expect, it, vi } from 'vitest'
import { addReminderInterval, measurementReminders, measurementEventsOn, measurementNotificationPlan, measurementReminderValidation, postponeMeasurement, snoozeMeasurement, reminderConfig, reminderTime, REMINDER_METRICS, MEASUREMENT_NOTIFICATION_IDS } from './measurement-reminders.js'
import { addBodyWeightSample } from './bodyweight-history.js'
import { calendarDay, calendarPeriod } from './calendar-data.js'
import { trainingStreak } from './training-plan.js'
import { createBackup, readBackup } from './backup.js'
import { syncReminder } from './mobile.js'
const notificationMocks = vi.hoisted(() => {
  const pending = new Map()
  return {cancel:vi.fn(async ({notifications}) => {for (const {id} of notifications) pending.delete(id)}),schedule:vi.fn(async ({notifications}) => {for (const notice of notifications) pending.set(notice.id,notice)}),getPending:vi.fn(async () => ({notifications:[...pending.values()]})),checkPermissions:vi.fn(async () => ({display:'granted'}))}
})
vi.mock('@capacitor/local-notifications', () => ({LocalNotifications:notificationMocks}))
const state = () => ({ routines:[],workouts:[],week:{},dayPlan:{},bodyweight:[{d:'2026-09-10',w:80}],measurements:[], measurementReminders:{time:'08:00',notifications:true,items:{weight:{id:'measurement:weight',enabled:true,intervalValue:1,intervalUnit:'weeks',anchorDate:'2026-09-10'}}} })
describe('measurement reminders independent from workouts', () => {
  it('derives due dates from the latest measurement and recalculates interval/deletion', () => {
    const S=state()
    expect(measurementReminders(S)[0].due).toBe('2026-09-17')
    S.bodyweight.push({d:'2026-09-15',w:79})
    expect(measurementReminders(S)[0].due).toBe('2026-09-22')
    expect(measurementEventsOn(S,'2026-09-17')).toHaveLength(0)
    S.measurementReminders.items.weight.intervalValue=2
    expect(measurementReminders(S)[0].due).toBe('2026-09-29')
    S.bodyweight.pop()
    expect(measurementReminders(S)[0].due).toBe('2026-09-24')
  })
  it('clamps month ends and uses local calendar days across daylight saving changes', () => {
    expect(addReminderInterval('2028-01-31',{intervalValue:1,intervalUnit:'months'})).toBe('2028-02-29')
    expect(addReminderInterval('2026-03-07',{intervalValue:2,intervalUnit:'days'})).toBe('2026-03-09')
    const at=measurementNotificationPlan(state(),new Date('2026-09-10T12:00:00'))[0].at
    expect(at.getHours()).toBe(8); expect(at.getDate()).toBe(17)
  })
  it('schedules local time across an actual DST offset change', () => {
    const previous=process.env.TZ
    try {
      process.env.TZ='America/New_York'
      const S=state();S.bodyweight=[];S.measurementReminders.items.weight={enabled:true,anchorDate:'2026-03-07',intervalValue:2,intervalUnit:'days'}
      const notice=measurementNotificationPlan(S,new Date('2026-03-07T07:00:00'))[0]
      expect(notice.at.toISOString()).toBe('2026-03-09T12:00:00.000Z')
      expect(notice.at.getHours()).toBe(8)
    } finally {if(previous == null)delete process.env.TZ;else process.env.TZ=previous}
  })
  it('does not change workout counts, day status or streak', () => {
    const S=state(), without={...S,measurementReminders:{}}
    expect(calendarDay(S,'2026-09-17').status).toBe('untracked')
    expect(calendarPeriod(S,new Date('2026-09-17T12:00:00'),'week').counts).toEqual(calendarPeriod(without,new Date('2026-09-17T12:00:00'),'week').counts)
    expect(trainingStreak(S)).toEqual(trainingStreak(without))
    expect(measurementReminders(S,'2026-09-20')[0].status).toBe('Overdue')
  })
  it('completes only the metric actually recorded and moves its next cycle', () => {
    const S=state(); S.measurementReminders.items.waist={...S.measurementReminders.items.weight}
    S.bodyweight.push({d:'2026-09-17',w:79})
    expect(measurementEventsOn(S,'2026-09-17').find(r=>r.metric==='weight').status).toBe('Completed')
    expect(measurementEventsOn(S,'2026-09-17').find(r=>r.metric==='bodyMeasurements').status).not.toBe('Completed')
  })
  it('snoozes without changing frequency and drops stale snooze after recording', () => {
    const S=state(); postponeMeasurement(S,'weight',false,'2026-09-17')
    expect(measurementReminders(S)[0].due).toBe('2026-09-18')
    expect(S.measurementReminders.items.weight.intervalValue).toBe(1)
    S.bodyweight.push({d:'2026-09-17',w:81})
    expect(measurementReminders(S)[0].due).toBe('2026-09-24')
  })
  it('skips a cycle without marking a missed workout', () => {
    const S=state(); postponeMeasurement(S,'weight',true,'2026-09-17')
    expect(measurementReminders(S)[0].due).toBe('2026-09-24')
    expect(S.workouts).toEqual([])
  })
  it('groups metrics, preserves configuration in portable backups and disables cleanly', () => {
    const S=state(); S.measurementReminders.items.waist={...S.measurementReminders.items.weight,id:'measurement:waist'}
    const restored=readBackup(createBackup(S)), now=new Date('2026-09-10T12:00:00')
    expect(measurementNotificationPlan(restored,now)).toEqual(measurementNotificationPlan(S,now))
    const first=measurementNotificationPlan(S,now)[0]
    expect(first.metrics).toEqual(['weight','bodyMeasurements'])
    expect(first.followUp).toBe(false)
    restored.measurementReminders.items.weight.enabled=false
    restored.measurementReminders.items.waist.enabled=false
    expect(measurementNotificationPlan(restored,now)).toEqual([])
    expect(restored.bodyweight).toEqual(S.bodyweight)
  })
  it('reuses unchanged pending notifications on restore and cancels its own IDs when off', async () => {
    notificationMocks.cancel.mockClear(); notificationMocks.schedule.mockClear()
    const S=state(); S.measurementReminders.items.weight.anchorDate='2090-01-01'; S.bodyweight=[]
    await syncReminder(S); await syncReminder(readBackup(createBackup(S)))
    expect(notificationMocks.cancel).toHaveBeenCalledWith({notifications:MEASUREMENT_NOTIFICATION_IDS.map(id=>({id}))})
    const ids=notificationMocks.schedule.mock.calls.map(([batch])=>batch.notifications.map(n=>n.id))
    expect(ids).toEqual([[MEASUREMENT_NOTIFICATION_IDS[0]]])
    notificationMocks.schedule.mockClear(); S.measurementReminders.notifications=false
    await syncReminder(S)
    expect(notificationMocks.schedule).not.toHaveBeenCalled()
  })
  it('rejects impossible dates, malformed times and invalid frequencies without scheduling fallback values', () => {
    const S = state()
    S.measurementReminders.time = '25:10'
    expect(measurementReminderValidation(S)).toEqual({valid:false,reason:'Enter a valid time'})
    expect(measurementNotificationPlan(S,new Date('2026-09-10T07:00:00'))).toEqual([])
    S.measurementReminders.time = '08:00'; S.measurementReminders.items.weight.intervalValue = 1.5
    expect(measurementReminderValidation(S).reason).toBe('Enter a valid frequency')
    S.measurementReminders.items.weight.intervalValue = 1; S.measurementReminders.items.weight.anchorDate = '2026-02-30'
    expect(measurementReminderValidation(S).reason).toBe('Enter a valid date')
    S.measurementReminders.items = {}
    expect(measurementReminderValidation(S).reason).toBe('Choose at least one measurement')
  })
  it('offers exactly three categories without enabling suggested defaults', () => {
    const S = state(); S.measurementReminders.items = {}
    expect(REMINDER_METRICS.map(([key])=>key)).toEqual(['weight','bodySize','bodyMeasurements'])
    expect(measurementReminders(S)).toEqual([])
    expect(reminderConfig(S,'bodySize')).toMatchObject({enabled:false,intervalValue:1,intervalUnit:'months'})
    expect(reminderConfig(S,'bodyMeasurements')).toMatchObject({enabled:false,intervalValue:2,intervalUnit:'weeks'})
  })
  it('groups legacy circumference reminders and lets a partial session reset that category only', () => {
    const S = state()
    S.measurementReminders.items.waist = {...S.measurementReminders.items.weight}
    S.measurementReminders.items.chest = {...S.measurementReminders.items.weight,intervalValue:2}
    S.measurements.push({d:'2026-09-15',waist:82})
    expect(measurementReminders(S).map(r=>[r.metric,r.due])).toEqual([['weight','2026-09-17'],['bodyMeasurements','2026-09-22']])
    expect(S.measurementReminders.items.chest.intervalValue).toBe(2)
    postponeMeasurement(S,'bodyMeasurements',false,'2026-09-16')
    expect(measurementReminders(S).find(r=>r.metric==='bodyMeasurements').due).toBe('2026-09-17')
    expect(readBackup(createBackup(S)).measurementReminders).toEqual(S.measurementReminders)
  })
  it('uses a real recorded height date without inventing dates for legacy height', () => {
    const S = state(); S.heightCm = 170
    S.measurementReminders.items.bodySize = {enabled:true,intervalValue:1,intervalUnit:'months',anchorDate:'2026-09-10'}
    expect(measurementReminders(S).find(r=>r.metric==='bodySize').last).toBeNull()
    S.heightRecordedAt = '2026-09-15'
    expect(measurementReminders(S).find(r=>r.metric==='bodySize')).toMatchObject({last:'2026-09-15',due:'2026-10-15'})
    expect(measurementEventsOn(S,'2026-09-15').find(r=>r.metric==='bodySize').status).toBe('Completed')
    expect(readBackup(createBackup(S)).heightRecordedAt).toBe('2026-09-15')
  })
  it('supports per-metric times with fallback, same-day follow-ups, overdue daily notices and auto-completion on weigh-in', () => {
    const S = state()
    S.measurementReminders.followUpHours = 3
    expect(reminderTime(S, 'weight')).toBe('08:00')
    S.measurementReminders.items.weight.time = '09:30'
    expect(reminderTime(S, 'weight')).toBe('09:30')

    // Due day (2026-09-17): base 09:30 + 3 follow-ups at 12:30, 15:30, 18:30.
    const dueMorning = new Date('2026-09-17T07:00:00')
    const plan = measurementNotificationPlan(S, dueMorning)
    expect(plan.slice(0, 4).map(n => `${n.at.getHours()}:${String(n.at.getMinutes()).padStart(2, '0')}`)).toEqual(['9:30', '12:30', '15:30', '18:30'])
    expect(plan[0].followUp).toBe(false)
    expect(plan[1].followUp).toBe(true)

    // Overdue (2026-09-19): daily notices only, all follow-ups.
    const overduePlan = measurementNotificationPlan(S, new Date('2026-09-19T07:00:00'))
    expect(overduePlan[0].at.getDate()).toBe(19)
    expect(overduePlan[1].at.getDate()).toBe(20)
    expect(overduePlan.every(n => n.followUp)).toBe(true)

    // Snooze later / tomorrow / skip.
    expect(snoozeMeasurement(S, 'weight', 'later', new Date('2026-09-17T10:00:00'))).toBe(true)
    expect(measurementReminders(S, '2026-09-17', new Date('2026-09-17T10:00:00'))[0]).toMatchObject({ status: 'Snoozed', time: '12:00' })
    expect(snoozeMeasurement(S, 'weight', 'tomorrow', new Date('2026-09-17T10:00:00'))).toBe(true)
    expect(measurementReminders(S, '2026-09-17')[0].due).toBe('2026-09-18')

    // Recording via addBodyWeightSample clears the snooze and moves the cycle forward.
    S.bodyweight = addBodyWeightSample(S.bodyweight, { id: 'bw-new', date: '2026-09-17', weight: 79.2, t: Date.now() })
    expect(measurementReminders(S, '2026-09-17')[0].due).toBe('2026-09-24')
    expect(readBackup(createBackup(S)).measurementReminders.items.weight.time).toBe('09:30')
  })
  it('keeps invalid per-metric times from scheduling and preserves legacy profiles', () => {
    const S = state()
    S.measurementReminders.items.weight.time = '29:00'
    expect(measurementReminderValidation(S).reason).toBe('Enter a valid time')
    delete S.measurementReminders.items.weight.time
    const legacy = measurementNotificationPlan(S, new Date('2026-09-10T12:00:00'))[0]
    expect(legacy.at.getHours()).toBe(8)
    expect(legacy.at.getDate()).toBe(17)
  })
})

