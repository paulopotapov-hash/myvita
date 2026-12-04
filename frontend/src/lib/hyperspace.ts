import type { UserPublic } from '../types/api'

/**
 * Hyperspace (the professional area under /app) adapts its navigation and home
 * page to the working profile. The profile is derived from the account the
 * backend returns; it only decides what to SHOW. Every request is still
 * authorised by the backend (app/core/clinical_access.py, scheduling service).
 *
 * "reception" is the existing administrative staff role (staff_role=admin): the
 * backend grants it clinic-wide appointment logistics and patient identifiers,
 * and nothing clinical.
 */
export type HyperspaceProfile = 'doctor' | 'nurse' | 'physiotherapist' | 'reception' | 'clinic_admin'

type Account = Pick<UserPublic, 'role' | 'staff_role'>

export function hyperspaceProfile(user: Account | null | undefined): HyperspaceProfile | null {
  if (!user) return null
  if (user.role === 'clinic_admin') return 'clinic_admin'
  if (user.role !== 'staff') return null
  switch (user.staff_role) {
    case 'doctor':
      return 'doctor'
    case 'nurse':
      return 'nurse'
    case 'physiotherapist':
      return 'physiotherapist'
    case 'admin':
      return 'reception'
    default:
      return null
  }
}

export const PROFILE_LABELS: Record<HyperspaceProfile, string> = {
  doctor: 'Médico',
  nurse: 'Enfermagem',
  physiotherapist: 'Fisioterapia',
  reception: 'Receção',
  clinic_admin: 'Administração da clínica',
}

/** Doctor or nurse: the only roles the backend grants clinical reads (care assignment still applies). */
export function canOpenClinicalChart(user: Account | null | undefined): boolean {
  const profile = hyperspaceProfile(user)
  return profile === 'doctor' || profile === 'nurse'
}

/**
 * Who gets a non-empty answer from GET /api/v1/patients: clinic admins and
 * reception (clinic-wide directory), doctors and nurses (their care team).
 * Physiotherapists currently receive an empty list from the backend.
 */
export function canSearchPatients(user: Account | null | undefined): boolean {
  const profile = hyperspaceProfile(user)
  return profile !== null && profile !== 'physiotherapist'
}

/** Where a patient found in Hyperspace opens: the clinical chart, or the directory for non-clinical roles. */
export function patientTarget(user: Account | null | undefined, patient: { id: string; full_name: string }): string {
  if (canOpenClinicalChart(user)) return `/app/pacientes/${patient.id}`
  return `/app/pacientes?search=${encodeURIComponent(patient.full_name)}`
}
