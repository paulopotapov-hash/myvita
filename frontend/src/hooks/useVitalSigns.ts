import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { vitalSignsService } from '../services/vitalSigns'
import type { VitalSignCreateRequest } from '../types/api'

const key = (patientId: string) => ['patients', patientId, 'vital-signs']

export function useVitalSigns(patientId: string) {
  return useQuery({
    queryKey: key(patientId),
    queryFn: ({ signal }) => vitalSignsService.list(patientId, signal),
    enabled: Boolean(patientId),
  })
}

export function useRecordVitalSigns(patientId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (payload: VitalSignCreateRequest) => vitalSignsService.record(patientId, payload),
    onSuccess: () => client.invalidateQueries({ queryKey: key(patientId) }),
  })
}
