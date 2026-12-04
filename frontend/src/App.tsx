import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ProtectedRoute } from './app/ProtectedRoute'
import { RoleRoute } from './app/RoleRoute'
import { RootRedirect } from './app/RootRedirect'
import { AppLayout } from './layouts/AppLayout'
import { PatientLayout } from './layouts/PatientLayout'
import { LoginPage } from './pages/auth/LoginPage'
import { InvitationAcceptPage } from './pages/auth/InvitationAcceptPage'
import { PasswordResetConfirmPage, PasswordResetRequestPage } from './pages/auth/PasswordResetPages'
import { DashboardPage } from './pages/DashboardPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PatientProfilePage } from './pages/patient/PatientProfilePage'
import { AppointmentsPage } from './pages/staff/AppointmentsPage'
import { PatientsPage } from './pages/staff/PatientsPage'
import { PatientDetailPage } from './pages/staff/PatientDetailPage'
import { PatientChartRoute } from './pages/hyperspace/ChartWorkspace'
import { EncounterWorkspace } from './pages/hyperspace/EncounterWorkspace'
import { NotificationsPage } from './pages/NotificationsPage'
import { StaffManagementPage } from './pages/admin/StaffManagementPage'
import { AccountsPage } from './pages/admin/AccountsPage'
import { AuditPage } from './pages/admin/AuditPage'
import { AccountSecurityPage } from './pages/AccountSecurityPage'
import { AccountProfilePage } from './pages/AccountProfilePage'
import { PatientDashboard } from './pages/patient/PatientDashboard'
import { HealthSummaryPage } from './pages/patient/HealthSummaryPage'
import { BookingFlowPage } from './pages/patient/BookingFlowPage'
import { PatientAppointmentDetailPage } from './pages/patient/PatientAppointmentDetailPage'
import { RescheduleFlowPage } from './pages/patient/RescheduleFlowPage'
import { PatientAppointmentsPage } from './pages/patient/PatientAppointmentsPage'
import { PatientConsentsPage } from './pages/patient/PatientConsentsPage'
import { PatientDocumentsPage } from './pages/patient/PatientDocumentsPage'
import { PatientMedicationPage } from './pages/patient/PatientMedicationPage'
import { PatientResultsPage } from './pages/patient/PatientResultsPage'
import { MessagesInboxPage } from './pages/messages/MessagesInboxPage'
import { ConversationPage } from './pages/messages/ConversationPage'
import { MyAgendaPage } from './pages/scheduling/MyAgendaPage'
import { SchedulingAdminPage } from './pages/scheduling/SchedulingAdminPage'

/** Old links to /patient/registos (e.g. earlier notifications) open the health summary, keeping ?record=. */
function LegacyRecordsRedirect() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/patient/saude', search }} replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/convite" element={<InvitationAcceptPage />} />
      <Route path="/recuperar-acesso" element={<PasswordResetRequestPage />} />
      <Route path="/redefinir-palavra-passe" element={<PasswordResetConfirmPage />} />

      <Route
        path="/app"
        element={
          <ProtectedRoute>
            <RoleRoute allow={['staff', 'clinic_admin']}>
              <AppLayout />
            </RoleRoute>
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="consultas" element={<AppointmentsPage />} />
        <Route path="notificacoes" element={<NotificationsPage />} />
        <Route path="mensagens" element={<MessagesInboxPage />} />
        <Route path="mensagens/:conversationId" element={<ConversationPage />} />
        <Route path="perfil" element={<AccountProfilePage />} />
        <Route path="seguranca" element={<AccountSecurityPage />} />
        <Route path="agenda" element={<MyAgendaPage />} />
        <Route path="agendas" element={<SchedulingAdminPage />} />
        <Route
          path="pacientes"
          element={
            <RoleRoute allow={['staff', 'clinic_admin']}>
              <PatientsPage />
            </RoleRoute>
          }
        />
        <Route
          path="pacientes/:id"
          element={
            <RoleRoute allow={['staff', 'clinic_admin']}>
              <PatientChartRoute />
            </RoleRoute>
          }
        />
        <Route
          path="pacientes/:id/completa"
          element={
            <RoleRoute allow={['staff', 'clinic_admin']}>
              <PatientDetailPage />
            </RoleRoute>
          }
        />
        <Route path="pacientes/:id/nota" element={<EncounterWorkspace />} />
        <Route path="pacientes/:id/consulta/:appointmentId" element={<EncounterWorkspace />} />
        <Route
          path="equipa"
          element={
            <RoleRoute allow={['clinic_admin']}>
              <StaffManagementPage />
            </RoleRoute>
          }
        />
        <Route
          path="auditoria"
          element={
            <RoleRoute allow={['clinic_admin']}>
              <AuditPage />
            </RoleRoute>
          }
        />
        <Route
          path="contas"
          element={
            <RoleRoute allow={['clinic_admin']}>
              <AccountsPage />
            </RoleRoute>
          }
        />
      </Route>

      <Route
        path="/patient"
        element={
          <ProtectedRoute>
            <RoleRoute allow={['patient']}>
              <PatientLayout />
            </RoleRoute>
          </ProtectedRoute>
        }
      >
        <Route index element={<PatientDashboard />} />
        <Route path="consultas" element={<PatientAppointmentsPage />} />
        <Route path="consultas/marcar" element={<BookingFlowPage />} />
        <Route path="consultas/:appointmentId" element={<PatientAppointmentDetailPage />} />
        <Route path="consultas/:appointmentId/remarcar" element={<RescheduleFlowPage />} />
        <Route path="perfil" element={<PatientProfilePage />} />
        <Route path="consentimentos" element={<PatientConsentsPage />} />
        <Route path="seguranca" element={<AccountSecurityPage />} />
        <Route path="saude" element={<HealthSummaryPage />} />
        <Route path="documentos" element={<PatientDocumentsPage />} />
        <Route path="resultados" element={<PatientResultsPage />} />
        <Route path="prescricoes" element={<PatientMedicationPage />} />
        <Route path="medicacao" element={<Navigate to="/patient/prescricoes" replace />} />
        <Route path="registos" element={<LegacyRecordsRedirect />} />
        <Route path="notificacoes" element={<NotificationsPage />} />
        <Route path="mensagens" element={<MessagesInboxPage />} />
        <Route path="mensagens/:conversationId" element={<ConversationPage />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
