// @vitest-environment happy-dom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {MemoryRouter} from 'react-router-dom'
import {it,expect,beforeEach,afterEach,vi} from 'vitest'
import Home from './Home.jsx'
import Stats from './Stats.jsx'
import {ZoomCalendar,dayOverrideSheet} from '../sheets.jsx'
import {DEF,useStore} from '../store/useStore.js'
import {useUI} from '../store/useUI.js'
vi.mock('../sheets.jsx',async original=>({...await original(),dayOverrideSheet:vi.fn()}))
let root,host,S
beforeEach(()=>{globalThis.IS_REACT_ACT_ENVIRONMENT=true;vi.useFakeTimers();vi.setSystemTime(new Date('2026-09-28T12:00:00'));localStorage.clear();S={...structuredClone(DEF),lang:'en',trainingStartDate:'2026-07-15',routines:[{id:'upper',name:'Upper A',ex:[]},{id:'lower',name:'Lower A',ex:[]}],week:{1:['upper'],2:['lower']}};useStore.setState({S,user:null});useUI.setState({sheets:[]});host=document.createElement('div');document.body.append(host);root=createRoot(host)})
afterEach(()=>{act(()=>root.unmount());host.remove();vi.clearAllTimers();vi.useRealTimers();vi.clearAllMocks()})
const mount=()=>act(()=>root.render(<MemoryRouter><Home/></MemoryRouter>))
// Consistency lives in Progress; Today keeps the streak and a glance tile.
const mountWithProgress=()=>act(()=>root.render(<MemoryRouter initialEntries={['/stats?section=consistency']}><Home/><Stats/></MemoryRouter>))
it('opens the explicit consistency report from its own section without a global export shortcut',()=>{
 mountWithProgress();const before=JSON.stringify(useStore.getState().S)
 const section=host.querySelector('.consistency-card')
 const buttons=[...section.querySelectorAll('button')].filter(b=>b.getAttribute('aria-label')==='Consistency Report')
 expect(buttons).toHaveLength(1);expect(host.textContent).not.toContain('Export Reports')
 expect(section.textContent).not.toContain('Consistency Report')
 expect(buttons[0].closest('.consistency-heading')).not.toBeNull()
 act(()=>buttons[0].click());expect(useUI.getState().sheets).toHaveLength(1)
 const dialog=useUI.getState().sheets[0].render(()=>{})
 expect(dialog.props.reportType).toBe('consistency');expect(dialog.props.S).toBe(S)
 expect(dialog.props.anchor).toEqual(new Date('2026-09-28T12:00:00'))
 const sheet=document.createElement('div'),sheetRoot=createRoot(sheet)
 act(()=>sheetRoot.render(dialog));expect(sheet.querySelector('h3').textContent).toBe('Consistency Report')
 expect(JSON.stringify(useStore.getState().S)).toBe(before)
 act(()=>sheetRoot.unmount());useUI.getState().closeAll()
})
it('reflects today activity and the daily streak without marking added exercises as extras',()=>{
 S.trainingStartDate='2026-09-28';S.workouts=[{id:'planned',d:'2026-09-28',routineId:'upper',sessionOrigin:{type:'planned',routineId:'upper'},entries:['replaced','added1','added2','added3'].map(id=>({id,sets:[{done:true,r:8,w:50}]}))}];useStore.setState({S});mountWithProgress()
 const metric=label=>[...host.querySelectorAll('dt')].find(el=>el.textContent===label)?.nextElementSibling.textContent
 expect(metric('Planned')).toBe('1');expect(metric('Extra')).toBe('0');expect(metric('Active days')).toBe('1');expect(metric('Completion')).toBe('100%');expect(host.querySelector('.header-streak b').textContent).toBe('1')
 act(()=>useStore.getState().update(s=>s.workouts.push({...s.workouts[0],id:'extra',routineId:null,sessionOrigin:{type:'extra',routineId:null}})))
 expect(metric('Extra')).toBe('1');expect(metric('Active days')).toBe('1');expect(host.querySelector('.header-streak b').textContent).toBe('1')
})
it('advances today to tomorrow on matching completion, and opens its date without starting early',()=>{
 mount();expect(host.querySelector('.today-row').textContent).toContain('Today');expect(host.querySelector('.today-row').textContent).toContain('Upper A');act(()=>useStore.getState().update(s=>s.workouts.push({id:'done',routineId:'upper',d:'2026-09-28',entries:[{id:'exercise',sets:[{done:true,r:8}]}]})));const row=host.querySelector('button.today-row-main');expect(row.textContent).toContain('Tomorrow');expect(row.textContent).toContain('Lower A');act(()=>row.click());expect(dayOverrideSheet).toHaveBeenCalledWith('2026-09-29');expect(useStore.getState().S.active).toBeNull()
})
it('skips rest overrides and handles no upcoming workouts',()=>{
 S.workouts=[{id:'done',routineId:'upper',d:'2026-09-28',entries:[{id:'exercise',sets:[{done:true,r:8}]}]}];S.dayPlan={'2026-09-29':[],'2026-10-01':['lower']};useStore.setState({S});mount();expect(host.querySelector('.today-row').textContent).toContain('Lower A');expect(host.querySelector('.today-row').textContent).not.toContain('Tomorrow');act(()=>useStore.getState().update(s=>{s.week={};s.dayPlan={}}));expect(host.querySelector('.today-row').textContent).toContain('No upcoming workout')
})
it('does not count an active or canceled session as today completed',()=>{
 S.workouts=[{id:'cancel',cancelled:true,d:'2026-09-28',routineId:'upper',entries:[{id:'exercise',sets:[{done:true,r:8}]}]}];useStore.setState({S});mount();expect(host.querySelector('.today-row').textContent).toContain('Upper A');act(()=>useStore.getState().update(s=>{s.active={id:'live',name:'Upper A',routineId:'upper',start:Date.now(),d:'2026-09-28',entries:[{id:'exercise',sets:[{done:true,r:8}]}]}}));expect(host.querySelector('.today-row').textContent).toContain('in progress');expect(host.querySelector('.today-row').textContent).toContain('Today')
})
it.each([2026,2024])('renders every day and all twelve months of %i before and after tracking starts',year=>{
 S.trainingStartDate=year+'-07-15';act(()=>root.render(<MemoryRouter><ZoomCalendar S={S} initialLevel="months" initialAnchor={new Date(year,6,15)}/></MemoryRouter>));const months=host.querySelectorAll('.zoomcal-mini-month');expect(months).toHaveLength(12);expect(host.querySelectorAll('.zoomcal-mini-month i:not(.placeholder)')).toHaveLength(year===2024?366:365);expect(months[0].querySelectorAll('.untracked')).toHaveLength(31);expect(months[6].querySelectorAll('.untracked')).toHaveLength(14);expect(months[11].querySelectorAll('i:not(.placeholder)')).toHaveLength(31)
})
