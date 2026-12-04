import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { addDays, clinicToday, formatClinicTime, WEEKDAYS } from '../../lib/clinicTime'
import type { Absence, Agenda, AgendaAppointment } from '../../types/scheduling'

import { dayBounds, labels, type CalendarView } from './calendarTime'

const colors: Record<string, string> = {
  scheduled: 'border-teal-500 bg-teal-50 text-teal-950', confirmed: 'border-teal-500 bg-teal-50 text-teal-950',
  completed: 'border-slate-400 bg-slate-100 text-slate-700', cancelled: 'border-rose-400 bg-rose-50 text-rose-900',
  no_show: 'border-orange-500 bg-orange-50 text-orange-950',
}
const hour = 3_600_000
const rowHeight = 68
type Entry = { start: number; end: number; name: string; detail: string; color: string; id: string; open: () => void }
function positionEntries(entries: Entry[]) {
  const ends: number[] = []
  let group: { lane: number; lanes: number }[] = []
  return [...entries].sort((a, b) => a.start - b.start || b.end - a.end).map(entry => {
    if (ends.every(end => end <= entry.start)) { ends.length = 0; group = [] }
    const free = ends.findIndex(end => end <= entry.start)
    const lane = free < 0 ? ends.length : free
    ends[lane] = entry.end
    const position = { lane, lanes: ends.length }
    group.push(position)
    for (const item of group) item.lanes = ends.length
    return { entry, position }
  })
}

export function AgendaCalendar({ data, first, last, view, onDay, onAppointment, onAbsence }: {
  data: Agenda; first: string; last: string; view: CalendarView
  onDay: (day: string) => void; onAppointment: (item: AgendaAppointment) => void; onAbsence: (item: Absence) => void
}) {
  const [now, setNow] = useState(Date.now)
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  useLayoutEffect(() => { if (scroll.current) scroll.current.scrollTop = 8 * rowHeight }, [first, view])
  const entries: Entry[] = [
    ...data.appointments.map(a => ({ start: Date.parse(a.scheduled_at), end: Date.parse(a.ends_at), id: a.id, name: a.patient_name,
      detail: labels[a.status] ?? a.status, color: colors[a.status] ?? colors.completed, open: () => onAppointment(a) })),
    ...data.absences.map(a => ({ start: Date.parse(a.starts_at), end: Date.parse(a.ends_at), id: a.id,
      name: a.kind === 'vacation' ? 'Férias' : 'Indisponível', detail: 'Ausência', color: 'border-amber-500 bg-amber-50 text-amber-950', open: () => onAbsence(a) })),
  ]
  const days: string[] = []
  for (let day = first; day <= last; day = addDays(day, 1)) days.push(day)
  const today = clinicToday(new Date(now))
  const time = (instant: number) => formatClinicTime(new Date(instant).toISOString())
  if (view === 'Mês') return <div className="grid grid-cols-7 overflow-hidden rounded-xl border border-slate-200 bg-slate-200 gap-px">
    {WEEKDAYS.map(d => <span key={d} className="bg-slate-50 py-2 text-center text-xs font-medium text-slate-600">{d.slice(0, 3)}</span>)}
    {days.map((day, index) => {
      const [start, end] = dayBounds(day)
      const items = entries.filter(e => e.start < end && e.end > start)
      return <button key={day} style={index === 0 ? { gridColumnStart: (new Date(first+'T12:00Z').getUTCDay()+6)%7+1 } : undefined}
        aria-label={day + ', ' + items.length + (items.length === 1 ? ' evento' : ' eventos')} onClick={() => onDay(day)} className="min-h-20 min-w-0 bg-white p-1.5 text-left align-top hover:bg-teal-50 sm:p-3">
        <span className={'block text-sm font-semibold ' + (day === today ? 'text-teal-700 underline' : '')}>{Number(day.slice(-2))}</span>
        {items.slice(0, 2).map(e => <span key={e.id} className={'mt-1 block truncate rounded border-l-2 px-1 text-xs '+e.color}>{time(Math.max(start,e.start))} {e.name}</span>)}
        {items.length > 2 && <span className="text-xs text-slate-600">+{items.length-2}</span>}
      </button>
    })}
  </div>
  return <div ref={scroll} aria-label="Grelha horária de Lisboa" tabIndex={0} className="max-h-[65vh] overflow-auto rounded-2xl bg-slate-50">
    <div className="grid" style={{ gridTemplateColumns: 'repeat('+days.length+', minmax(0,1fr))', minWidth: days.length > 1 ? 840 : undefined }}>
      {days.map(day => {
        const [start,end] = dayBounds(day)
        const hours = (end-start)/hour
        const weekdayIndex = (new Date(day+'T12:00Z').getUTCDay()+6)%7
        const weekday = WEEKDAYS[weekdayIndex]
        const rules = data.rules.filter(rule => (!rule.valid_from || rule.valid_from <= day) && (!rule.valid_until || rule.valid_until >= day))
        const working = rules.filter(rule => rule.weekday === weekdayIndex)
        const items = entries.filter(e => e.start < end && e.end > start)
        return <div key={day} className="border-r border-slate-200 last:border-r-0">
          <button onClick={() => onDay(day)} className={'sticky top-0 z-10 w-full border-b border-slate-200 py-2 text-sm font-semibold '+(day===today?'bg-teal-50 text-teal-700':'bg-slate-50 text-slate-700')}>{weekday} · {Number(day.slice(-2))}</button>
          <div className="relative" style={{height:hours*rowHeight}}>
            {Array.from({length:hours}, (_,i) => <div key={i} style={{height:rowHeight}} className="border-b border-slate-100 pl-1 text-[10px] tabular-nums text-slate-500">{time(start+i*hour)}</div>)}
            {rules.length > 0 && Array.from({ length: hours * 4 }, (_, slot) => {
              const clock = time(start + slot * hour / 4)
              if (working.some(rule => rule.start_time.slice(0,5) <= clock && clock < rule.end_time.slice(0,5))) return null
              return <div aria-hidden="true" title="Fora do horário habitual" key={slot} className="absolute left-8 right-0 bg-slate-100/70" style={{top:slot*rowHeight/4,height:rowHeight/4}}/>
            })}
            <div className="absolute inset-y-0 left-8 right-0.5">
              {positionEntries(items).map(({entry:e,position:p}) => <button key={e.id} onClick={e.open}
                title={time(e.start)+'–'+time(e.end)+' · '+e.name+' · '+e.detail}
                className={'absolute overflow-hidden rounded-lg border-l-[3px] px-1 text-left text-xs leading-tight hover:brightness-95 focus:z-10 '+e.color}
                style={{top:(Math.max(start,e.start)-start)/hour*rowHeight,height:(Math.min(end,e.end)-Math.max(start,e.start))/hour*rowHeight,
                  left:(100*p.lane/p.lanes)+'%',width:'calc('+100/p.lanes+'% - 1px)'}}>
                <strong className="block truncate">{e.name}</strong><span>{time(e.start)} · {e.detail}</span>
              </button>)}
            </div>
            {now >= start && now < end && <div aria-label={'Hora atual '+time(now)} className="pointer-events-none absolute inset-x-0 border-t-2 border-teal-600" style={{top:(now-start)/hour*rowHeight}}/>}
          </div>
        </div>
      })}
    </div>
  </div>
}
