import type { SessionMinutes } from './meditation-settings'

// The prompts for one meditation session, shown in order. Fixed copy, written by hand, not
// generated. Wording is a first draft and is expected to change. Each length has its own set:
// shorter sessions get fewer prompts, and the 20-minute set adds a reread and a pause.
const promptsByMinutes: Record<SessionMinutes, readonly string[]> = {
  2: [
    'Read the passage slowly, once through.',
    'What is this saying about God, and how will you live it out today?',
  ],
  5: [
    'Read the passage slowly, once through.',
    'Notice the word or phrase that stands out to you.',
    'How will you live this out today?',
  ],
  10: [
    'Read the passage slowly, once through.',
    'Notice the word or phrase that stands out to you.',
    'What is this saying about God, and about you?',
    'How will you live this out today?',
  ],
  20: [
    'Read the passage slowly, once through.',
    'Read it again. Let one word or phrase stand out to you.',
    'Stay with that word. What is it saying about God?',
    'What is it saying about you?',
    'Be still with the verse for a minute.',
    'How will you live this out today?',
  ],
}

// The prompts for a session of this length, in order.
export function promptsForSession(minutes: SessionMinutes): readonly string[] {
  return promptsByMinutes[minutes]
}
