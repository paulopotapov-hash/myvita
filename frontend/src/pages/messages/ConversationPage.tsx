import { useSession } from '../../hooks/useSession'
import { PatientConversation } from './patient/PatientConversation'
import { StaffMessagesWorkspace } from './staff/StaffMessagesWorkspace'

/**
 * /…/mensagens/:conversationId. Patients (MyChart) get the full-screen conversation;
 * professionals (Hyperspace) the two-column workspace with this conversation selected,
 * so notification deep links keep working.
 */
export function ConversationPage() {
  const { user } = useSession()
  return user?.role === 'patient' ? <PatientConversation /> : <StaffMessagesWorkspace />
}
