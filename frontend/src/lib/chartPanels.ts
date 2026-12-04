/** Panels of the Hyperspace clinical chart and consultation workspaces. */
export type ChartPanel = 'timeline' | 'notes' | 'history' | 'medications' | 'results' | 'documents' | 'appointments' | 'consents'

export const CHART_PANELS: { key: ChartPanel; label: string }[] = [
  { key: 'timeline', label: 'Linha temporal' },
  { key: 'notes', label: 'Notas' },
  { key: 'history', label: 'Histórico' },
  { key: 'medications', label: 'Medicação' },
  { key: 'results', label: 'Resultados' },
  { key: 'documents', label: 'Documentos' },
  { key: 'appointments', label: 'Consultas' },
  { key: 'consents', label: 'Consentimentos' },
]

const PANEL_KEYS = new Set<string>(CHART_PANELS.map((panel) => panel.key))

export function asPanel(value: string | null, fallback: ChartPanel): ChartPanel {
  return value && PANEL_KEYS.has(value) ? (value as ChartPanel) : fallback
}
