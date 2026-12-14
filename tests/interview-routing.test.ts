import { describe, expect, it } from 'vitest'
import { languageToIso, looksLikeQuestion, normalizeTranscript, shouldAutoAnswer } from '../src/shared/interview-routing'

describe('interview routing', () => {
  it('normalizes whitespace', () => {
    expect(normalizeTranscript('  hello   world \n')).toBe('hello world')
  })

  it('filters fillers and tiny fragments', () => {
    expect(looksLikeQuestion('okay')).toBe(false)
    expect(looksLikeQuestion('thanks')).toBe(false)
    expect(looksLikeQuestion('um')).toBe(false)
    expect(looksLikeQuestion('hi')).toBe(false)
    expect(looksLikeQuestion('What is polymorphism?')).toBe(true)
  })

  it('auto-answers only interviewer speech', () => {
    expect(shouldAutoAnswer('interviewer', 'What is polymorphism?', true, null)).toBe(true)
    expect(shouldAutoAnswer('user', 'What is polymorphism?', true, null)).toBe(false)
    expect(shouldAutoAnswer('interviewer', 'What is polymorphism?', false, null)).toBe(false)
  })

  it('prevents duplicate and empty submissions', () => {
    expect(shouldAutoAnswer('interviewer', 'What is polymorphism?', true, 'What is polymorphism?')).toBe(false)
    expect(shouldAutoAnswer('interviewer', '   ', true, null)).toBe(false)
    expect(shouldAutoAnswer('interviewer', 'okay', true, null)).toBe(false)
  })

  it('maps languages to ISO codes', () => {
    expect(languageToIso('en-US')).toBe('en')
    expect(languageToIso('en-IN')).toBe('en')
    expect(languageToIso('hi')).toBe('hi')
    expect(languageToIso('auto')).toBeUndefined()
    expect(languageToIso('')).toBeUndefined()
  })
})
