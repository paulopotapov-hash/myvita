import { useState } from 'react'
import { useAttachmentUrl } from '../../hooks/useMessages'
import { formatFileSize } from '../../lib/formatFile'
import { messagesService } from '../../services/messages'
import type { MessageAttachmentPublic } from '../../types/api'
import { Icon } from '../Icon'
import { formatDuration } from './useVoiceRecorder'

/** Saves a blob under its name, the way the documents page downloads a file. */
function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

/**
 * What a message carries, inside its bubble: a photo shown at once, a voice note to play,
 * a PDF or record document to download. Each load is checked and audited by the server.
 */
export function MessageAttachmentView({ conversationId, attachment }: { conversationId: string; attachment: MessageAttachmentPublic }) {
  const media = attachment.kind === 'image' || attachment.kind === 'audio'
  const { url, isError } = useAttachmentUrl(conversationId, attachment.id, media)
  const [downloading, setDownloading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [unplayable, setUnplayable] = useState(false)

  if (attachment.kind === 'image') {
    if (isError) return <p className="text-sm text-red-700">Não foi possível abrir a fotografia.</p>
    return url ? (
      <a href={url} target="_blank" rel="noreferrer" className="-mx-1.5 -mt-0.5 mb-1 block overflow-hidden rounded-lg">
        <img src={url} alt={`Fotografia: ${attachment.filename}`} className="max-h-72 w-full max-w-xs object-cover" />
      </a>
    ) : (
      <div aria-label="A carregar a fotografia" className="mb-1 h-40 w-64 max-w-full animate-pulse rounded-lg bg-slate-200" />
    )
  }

  const download = async () => {
    setDownloading(true)
    setFailed(false)
    try {
      const { blob } = await messagesService.attachment(conversationId, attachment.id)
      saveBlob(blob, attachment.filename)
    } catch {
      setFailed(true)
    } finally {
      setDownloading(false)
    }
  }

  if (attachment.kind === 'audio') {
    if (isError) return <p className="text-sm text-red-700">Não foi possível abrir a mensagem de voz.</p>
    return (
      <div className="flex min-w-60 items-center gap-2 py-0.5">
        <Icon name="mic" className="h-5 w-5 shrink-0 text-teal-700" />
        {unplayable ? (
          // A format this device cannot play (e.g. WebM in the desktop app): offer the file instead.
          <span className="flex min-w-0 flex-1 items-center justify-between gap-2 text-sm text-slate-600">
            {failed ? 'Não foi possível transferir.' : 'Não é possível ouvir aqui.'}
            <button type="button" onClick={download} disabled={downloading} className="shrink-0 font-semibold text-teal-700 hover:underline disabled:opacity-60">
              Transferir
            </button>
          </span>
        ) : url ? (
          <audio
            controls
            src={url}
            preload="metadata"
            onError={() => setUnplayable(true)}
            aria-label={`Mensagem de voz, ${formatDuration(attachment.duration_seconds ?? 0)}`}
            className="h-9 min-w-0 flex-1"
          />
        ) : (
          <span className="h-9 flex-1 animate-pulse rounded-full bg-slate-200" aria-label="A carregar a mensagem de voz" />
        )}
        <span className="shrink-0 text-xs tabular-nums text-slate-500">{formatDuration(attachment.duration_seconds ?? 0)}</span>
      </div>
    )
  }

  return (
    <button
      type="button"
      disabled={downloading}
      onClick={download}
      className="mb-1 flex w-64 max-w-full items-center gap-3 rounded-lg bg-slate-900/5 px-3 py-2 text-left hover:bg-slate-900/10 disabled:opacity-60"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
        <Icon name="file" className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-slate-900">{attachment.filename}</span>
        <span className="block text-xs text-slate-500">
          {failed ? 'Não foi possível descarregar' : `${attachment.kind === 'document' ? 'Documento da ficha · ' : ''}${formatFileSize(attachment.file_size)}`}
        </span>
      </span>
      <Icon name="download" className="h-5 w-5 shrink-0 text-slate-500" />
      <span className="sr-only">Descarregar</span>
    </button>
  )
}
