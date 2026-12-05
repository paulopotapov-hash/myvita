import { PatientConsentChoices } from '../../components/consents/PatientConsentChoices'
import { PatientSectionPage } from './PatientSectionPage'

export function PatientConsentsPage() {
  return (
    <PatientSectionPage title="Os meus consentimentos" intro="Decide o que a clínica pode fazer com os teus dados. Podes mudar quando quiseres.">
      {(patientId) => <PatientConsentChoices patientId={patientId} />}
    </PatientSectionPage>
  )
}
