// Pure routing rules for interview utterances: only interviewer speech may
// trigger an automatic AI answer; the user's microphone is logged separately.

import type { InterviewSpeaker } from './types'

export type { InterviewSpeaker }

export function normalizeTranscript(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

const FILLER_ONLY =
  /^(thanks|thank you|okay|ok|um+|uh+|yeah|right|so|hello|hi|hmm+|bye|goodbye)[.!?,\s]*$/i

/** Filter silence artifacts and acknowledgements that are not real questions. */
export function looksLikeQuestion(text: string): boolean {
  const t = normalizeTranscript(text)
  if (t.length < 8) return false
  if (FILLER_ONLY.test(t)) return false
  return /[a-z0-9]/i.test(t)
}

export function shouldAutoAnswer(
  source: InterviewSpeaker,
  text: string,
  autoAnswers: boolean,
  lastSubmittedQuestion: string | null
): boolean {
  if (!autoAnswers) return false
  if (source !== 'interviewer') return false
  const t = normalizeTranscript(text)
  if (!t) return false
  if (lastSubmittedQuestion && normalizeTranscript(lastSubmittedQuestion) === t) return false
  return looksLikeQuestion(t)
}

export function languageToIso(language: string): string | undefined {
  if (!language || language === 'auto') return undefined
  if (language.startsWith('en')) return 'en'
  if (language === 'hi') return 'hi'
  return language.slice(0, 2)
}
