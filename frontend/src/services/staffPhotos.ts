import { api } from '../lib/apiClient'
import type { MyStaffPhoto } from '../types/patientPhotos'

const BASE = '/api/v1/staff-photos'

/** Same-origin, cookie-authenticated, never cached: the server checks the clinic on every load. */
export function staffPhotoImageUrl(photoId: string): string {
  return `${BASE}/${encodeURIComponent(photoId)}/image`
}

/** A professional's own photo: no approval, used as soon as it is uploaded. */
export const staffPhotosService = {
  mine: (signal?: AbortSignal) => api.get<MyStaffPhoto>(`${BASE}/mine`, signal),
  upload: (photo: Blob) => {
    const form = new FormData()
    form.append('file', photo, 'foto.jpg')
    return api.postForm<MyStaffPhoto>(BASE, form)
  },
  remove: (photoId: string) => api.post<MyStaffPhoto>(`${BASE}/${encodeURIComponent(photoId)}/remove`),
}
