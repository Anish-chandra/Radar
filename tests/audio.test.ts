import { describe, expect, it } from 'vitest'
import { encodeWav, floatToPcm16, parseWavHeader, rms, UtteranceSegmenter } from '../src/shared/audio'

describe('audio helpers', () => {
  it('computes RMS energy', () => {
    expect(rms(new Float32Array([]))).toBe(0)
    expect(rms(new Float32Array([0, 0, 0, 0]))).toBe(0)
    expect(rms(new Float32Array([1, -1, 1, -1]))).toBeCloseTo(1)
    expect(rms(new Float32Array([0.5, 0.5]))).toBeCloseTo(0.5)
  })

  it('converts and clamps to 16-bit PCM', () => {
    const pcm = floatToPcm16(new Float32Array([0, 0.5, -0.5, 2, -2]))
    expect(Array.from(pcm)).toEqual([0, 16384, -16384, 32767, -32768])
  })

  it('writes a valid 16 kHz mono 16-bit WAV', () => {
    const wav = encodeWav(new Float32Array(160), 16000)
    const h = parseWavHeader(wav)
    expect(h.valid).toBe(true)
    expect(h.channels).toBe(1)
    expect(h.sampleRate).toBe(16000)
    expect(h.bitsPerSample).toBe(16)
    expect(h.dataSize).toBe(320)
    expect(wav.length).toBe(44 + 320)
    expect(String.fromCharCode(...wav.subarray(0, 4))).toBe('RIFF')
  })

  it('rejects non-WAV input in the header parser', () => {
    expect(parseWavHeader(new Uint8Array(10)).valid).toBe(false)
    expect(parseWavHeader(new Uint8Array(64)).valid).toBe(false)
  })
})

const opts = {
  threshold: 0.01,
  silenceMs: 100,
  minUtteranceMs: 50,
  maxUtteranceMs: 500,
  sampleRate: 1000 // 1 sample = 1 ms
}
const speech = (n: number): Float32Array => new Float32Array(n).fill(0.5)
const silence = (n: number): Float32Array => new Float32Array(n)

describe('utterance segmenter', () => {
  it('ignores leading silence', () => {
    const seg = new UtteranceSegmenter(opts)
    expect(seg.process(silence(500))).toEqual([])
    expect(seg.isSpeaking).toBe(false)
  })

  it('flushes an utterance after the silence threshold', () => {
    const seg = new UtteranceSegmenter(opts)
    expect(seg.process(speech(100))).toEqual([])
    expect(seg.process(silence(50))).toEqual([])
    const out = seg.process(silence(50))
    expect(out).toHaveLength(1)
    expect(out[0].length).toBe(200)
  })

  it('drops utterances shorter than the minimum', () => {
    const seg = new UtteranceSegmenter({ ...opts, minUtteranceMs: 300 })
    seg.process(speech(100))
    expect(seg.process(silence(100))).toEqual([])
  })

  it('splits at the maximum utterance duration', () => {
    const seg = new UtteranceSegmenter({ ...opts, maxUtteranceMs: 200, silenceMs: 100000 })
    const out: Float32Array[] = []
    for (let i = 0; i < 5; i++) out.push(...seg.process(speech(100)))
    expect(out.length).toBeGreaterThanOrEqual(2)
    expect(out[0].length).toBe(200)
  })

  it('resets silence counting when speech resumes', () => {
    const seg = new UtteranceSegmenter(opts)
    seg.process(speech(100))
    expect(seg.process(silence(60))).toEqual([])
    seg.process(speech(100))
    const out = seg.process(silence(100))
    expect(out).toHaveLength(1)
    expect(out[0].length).toBe(360)
  })

  it('flushNow returns the pending utterance once', () => {
    const seg = new UtteranceSegmenter(opts)
    seg.process(speech(100))
    const u = seg.flushNow()
    expect(u?.length).toBe(100)
    expect(seg.flushNow()).toBeNull()
  })
})
