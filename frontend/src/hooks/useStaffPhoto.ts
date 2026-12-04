import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { staffPhotosService } from '../services/staffPhotos'

const KEY = ['staff-photos'] as const

/** The signed-in professional's photo (`enabled` false for patient sessions). */
export function useMyStaffPhoto(enabled = true) {
  return useQuery({ queryKey: [...KEY, 'mine'], queryFn: ({ signal }) => staffPhotosService.mine(signal), enabled })
}

function useRefresh() {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: KEY })
}

export function useUploadStaffPhoto() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: (photo: Blob) => staffPhotosService.upload(photo), onSettled: refresh })
}

export function useRemoveStaffPhoto() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: (photoId: string) => staffPhotosService.remove(photoId), onSettled: refresh })
}
