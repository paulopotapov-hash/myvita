import { MedicationsSection } from '../staff/MedicationsSection'
import { PatientSectionPage } from './PatientSectionPage'

export function PatientMedicationPage() {
  return (
    <PatientSectionPage title="As minhas prescrições" intro="O que a tua equipa clínica te prescreveu, cada prescrição com o seu documento, e a medicação que declaraste.">
      {(patientId) => <MedicationsSection patientId={patientId} canWrite={false} canDeclare title="Prescrições e medicação" />}
    </PatientSectionPage>
  )
}
