import { describe, expect, it } from 'vitest'
import { PcmDownsampler, VOICE_SAMPLE_RATE } from './wav'

const ascii = (buffer: ArrayBuffer, offset: number, length: number) =>
  String.fromCharCode(...new Uint8Array(buffer, offset, length))

describe('PcmDownsampler', () => {
  it('keeps 48 kHz chunks as 16 kHz 16-bit samples, across chunk boundaries', () => {
    const pcm = new PcmDownsampler(48_000)
    pcm.push(new Float32Array(4096).fill(0.5))
    pcm.push(new Float32Array(48_000 - 4096).fill(0.5))
    expect(pcm.rate).toBe(VOICE_SAMPLE_RATE)
    expect(pcm.length).toBe(16_000)
    expect(pcm.seconds).toBe(1)
  })

  it('handles 44.1 kHz and clips loud input', () => {
    const pcm = new PcmDownsampler(44_100)
    pcm.push(new Float32Array(44_100).fill(3))
    expect(pcm.length).toBe(16_000)
    const view = new DataView(pcm.toWav())
    expect(view.getInt16(44, true)).toBe(0x7fff)
  })

  it('writes a playable WAV header (RIFF, PCM, mono, 16 kHz, 16-bit)', () => {
    const pcm = new PcmDownsampler(16_000)
    pcm.push(new Float32Array([0, -1, 1, 0.5]))
    const wav = pcm.toWav()
    const view = new DataView(wav)
    expect(wav.byteLength).toBe(44 + 8)
    expect([ascii(wav, 0, 4), ascii(wav, 8, 4), ascii(wav, 12, 4), ascii(wav, 36, 4)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data'])
    expect(view.getUint32(4, true)).toBe(36 + 8)
    expect([view.getUint16(20, true), view.getUint16(22, true), view.getUint32(24, true), view.getUint16(34, true)]).toEqual([1, 1, 16_000, 16])
    expect(view.getUint32(40, true)).toBe(8)
    expect([view.getInt16(44, true), view.getInt16(46, true), view.getInt16(48, true)]).toEqual([0, -0x8000, 0x7fff])
  })
})
