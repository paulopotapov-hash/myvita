import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AgendaCalendar } from './AgendaCalendar'
import { dayBounds, moveMonth, resolveClinicInput } from './calendarTime'

describe('Calendário de Lisboa', () => {
  it.each([['2026-03-29', 23], ['2026-10-25', 25]] as const)('mede o dia %s em horas reais', (date, hours) => {
    const [start, end] = dayBounds(date)
    expect((end-start)/3_600_000).toBe(hours)
  })
  it('rejeita horas inexistentes e repetidas, preservando o instante de uma marcação existente', () => {
    expect(resolveClinicInput('2026-03-29T01:30')).toBeNull()
    expect(resolveClinicInput('2026-10-25T01:30')).toBeNull()
    expect(resolveClinicInput('2026-10-25T01:30', '2026-10-25T00:30:00Z')).toBe('2026-10-25T00:30:00.000Z')
  })
  it('avança de janeiro para fevereiro sem saltar meses', () => {
    expect(moveMonth('2028-01-31', 1)).toBe('2028-02-01')
  })
  it('separa as duas ocorrências de 01:15 no outono e abre a consulta correta', async () => {
    const onAppointment = vi.fn()
    const appointments = ['00','01'].map((hour,i) => ({id:hour, patient_id:hour, patient_name:'Paciente '+i, appointment_type:'Consulta', status:'confirmed',
      scheduled_at:'2026-10-25T'+hour+':15:00Z', ends_at:'2026-10-25T'+hour+':45:00Z'}))
    render(<AgendaCalendar data={{staff_id:'p',appointments,absences:[],rules:[]}} first="2026-10-25" last="2026-10-25" view="Dia" onDay={vi.fn()} onAbsence={vi.fn()} onAppointment={onAppointment}/>)
    const [first, second] = screen.getAllByRole('button', {name:/Paciente/})
    expect(first.style.top).not.toBe(second.style.top)
    expect(first.style.height).toBe(second.style.height)
    await userEvent.click(second)
    expect(onAppointment).toHaveBeenCalledWith(appointments[1])
  })
})
