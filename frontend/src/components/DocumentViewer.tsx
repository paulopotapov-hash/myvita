import { LoadingSpinner } from './LoadingSpinner'
import { useDocumentViewUrl } from '../hooks/useDocuments'
import { ApiError } from '../lib/apiClient'
import { toUserMessage } from '../lib/errorMessages'
import type { DocumentPublic } from '../types/api'

/** A document shown in the app, without saving it: the picture itself, or the PDF in the
 * system's PDF viewer (zoom, pages, print). The file is fetched as a view, not a download. */
export function DocumentViewer({ document }: { document: DocumentPublic }) {
  const view = useDocumentViewUrl(document.id)
  if (view.isLoading) return <LoadingSpinner label="A abrir o documento…" />
  if (view.isError || !view.url) {
    const gone = view.error instanceof ApiError && (view.error.status === 403 || view.error.status === 404)
    return (
      <p role="alert" className="text-sm text-red-700">
        {gone ? 'Não tens acesso a este documento ou ele já não está disponível.' : toUserMessage(view.error)}
      </p>
    )
  }
  return (
    <div className="rounded-xl bg-slate-200/70 p-3">
      {document.content_type.startsWith('image/') ? (
        <img
          src={view.url}
          alt={document.title}
          className="mx-auto max-h-[70vh] w-auto max-w-full rounded-sm bg-slate-950 object-contain"
        />
      ) : (
        <iframe src={`${view.url}#navpanes=0&view=FitH`} title={`Documento: ${document.title}`} className="h-[75vh] w-full rounded-sm bg-white" />
      )}
    </div>
  )
}
