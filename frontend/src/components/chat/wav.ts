/** Voice notes are kept at 16 kHz mono, 16-bit: clear speech, about 1.9 MB a minute. */
export const VOICE_SAMPLE_RATE = 16_000

/**
 * Takes the microphone's samples (usually 44.1 or 48 kHz, -1..1) chunk by chunk and keeps
 * them as 16-bit PCM at VOICE_SAMPLE_RATE, averaging the samples of each output step.
 */
export class PcmDownsampler {
  readonly rate: number
  private readonly step: number
  private boundary: number
  private consumed = 0
  private sum = 0
  private count = 0
  private parts: Int16Array[] = []
  length = 0

  constructor(inputRate: number) {
    this.rate = Math.min(VOICE_SAMPLE_RATE, Math.round(inputRate))
    this.step = inputRate / this.rate
    this.boundary = this.step
  }

  push(input: Float32Array) {
    const out = new Int16Array(Math.ceil(input.length / this.step) + 1)
    let written = 0
    for (let index = 0; index < input.length; index += 1) {
      this.sum += input[index]
      this.count += 1
      this.consumed += 1
      if (this.consumed >= this.boundary) {
        const sample = Math.max(-1, Math.min(1, this.sum / this.count))
        out[written] = sample < 0 ? sample * 0x8000 : sample * 0x7fff
        written += 1
        this.sum = 0
        this.count = 0
        this.boundary += this.step
      }
    }
    if (written > 0) {
      this.parts.push(out.slice(0, written))
      this.length += written
    }
  }

  get seconds(): number {
    return this.length / this.rate
  }

  /** A WAV file (RIFF, PCM, mono): every browser and the desktop app play it. */
  toWav(): ArrayBuffer {
    const buffer = new ArrayBuffer(44 + this.length * 2)
    const view = new DataView(buffer)
    const text = (offset: number, value: string) => {
      for (let index = 0; index < value.length; index += 1) view.setUint8(offset + index, value.charCodeAt(index))
    }
    text(0, 'RIFF')
    view.setUint32(4, 36 + this.length * 2, true)
    text(8, 'WAVE')
    text(12, 'fmt ')
    view.setUint32(16, 16, true) // PCM header size
    view.setUint16(20, 1, true) // PCM
    view.setUint16(22, 1, true) // mono
    view.setUint32(24, this.rate, true)
    view.setUint32(28, this.rate * 2, true) // bytes per second
    view.setUint16(32, 2, true) // bytes per frame
    view.setUint16(34, 16, true) // bits per sample
    text(36, 'data')
    view.setUint32(40, this.length * 2, true)
    let offset = 44
    for (const part of this.parts) {
      for (const sample of part) {
        view.setInt16(offset, sample, true)
        offset += 2
      }
    }
    return buffer
  }
}
