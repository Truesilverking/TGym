import { uid } from './format.js'

// Presentation order only: schedule arrays, history and routine records are untouched.
export function orderedRoutines(S) {
 const rows=(S?.routines || []).filter(Boolean), byId=new Map(rows.map(r=>[r.id,r]))
 const ids=[...new Set([...(Array.isArray(S.routineOrder)?S.routineOrder:[]),...rows.map(r=>r.id)])]
 return ids.map(id=>byId.get(id)).filter(Boolean)
}
export function reorderRoutine(S,id,targetId) {
 const ids=orderedRoutines(S).map(r=>r.id), from=ids.indexOf(id), to=ids.indexOf(targetId)
 if(from<0||to<0||from===to)return
 ids.splice(to,0,...ids.splice(from,1));S.routineOrder=ids
}
export function duplicateRoutine(S, routineId, formatCopyName = name => `${name} (Copy)`) {
 const routines = Array.isArray(S?.routines) ? S.routines : []
 const idx = routines.findIndex(r => r?.id === routineId)
 if (idx < 0) return null
 const src = routines[idx]
 const taken = new Set(routines.map(r => String(r?.name || '').trim().toLocaleLowerCase()))
 const base = formatCopyName(src.name)
 let name = base
 let suffix = 2
 while (taken.has(name.trim().toLocaleLowerCase())) {
  name = `${base} ${suffix++}`
 }
 const copy = JSON.parse(JSON.stringify(src))
 copy.id = uid()
 copy.name = name
 if (Array.isArray(copy.guideSlots)) {
  copy.guideSlots = copy.guideSlots.map(slot => ({ ...slot, id: uid() }))
 }
 S.routines.splice(idx + 1, 0, copy)
 if (Array.isArray(S.routineOrder)) {
  const orderIdx = S.routineOrder.indexOf(routineId)
  if (orderIdx >= 0) S.routineOrder.splice(orderIdx + 1, 0, copy.id)
 }
 return copy
}
