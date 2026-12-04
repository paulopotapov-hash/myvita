import { photoImageUrl } from '../services/patientPhotos'
import { staffPhotoImageUrl } from '../services/staffPhotos'
import { useMyPhoto } from './usePatientPhoto'
import { useSession } from './useSession'
import { useMyStaffPhoto } from './useStaffPhoto'

/**
 * The signed-in person's own photo for their avatar, or null for initials: a patient's
 * approved photo (a pending one is not shown yet), or a professional's photo.
 */
export function useMyAvatarUrl(): string | null {
  const { user } = useSession()
  const isPatient = user?.role === 'patient'
  const patient = useMyPhoto(Boolean(user) && isPatient)
  const staff = useMyStaffPhoto(Boolean(user) && !isPatient)
  if (!user) return null
  if (isPatient) return patient.data?.approved ? photoImageUrl(patient.data.approved.id) : null
  return staff.data?.photo ? staffPhotoImageUrl(staff.data.photo.id) : null
}
