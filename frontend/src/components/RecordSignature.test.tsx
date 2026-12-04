import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RecordSignature } from './RecordSignature'
import { ApiError } from '../lib/apiClient'
import { medicalRecordsService } from '../services/medicalRecords'
import type { MedicalRecordPatientView, MedicalRecordPublic } from '../types/api'

vi.mock('../services/medicalRecords')

const record: MedicalRecordPublic = {
  view: 'staff', id: 'r1', clinic_id: 'c1', patient_id: 'p1', author_staff_id: 's1', author_name: 'Dr. Miguel Santos', title: 'Nota', content: 'Dose: 50 mg',
  visibility: 'internal', visibility_changed_at: null, visibility_changed_by_name: null, version: 3, status: 'unsigned', signed_at: null, signed_by_name: null,
  content_hash: null, addenda: [], created_at: '2026-11-13T09:00:00Z', updated_at: '2026-11-13T09:00:00Z',
}
const signed: MedicalRecordPublic = { ...record, status: 'signed', signed_at: '2026-11-13T09:30:00Z', signed_by_name: 'Dr. Miguel Santos', content_hash: 'a'.repeat(64) }

function show(value: MedicalRecordPublic | MedicalRecordPatientView, canWrite = true) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <RecordSignature record={value} canWrite={canWrite} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.mocked(medicalRecordsService.sign).mockResolvedValue(signed)
  vi.mocked(medicalRecordsService.addAddendum).mockResolvedValue({ ...signed, status: 'amended' })
})

describe('RecordSignature', () => {
  it('signs only after an explicit confirmation, with the version on screen', async () => {
    const user = userEvent.setup()
    show(record)
    await user.click(screen.getByRole('button', { name: 'Assinar' }))
    expect(medicalRecordsService.sign).not.toHaveBeenCalled()
    expect(screen.getByText(/deixa de poder ser editada/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Assinar nota' }))
    await waitFor(() => expect(medicalRecordsService.sign).toHaveBeenCalledWith('r1', 3))
  })

  it('shows the backend refusal instead of pretending the note was signed', async () => {
    const user = userEvent.setup()
    vi.mocked(medicalRecordsService.sign).mockRejectedValue(new ApiError(403, 'Só o autor pode assinar a nota.', { detail: 'Só o autor pode assinar a nota.' }))
    show(record)
    await user.click(screen.getByRole('button', { name: 'Assinar' }))
    await user.click(screen.getByRole('button', { name: 'Assinar nota' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Só o autor pode assinar a nota.')
    expect(screen.queryByText('Assinada')).not.toBeInTheDocument()
  })

  it('shows who signed and the addenda, and adds an addendum to a signed note', async () => {
    const user = userEvent.setup()
    show({ ...signed, status: 'amended', addenda: [{ id: 'x1', author_name: 'Enf. Rita', content: 'Correção: 5 mg.', created_at: '2026-11-13T10:00:00Z' }] })
    expect(screen.getByText('Assinada')).toBeInTheDocument()
    expect(screen.getByText(/assinatura clínica interna/)).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Adendas' })).toHaveTextContent('Correção: 5 mg.')
    expect(screen.queryByRole('button', { name: 'Assinar' })).not.toBeInTheDocument()
    await user.type(screen.getByLabelText(/Nova adenda/), ' Confirmado. ')
    await user.click(screen.getByRole('button', { name: 'Acrescentar adenda' }))
    await waitFor(() => expect(medicalRecordsService.addAddendum).toHaveBeenCalledWith('r1', 'Confirmado.'))
  })

  it('gives readers without write access (and patients) no signing or addendum controls', () => {
    show(record, false)
    expect(screen.queryByRole('button', { name: 'Assinar' })).not.toBeInTheDocument()
    const patientView: MedicalRecordPatientView = {
      view: 'patient', id: 'r1', author_name: 'Dr. Miguel Santos', title: 'Nota', content: '…', signed_at: '2026-11-13T09:30:00Z', signed_by_name: 'Dr. Miguel Santos',
      addenda: [{ id: 'x1', author_name: 'Dr. Miguel Santos', content: 'Adenda visível', created_at: '2026-11-13T10:00:00Z' }], created_at: '2026-11-13T09:00:00Z', updated_at: '2026-11-13T09:00:00Z',
    }
    show(patientView, false)
    expect(screen.getByText('Adenda visível')).toBeInTheDocument()
    expect(screen.queryByLabelText(/Nova adenda/)).not.toBeInTheDocument()
  })
})

describe('RecordSignature driven by the note menu', () => {
  it('shows no inline actions and runs signing and addenda when the menu asks', async () => {
    const user = userEvent.setup()
    const onSigningChange = vi.fn()
    const onAmendingChange = vi.fn()
    const client = new QueryClient()
    const { rerender } = render(
      <QueryClientProvider client={client}>
        <RecordSignature record={record} canWrite signing={false} onSigningChange={onSigningChange} amending={false} onAmendingChange={onAmendingChange} />
      </QueryClientProvider>,
    )
    expect(screen.getByText('Por assinar')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Assinar' })).not.toBeInTheDocument()
    rerender(
      <QueryClientProvider client={client}>
        <RecordSignature record={record} canWrite signing onSigningChange={onSigningChange} amending={false} onAmendingChange={onAmendingChange} />
      </QueryClientProvider>,
    )
    await user.click(screen.getByRole('button', { name: 'Assinar nota' }))
    await waitFor(() => expect(medicalRecordsService.sign).toHaveBeenCalledWith('r1', 3))

    // Signed: the adenda is written in a side sheet opened from the menu, never inline.
    rerender(
      <QueryClientProvider client={client}>
        <RecordSignature record={signed} canWrite signing={false} onSigningChange={onSigningChange} amending={false} onAmendingChange={onAmendingChange} />
      </QueryClientProvider>,
    )
    expect(screen.queryByRole('textbox', { name: /Nova adenda/ })).not.toBeInTheDocument()
    rerender(
      <QueryClientProvider client={client}>
        <RecordSignature record={signed} canWrite signing={false} onSigningChange={onSigningChange} amending onAmendingChange={onAmendingChange} />
      </QueryClientProvider>,
    )
    await user.type(screen.getByRole('textbox', { name: /Nova adenda/ }), 'Confirmado.')
    await user.click(screen.getByRole('button', { name: 'Acrescentar adenda' }))
    await waitFor(() => expect(medicalRecordsService.addAddendum).toHaveBeenCalledWith('r1', 'Confirmado.'))
    await waitFor(() => expect(onAmendingChange).toHaveBeenCalledWith(false))
  })
})
