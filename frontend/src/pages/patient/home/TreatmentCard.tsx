import { Link } from 'react-router-dom'
import { Icon } from '../../../components/Icon'
import { CardNote, DashboardCard } from '../../../components/dashboard/DashboardCard'
import { useMedications } from '../../../hooks/useClinicalData'

const SHOWN = 2

/** The active medication, as in "As minhas prescrições": name, dose and how often. */
export function TreatmentCard({ patientId }: { patientId: string }) {
  const medications = useMedications(patientId)
  const active = (medications.data?.items ?? []).filter((medication) => medication.status === 'active')
  return (
    <DashboardCard
      id="home-treatment"
      title="Tratamento"
      action={{ label: active.length > SHOWN ? `Ver prescrições (${active.length})` : 'Ver prescrições', to: '/patient/prescricoes' }}
      className="h-full"
    >
      {medications.isLoading && <CardNote>A carregar medicação…</CardNote>}
      {medications.isError && <CardNote>Não foi possível carregar a medicação.</CardNote>}
      {medications.data && active.length === 0 && <CardNote>Sem medicação ativa registada.</CardNote>}
      {active.length > 0 && (
        <ul className="flex flex-col gap-2">
          {active.slice(0, SHOWN).map((medication) => {
            const detail = [medication.dosage, medication.frequency].filter(Boolean).join(' · ')
            return (
              <li key={medication.id}>
                <Link
                  to="/patient/prescricoes"
                  className="flex items-center gap-3 rounded-xl bg-gradient-to-r from-teal-600 to-teal-500 px-3 py-1.5 text-white shadow-sm hover:from-teal-700 hover:to-teal-600"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/20" aria-hidden="true">
                    <Icon name="pill" className="h-4 w-4" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-semibold">{medication.name}</span>
                    {detail && <span className="truncate text-xs text-white/90">{detail}</span>}
                  </span>
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/20" aria-hidden="true">
                    <Icon name="forward" className="h-4 w-4" />
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </DashboardCard>
  )
}
