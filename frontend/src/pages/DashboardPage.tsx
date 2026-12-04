import { AdminDashboard } from './admin/AdminDashboard'
import { ClinicianDashboard } from './hyperspace/ClinicianDashboard'
import { ReceptionDashboard } from './hyperspace/ReceptionDashboard'
import { PatientDashboard } from './patient/PatientDashboard'
import { useSession } from '../hooks/useSession'
import { hyperspaceProfile } from '../lib/hyperspace'

/** Home page per working profile (Hyperspace) or the patient portal (MyChart). */
export function DashboardPage() {
  const { user } = useSession()
  if (!user) return null
  if (user.role === 'patient') return <PatientDashboard />

  switch (hyperspaceProfile(user)) {
    case 'clinic_admin':
      return <AdminDashboard />
    case 'reception':
      return <ReceptionDashboard />
    case 'doctor':
    case 'nurse':
    case 'physiotherapist':
      return <ClinicianDashboard />
    default:
      return null
  }
}
