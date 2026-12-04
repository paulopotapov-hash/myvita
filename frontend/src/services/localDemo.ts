import { api } from '../lib/apiClient'
import type { UserPublic } from '../types/api'

export type DemoProfile = 'doctor' | 'patient' | 'admin'

export const localDemo = {
  status: () => api.get<{ enabled: boolean }>('/api/v1/auth/demo/status'),
  select: (profile: DemoProfile) => api.post<UserPublic>('/api/v1/auth/demo/select', { profile }),
}
