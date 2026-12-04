import { useCallback, useEffect, useRef, useState } from 'react'
import { PcmDownsampler } from './wav'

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

type AudioContextClass = typeof AudioContext

function audioContextClass(): AudioContextClass | null {
  if (typeof window === 'undefined') return null
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextClass }).webkitAudioContext ?? null
}

interface Session {
  context: AudioContext
  stream: MediaStream
  source: MediaStreamAudioSourceNode
  processor: ScriptProcessorNode
  sink: GainNode
  pcm: PcmDownsampler
}

/**
 * Records one voice note with the microphone: start, then stop (to listen before sending)
 * or cancel. Stops by itself at MAX_VOICE_SECONDS.
 *
 * The sound is taken straight from the microphone with Web Audio and saved as WAV (16 kHz
 * mono), not with MediaRecorder: the desktop app's WebKit has no MediaRecorder and cannot
 * play WebM, while WAV records and plays everywhere. The microphone is released as soon as
 * recording ends; nothing is kept in browser storage.
 */
export function useVoiceRecorder() {
  const [state, setState] = useState<State>({ status: 'idle' })
  const session = useRef<Session | null>(null)
  const timer = useRef<number | null>(null)
  const noteUrl = state.status === 'recorded' ? state.note.url : null

  /** Releases the microphone and the audio graph; returns what was recorded. */
  const release = useCallback((): PcmDownsampler | null => {
    if (timer.current !== null) window.clearInterval(timer.current)
    timer.current = null
    const current = session.current
    session.current = null
    if (!current) return null
    current.processor.onaudioprocess = null
    current.source.disconnect()
    current.processor.disconnect()
    current.sink.disconnect()
    current.stream.getTracks().forEach((track) => track.stop())
    void current.context.close().catch(() => undefined)
    return current.pcm
  }, [])

  const stop = useCallback(() => {
    const pcm = release()
    if (!pcm) return
    if (pcm.length === 0) {
      setState({ status: 'error', message: 'Não foi captado som. Verifica o microfone e tenta outra vez.' })
      return
    }
    const file = new File([pcm.toWav()], 'mensagem-de-voz.wav', { type: 'audio/wav' })
    const seconds = Math.min(MAX_VOICE_SECONDS, Math.max(1, Math.round(pcm.seconds)))
    setState({ status: 'recorded', note: { file, durationSeconds: seconds, url: URL.createObjectURL(file) } })
  }, [release])

  const start = useCallback(async () => {
    const Context = audioContextClass()
    if (!Context || !navigator.mediaDevices?.getUserMedia) {
      setState({ status: 'error', message: 'Este dispositivo não permite gravar mensagens de voz aqui.' })
      return
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
    } catch {
      setState({ status: 'error', message: 'Sem acesso ao microfone. Autoriza o microfone nas definições e tenta outra vez.' })
      return
    }
    const context = new Context()
    if (context.state === 'suspended') await context.resume().catch(() => undefined)
    const source = context.createMediaStreamSource(stream)
    const processor = context.createScriptProcessor(4096, 1, 1)
    // The processor only runs while connected to the output; a silent gain keeps it quiet.
    const sink = context.createGain()
    sink.gain.value = 0
    const pcm = new PcmDownsampler(context.sampleRate)
    processor.onaudioprocess = (event) => pcm.push(event.inputBuffer.getChannelData(0))
    source.connect(processor)
    processor.connect(sink)
    sink.connect(context.destination)
    session.current = { context, stream, source, processor, sink, pcm }

    const started = Date.now()
    setState({ status: 'recording', seconds: 0 })
    timer.current = window.setInterval(() => {
      const seconds = Math.floor((Date.now() - started) / 1000)
      if (seconds >= MAX_VOICE_SECONDS) stop()
      else setState({ status: 'recording', seconds })
    }, 250)
  }, [stop])

  const cancel = useCallback(() => {
    release()
    setState({ status: 'idle' })
  }, [release])

  useEffect(() => () => { if (noteUrl) URL.revokeObjectURL(noteUrl) }, [noteUrl])
  // Leaving the conversation mid-recording releases the microphone.
  useEffect(() => () => { release() }, [release])

  return { state, start, stop, cancel }
}

export function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
