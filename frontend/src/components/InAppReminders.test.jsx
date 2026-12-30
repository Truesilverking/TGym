// @vitest-environment happy-dom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {MemoryRouter} from 'react-router-dom'
import {beforeEach,afterEach,it,expect,vi} from 'vitest'
import InAppReminders,{InAppReminderSettings} from './InAppReminders.jsx'
import {DEF,useStore} from '../store/useStore.js'
import {useUI} from '../store/useUI.js'
import {_setLangState} from '../lib/i18n-core.js'
import {fmtDate} from '../lib/format.js'
import es from '../locales/es.js'
const calls=vi.hoisted(()=>({measurement:vi.fn(),sync:vi.fn()}))
vi.mock('../sheets.jsx',()=>({measurementRemindersSheet:calls.measurement}))
vi.mock('../lib/mobile.js',()=>({MOBILE:false,syncReminder:calls.sync,getReminderStatus:()=>({}),subscribeReminderStatus:()=>()=>{}}))
let host,root
beforeEach(()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;vi.useFakeTimers();vi.setSystemTime(new Date('2026-09-10T12:00:00'));localStorage.clear();vi.clearAllMocks()
 _setLangState('en',{})
 useStore.setState({S:{...structuredClone(DEF),lang:'en',reminder:{on:true},routines:[{id:'a',name:'Upper'}],week:{4:['a']},measurementReminders:{notifications:false,items:{weight:{enabled:true,anchorDate:'2026-09-09',intervalUnit:'days',intervalValue:1}}}},user:null})
 useUI.setState({sheets:[]});host=document.createElement('div');document.body.append(host);root=createRoot(host)
 act(()=>root.render(<MemoryRouter><InAppReminderSettings/><InAppReminders/></MemoryRouter>))
})
afterEach(()=>{act(()=>root.unmount());host.remove();vi.useRealTimers();_setLangState('en',{})})
it('mounts without permission/schedule or data writes and opens existing reminder actions',()=>{
 const before=structuredClone(useStore.getState().S)
 expect(host.querySelectorAll('.inapp-reminders li')).toHaveLength(2)
 expect(host.textContent).toContain('Due today');expect(calls.sync).not.toHaveBeenCalled();expect(localStorage.getItem('gym_state_v1')).toBeNull()
 expect(host.querySelectorAll('.inapp-reminders li')[0].querySelector('[aria-label="Dismiss reminder"]')).toBeNull()
 act(()=>host.querySelector('.inapp-reminder-open').click());expect(calls.measurement).toHaveBeenCalledWith('weight')
 act(()=>host.querySelectorAll('.inapp-reminder-open')[1].click());expect(useUI.getState().sheets).toHaveLength(1)
 expect(useStore.getState().S).toEqual(before)
})
it('persists mode and workout dismissal while keeping overdue measurements actionable with snooze/skip',()=>{
 const before=structuredClone(useStore.getState().S)
 act(()=>host.querySelector('[aria-label="Dismiss reminder"]').click())
 const saved=JSON.parse(localStorage.getItem('gym_state_v1'))
 expect(saved.inAppReminderDismissed).toHaveLength(1);expect(host.querySelectorAll('.inapp-reminders li')).toHaveLength(1)
 expect(host.querySelector('.inapp-reminder-actions')).not.toBeNull()
 // Clicking Later (+2 h) snoozes only measurementReminders.
 act(()=>{[...host.querySelectorAll('.inapp-reminder-actions button')].find(b=>b.textContent==='Later (+2 h)').click()})
 expect(useStore.getState().S.measurementReminders.items.weight.overrideAt).toBe('14:00')
 for(const key of ['workouts','routines','week','bodyweight','measurements','reminder'])expect(useStore.getState().S[key]).toEqual(before[key])
 act(()=>{useStore.setState({S:saved});const select=host.querySelector('select');select.value='off';select.dispatchEvent(new Event('change',{bubbles:true}))})
 expect(host.querySelector('.inapp-reminders')).toBeNull()
 expect(JSON.parse(localStorage.getItem('gym_state_v1')).inAppReminderMode).toBe('off')
 expect(calls.sync).not.toHaveBeenCalled()
})
it('keeps overdue measurements visible across days and lets custom confirm reminders be completed inline',()=>{
 act(()=>useStore.setState({S:{
  ...useStore.getState().S,
  reminder:{on:false},
  measurementReminders:{notifications:false,items:{weight:{enabled:true,anchorDate:'2026-09-01',intervalUnit:'days',intervalValue:1}}},
  customReminders:[{id:'custom:c1',title:'Stretch',note:'',time:'09:00',repeat:{type:'daily'},startDate:'2026-09-09',link:null,mode:'confirm',enabled:true,doneThrough:null,snooze:null,createdAt:1,updatedAt:1}],
 }}))
 expect(host.textContent).toContain('Overdue')
 expect(host.textContent).toContain('Stretch')
 const doneBtn=[...host.querySelectorAll('.inapp-reminder-actions button')].find(b=>b.textContent==='Done')
 act(()=>doneBtn.click())
 expect(useStore.getState().S.customReminders[0].doneThrough).toBe('2026-09-10')
})
it.each([['en',{},'Today','Tomorrow'],['es',es,'Hoy','Mañana']])('shows weekly workout reminders as %s relative dates without writing data',(lang,dict,today,tomorrow)=>{
 _setLangState(lang,dict)
 act(()=>useStore.setState({S:{...useStore.getState().S,lang,week:{4:['a'],5:['a']},measurementReminders:{items:{}}}}))
 const before=structuredClone(useStore.getState().S)
 expect([...host.querySelectorAll('.inapp-reminder-open span')].map(node=>node.textContent)).toEqual([today+' · Upper',tomorrow+' · Upper'])
 expect(useStore.getState().S).toEqual(before);expect(localStorage.getItem('gym_state_v1')).toBeNull();expect(calls.sync).not.toHaveBeenCalled()
})
it('keeps weekday and date on a manual dated workout while recurring today remains relative',()=>{
 act(()=>useStore.setState({S:{...useStore.getState().S,dayPlan:{'2026-09-11':['a']},measurementReminders:{items:{}}}}))
 const before=structuredClone(useStore.getState().S)
 expect([...host.querySelectorAll('.inapp-reminder-open span')].map(node=>node.textContent)).toEqual(['Today · Upper',fmtDate('2026-09-11',true)+' · Upper'])
 expect(useStore.getState().S).toEqual(before);expect(calls.sync).not.toHaveBeenCalled()
})
