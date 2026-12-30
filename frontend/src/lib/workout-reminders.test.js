import {describe,it,expect} from 'vitest'
import {workoutNotificationPlan,deloadNotificationPlan,workoutReminderValidation} from './workout-reminders.js'
import {createBackup,readBackup} from './backup.js'
const now = new Date('2026-09-10T07:00:00')
const state = () => ({routines:[{id:'a',name:'Upper A'},{id:'b',name:'Lower A'}],week:{4:'a',5:'b'},dayPlan:{},workouts:[],reminder:{on:true,time:'08:00',nextTime:'19:00'}})
describe('state-aware workout reminders',()=>{
  it('plans one pending notice and one next notice with direct routine metadata',()=>{
    const notices=workoutNotificationPlan(state(),now)
    expect(notices).toHaveLength(2)
    expect(notices[0]).toMatchObject({id:100,kind:'today',routineId:'a',date:'2026-09-10'})
    expect(notices[1]).toMatchObject({id:101,kind:'tomorrow',routineId:'b',date:'2026-09-11'})
    expect(notices[1].at.getHours()).toBe(19)
  })
  it('drops the pending notice after completion and does not immediately send the next',()=>{
    const S=state(); S.workouts.push({id:'done',routineId:'a',d:'2026-09-10',entries:[{id:'exercise',sets:[{done:true,r:8}]}]})
    const notices=workoutNotificationPlan(S,now)
    expect(notices.map(n=>n.kind)).toEqual(['tomorrow'])
    expect(notices[0].at.getHours()).toBe(19)
  })
  it('uses overrides and searches past rest days',()=>{
    const S=state(); S.dayPlan={'2026-09-10':'rest','2026-09-11':'rest','2026-09-13':'b'}
    expect(workoutNotificationPlan(S,now)).toMatchObject([{kind:'next',date:'2026-09-13',routineId:'b'}])
  })
  it('does not repeat elapsed notices or notify outside enabled settings',()=>{
    expect(workoutNotificationPlan(state(),new Date('2026-09-10T20:00:00'))).toEqual([])
    const S=state(); S.reminder.on=false
    expect(workoutNotificationPlan(S,now)).toEqual([])
  })
  it('preserves schedule in backup and produces stable IDs across restart',()=>{
    const S=state()
    expect(workoutNotificationPlan(readBackup(createBackup(S)),now)).toEqual(workoutNotificationPlan(S,now))
  })
  it('respects quiet hours by shifting eligible notices and dropping out-of-window ones',()=>{
    const S=state(); S.reminder.dayTimes={4:'09:30'}
    expect(workoutNotificationPlan(S,now)[0].at.getHours()).toBe(9)
    S.reminder.quietOn=true; S.reminder.quietStart='18:00'; S.reminder.quietEnd='10:00'
    const shifted=workoutNotificationPlan(S,now)
    expect(shifted).toHaveLength(1)
    expect(shifted[0]).toMatchObject({kind:'today',date:'2026-09-10'})
    expect(shifted[0].at.getHours()).toBe(10)
    expect(shifted[0].at.getMinutes()).toBe(0)
  })
  it('validates all effective times and requires an actual scheduled routine',()=>{
    const S=state();S.reminder.time='24:00'
    expect(workoutReminderValidation(S).reason).toBe('Enter a valid time')
    expect(workoutNotificationPlan(S,now)).toEqual([])
    S.reminder.time='08:00';S.reminder.dayTimes={4:'7:30'}
    expect(workoutReminderValidation(S).valid).toBe(false)
    S.reminder.dayTimes={};S.week={4:'deleted'}
    expect(workoutReminderValidation(S).reason).toBe('Add a workout to your schedule')
    S.dayPlan={'2026-09-12':['b']}
    expect(workoutReminderValidation(S).valid).toBe(true)
  })
  it('retains a pending edited planned workout reminder only until valid completion',()=>{
    const S=state()
    S.workouts=[{id:'edited',sessionOrigin:{type:'planned',routineId:'a'},d:'2026-09-10',entries:[{id:'new-exercise',sets:[{done:true,r:8}]}]}]
    expect(workoutNotificationPlan(S,now).some(notice=>notice.kind==='today')).toBe(false)
    S.workouts[0].entries[0].sets[0].done=false
    expect(workoutNotificationPlan(S,now).some(notice=>notice.kind==='today')).toBe(true)
  })
  it('uses the local date and weekday at UTC midnight and across the week boundary',()=>{
    const previous=process.env.TZ
    try {
      process.env.TZ='America/Santo_Domingo'
      const S=state();S.week={0:['a'],1:['b']};S.reminder.time='23:30';S.reminder.nextTime='23:00'
      const localSunday=new Date('2026-09-14T00:30:00Z')
      const notices=workoutNotificationPlan(S,localSunday)
      expect(notices.map(n=>[n.kind,n.date,n.routineId])).toEqual([['today','2026-09-13','a'],['tomorrow','2026-09-14','b']])
      expect(notices[0].at.toISOString()).toBe('2026-09-14T03:30:00.000Z')
    } finally {if(previous == null)delete process.env.TZ;else process.env.TZ=previous}
  })
})

 describe('deload alerts',()=>{
 const S={deload:{on:true,notifications:true,startDate:'2026-01-05',normalWeeks:6},reminder:{time:'08:00'}}
 it('schedules the day before and first day, not every workout',()=>{
 const notices=deloadNotificationPlan(S,new Date('2026-02-14T12:00:00'))
 expect(notices.map(n=>n.at.getDate())).toEqual([15,16]); expect(notices.map(n=>n.id)).toEqual([3200,3201])
 })
 it('honors disabled alerts and omits elapsed reminders',()=>{
 expect(deloadNotificationPlan({...S,deload:{...S.deload,notifications:false}})).toEqual([])
 expect(deloadNotificationPlan(S,new Date('2026-02-16T09:00:00'))).toEqual([])
 })
 it('moves notifications out of quiet hours',()=>{
 const notices=deloadNotificationPlan({...S,reminder:{time:'06:00',quietOn:true,quietStart:'22:00',quietEnd:'07:00'}},new Date('2026-02-14T12:00:00'))
 expect(notices.every(n=>n.at.getHours()===7)).toBe(true)
 })
 })
