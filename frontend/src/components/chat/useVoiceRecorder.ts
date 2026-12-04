import { useCallback, useEffect, useRef, useState } from 'react'

/** Mirrors the backend limit (messages/attachments.py MAX_VOICE_SECONDS). */
export const MAX_VOICE_SECONDS = 300

export interface VoiceNote {
  file: File
  durationSeconds: number
  url: string
}

type State =
  | { status: 'idle' }
  | { status: 'recording'; seconds: number }
  | { status: 'recorded'; note: VoiceNote }
  | { status: 'error'; message: string }

/** What this browser records in, of the formats the backend accepts. */
function recordingFormat(): { mimeType: string; extension: string } | null {
  if (typeof MediaRecorder === 'undefined') return null
  const candidates = [
    { mimeType: 'audio/webm;codecs=opus', extension: 'webm' },
    { mimeType: 'audio/webm', extension: 'webm' },
    { mimeType: 'audio/mp4', extension: 'm4a' },
    { mimeType: 'audio/ogg;codecs=opus', extension: 'ogg' },
  ]
  return candidates.find((candidate) => MediaRecorder.isTypeSupported?.(candidate.mimeType)) ?? null
}

export function canRecordVoice(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && recordingFormat() !== null
}

/**
 * Records one voice note with the microphone: start, then stop (to listen before sending)
 * or cancel. Stops by itself at MAX_VOICE_SECONDS. The microphone is released as soon as
 * recording ends; nothing is kept in browser storage.
 */
export function useVoiceRecorder() {
  const [state, setState] = useState<State>({ status: 'idle' })
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const chunks = useRef<Blob[]>([])
  const started = useRef(0)
  const timer = useRef<number | null>(null)
  const discard = useRef(false)
  const noteUrl = state.status === 'recorded' ? state.note.url : null

  const release = useCallback(() => {
    if (timer.current !== null) window.clearInterval(timer.current)
    timer.current = null
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
  }, [])

  const stop = useCallback(() => {
    if (recorder.current?.state === 'recording') recorder.current.stop()
  }, [])

  const start = useCallback(async () => {
    const format = recordingFormat()
    if (!format || !navigator.mediaDevices?.getUserMedia) {
      setState({ status: 'error', message: 'Este navegador não permite gravar mensagens de voz.' })
      return
    }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      setState({ status: 'error', message: 'Sem acesso ao microfone. Autoriza o microfone nas definições e tenta outra vez.' })
      return
    }
    chunks.current = []
    discard.current = false
    const media = new MediaRecorder(stream.current, { mimeType: format.mimeType })
    recorder.current = media
    media.ondataavailable = (event) => { if (event.data.size > 0) chunks.current.push(event.data) }
    media.onstop = () => {
      release()
      const seconds = Math.min(MAX_VOICE_SECONDS, Math.max(1, Math.round((Date.now() - started.current) / 1000)))
      if (discard.current || chunks.current.length === 0) {
        setState({ status: 'idle' })
        return
      }
      const type = format.mimeType.split(';')[0]
      const file = new File(chunks.current, `mensagem-de-voz.${format.extension}`, { type })
      setState({ status: 'recorded', note: { file, durationSeconds: seconds, url: URL.createObjectURL(file) } })
    }
    started.current = Date.now()
    media.start(250)
    setState({ status: 'recording', seconds: 0 })
    timer.current = window.setInterval(() => {
      const seconds = Math.floor((Date.now() - started.current) / 1000)
      if (seconds >= MAX_VOICE_SECONDS) stop()
      else setState({ status: 'recording', seconds })
    }, 250)
  }, [release, stop])

  const cancel = useCallback(() => {
    if (recorder.current?.state === 'recording') {
      discard.current = true
      recorder.current.stop()
    } else {
      setState({ status: 'idle' })
    }
  }, [])

  useEffect(() => () => { if (noteUrl) URL.revokeObjectURL(noteUrl) }, [noteUrl])
  // Leaving the conversation mid-recording releases the microphone.
  useEffect(() => () => {
    discard.current = true
    if (recorder.current?.state === 'recording') recorder.current.stop()
    release()
  }, [release])

  return { state, start, stop, cancel }
}

export function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
