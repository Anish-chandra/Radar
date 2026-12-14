// Pure audio helpers shared by the renderer capture pipeline and tests.

export function rms(samples: Float32Array): number {
  if (samples.length === 0) return 0
  let sum = 0
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i]
  return Math.sqrt(sum / samples.length)
}

export function floatToPcm16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff)
  }
  return out
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
}

/** 16-bit mono PCM WAV (default 16 kHz), the format Whisper endpoints expect. */
export function encodeWav(samples: Float32Array | Int16Array, sampleRate = 16000): Uint8Array {
  const pcm = samples instanceof Int16Array ? samples : floatToPcm16(samples)
  const dataSize = pcm.length * 2
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)
  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true) // fmt chunk size
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // byte rate
  view.setUint16(32, 2, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  writeAscii(view, 36, 'data')
  view.setUint32(40, dataSize, true)
  new Uint8Array(buffer, 44).set(new Uint8Array(pcm.buffer, pcm.byteOffset, dataSize))
  return new Uint8Array(buffer)
}

export function parseWavHeader(bytes: Uint8Array): {
  valid: boolean
  channels?: number
  sampleRate?: number
  bitsPerSample?: number
  dataSize?: number
} {
  if (bytes.length < 44) return { valid: false }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const riff = String.fromCharCode(...bytes.subarray(0, 4))
  const wave = String.fromCharCode(...bytes.subarray(8, 12))
  if (riff !== 'RIFF' || wave !== 'WAVE') return { valid: false }
  return {
    valid: true,
    channels: view.getUint16(22, true),
    sampleRate: view.getUint32(24, true),
    bitsPerSample: view.getUint16(34, true),
    dataSize: view.getUint32(40, true)
  }
}

export function base64FromBytes(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return btoa(bin)
}

export interface SegmenterOptions {
  /** Linear RMS amplitude above which a block counts as speech. */
  threshold?: number
  /** Trailing silence that ends an utterance. */
  silenceMs?: number
  minUtteranceMs?: number
  maxUtteranceMs?: number
  sampleRate?: number
}

type ResolvedOptions = Required<SegmenterOptions>

/**
 * Energy-based utterance segmentation: speech start detection, silence-based
 * flush, and a maximum utterance length. Pure and deterministic for tests.
 */
export class UtteranceSegmenter {
  private readonly opts: ResolvedOptions
  private chunks: Float32Array[] = []
  private samples = 0
  private silenceSamples = 0
  private speaking = false

  constructor(options: SegmenterOptions = {}) {
    this.opts = {
      threshold: options.threshold ?? 0.012,
      silenceMs: options.silenceMs ?? 1800,
      minUtteranceMs: options.minUtteranceMs ?? 400,
      maxUtteranceMs: options.maxUtteranceMs ?? 15000,
      sampleRate: options.sampleRate ?? 16000
    }
  }

  private msToSamples(ms: number): number {
    return Math.round((ms * this.opts.sampleRate) / 1000)
  }

  get isSpeaking(): boolean {
    return this.speaking
  }

  get bufferedSamples(): number {
    return this.samples
  }

  /** Feed one block; returns zero or more completed utterances. */
  process(chunk: Float32Array): Float32Array[] {
    const done: Float32Array[] = []
    if (chunk.length === 0) return done
    const level = rms(chunk)
    if (level >= this.opts.threshold) {
      this.speaking = true
      this.silenceSamples = 0
      this.push(chunk)
    } else if (this.speaking) {
      this.push(chunk)
      this.silenceSamples += chunk.length
      if (this.silenceSamples >= this.msToSamples(this.opts.silenceMs)) {
        const u = this.flush()
        if (u) done.push(u)
      }
    }
    if (this.speaking && this.samples >= this.msToSamples(this.opts.maxUtteranceMs)) {
      const u = this.flush()
      if (u) done.push(u)
    }
    return done
  }

  /** Force the current utterance out (e.g. on stop). */
  flushNow(): Float32Array | null {
    return this.flush()
  }

  private push(chunk: Float32Array): void {
    this.chunks.push(chunk)
    this.samples += chunk.length
  }

  private flush(): Float32Array | null {
    const chunks = this.chunks
    const total = this.samples
    this.chunks = []
    this.samples = 0
    this.silenceSamples = 0
    this.speaking = false
    if (total < this.msToSamples(this.opts.minUtteranceMs)) return null
    const out = new Float32Array(total)
    let offset = 0
    for (const c of chunks) {
      out.set(c, offset)
      offset += c.length
    }
    return out
  }
}
