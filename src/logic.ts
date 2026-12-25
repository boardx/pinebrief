import type { Grant } from './grants.ts'

export const DAY = 86_400_000
export const dateKey = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10)
export const text = (v:unknown, max=100) => typeof v === 'string' ? v.replace(/[\u0000-\u001f]+/g,' ').trim().slice(0,max) : ''
export const isId = (v:unknown):v is string => typeof v==='string' && /^[1-9]\d{0,11}$/.test(v)
export const plans = {free:1,solo:3,consultant:5,studio:20}
export function sourceKey(value:unknown){
  return typeof value==='string' && ['linkedin','reddit','facebook','x','bluesky','fediverse','share'].includes(value)?value:'direct'
}
export type Criteria = ReturnType<typeof criteria>
export function criteria(data:Record<string,unknown>){
  const threshold = Number(data.min)
  return {
    q:text(data.q,120), smart:data.smart===true, applicant:text(data.applicant,120), category:text(data.category,140),
    min:Number.isFinite(threshold) && threshold>0 ? Math.min(1e10,Math.round(threshold)) : 0,
    within:[7,30,90].includes(Number(data.within)) ? Number(data.within) : 0,
    noShare:data.noShare === true, sort:['deadline','funding'].includes(String(data.sort)) ? String(data.sort) : 'recent'
  }
}
export function terms(q:string){return [...new Set(q.toLowerCase().split(',').map(x=>x.trim()).filter(Boolean))].slice(0,8)}
export function haystack(g:Grant){return [g.title,g.agency,g.code,g.number,...g.categories,g.summary].join(' ').toLowerCase()}

export function matchReasons(g:Grant, filter:Criteria){
  const hit=terms(filter.q).filter(x=>haystack(g).includes(x))
  const notes = []
  if(hit.length) notes.push('Matched '+hit.join(', '))
  if(filter.applicant) notes.push('Applicant type listed')
  if(filter.category) notes.push(filter.category)
  if(filter.min) notes.push('Ceiling meets target')
  if(filter.noShare) notes.push('No cost share listed')
  if(filter.within) notes.push('Due within '+filter.within+' days')
  return notes
}

export function brief(g:Grant, now=Date.now()){
  const remaining = g.close ? Math.round((Date.parse(g.close)-Date.parse(dateKey(now)))/DAY) : null
  const limited = /invited to apply|invitation only|by invitation|directed announcement|non[- ]competitive|selected applicants only/i.test(g.title+' '+g.summary)
  const flag = limited ? 'Check invitation restrictions' : remaining===null ? 'Confirm the closing date' :
    remaining<0 ? 'Past the listed deadline' : remaining<=7 ? 'Short application window' :
    g.costShare===true ? 'Check matching funds' : 'Review applicant fit'
  const tasks = [
    limited ? 'Look for a named recipient or invitation requirement before investing time.' :
    g.eligibility.length ? 'Compare the listed applicant types with your legal status and check the notice for geographic limits.' :
    'Read the eligibility section in the notice. This listing has no detailed applicant types.',
    g.costShare===true ? 'Identify a source of matching funds and confirm which contributions count.' :
    g.costShare===false ? 'No cost share is listed. Check allowable costs and indirect cost limits.' :
    'Verify whether matching funds or in-kind contributions are required.',
    remaining === null ? 'Find the submission window and time zone in the official notice.' :
    remaining<=3 ? 'Check the submission portal and cutoff time before drafting.' :
    'Aim to finish the package by '+dateKey(Date.parse(g.close)-Math.min(7,Math.max(1,Math.floor(remaining/4)))*DAY)+', leaving time for validation.'
  ]
  return {remaining,flag,tasks}
}
export function parseSummary(input:unknown){
  if(typeof input !== 'string') return null
  const result=input.replace(/^\s*<think>[\s\S]*?<\/think>/i,'').trim()
  return result.length>=30 && result.length<=700 && !/https?:|<|>|\$|\d|\[|\]/i.test(result) ? result : null
}
