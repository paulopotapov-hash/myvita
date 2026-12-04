import { useSession } from '../../hooks/useSession'
import { PatientInbox } from './patient/PatientInbox'
import { StaffMessagesWorkspace } from './staff/StaffMessagesWorkspace'

/** Patients (MyChart) get their chat-style list; professionals (Hyperspace) the two-column workspace. */
export function MessagesInboxPage() {
  const { user } = useSession()
  return user?.role === 'patient' ? <PatientInbox /> : <StaffMessagesWorkspace />
}
