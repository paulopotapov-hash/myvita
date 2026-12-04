import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { ConversationPublic } from '../../types/api'
import { ConversationListItem } from './ConversationListItem'

const BASE = {
  id: 'c1', clinic_id: null, patient_id: null, staff_id: null, patient_name: 'Ana', staff_name: 'Dr. Miguel Santos',
  status: 'open', closed_at: null, unread_count: 0, can_reply: true, team: null,
  created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z',
} as ConversationPublic

describe("the patient's conversation list", () => {
  it("shows the professional's photo when there is one", () => {
    const { container } = render(<MemoryRouter><ul><ConversationListItem conversation={{ ...BASE, staff_photo_id: 'sp1' }} to="/patient/mensagens/c1" /></ul></MemoryRouter>)
    expect(container.querySelector('img')).toHaveAttribute('src', '/api/v1/staff-photos/sp1/image')
  })

  it('falls back to initials without a photo', () => {
    const { container } = render(<MemoryRouter><ul><ConversationListItem conversation={BASE} to="/patient/mensagens/c1" /></ul></MemoryRouter>)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('DS')).toBeInTheDocument()
  })
})
