import { usePatientPhoto } from '../hooks/usePatientPhoto'
import { photoImageUrl } from '../services/patientPhotos'
import { Avatar } from './Avatar'

/**
 * A patient's avatar in staff lists: their approved photo when the professional may see
 * it, initials otherwise (and while it loads). Only for screens that already show the
 * patient to someone who may open their file.
 */
export function PatientAvatar({ patientId, name, size = 'md' }: { patientId: string; name: string; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' }) {
  const photo = usePatientPhoto(patientId)
  const approved = photo.data?.approved
  return <Avatar name={name} size={size} photoUrl={approved ? photoImageUrl(approved.id) : null} />
}
