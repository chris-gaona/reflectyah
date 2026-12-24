import { Platform, Share } from 'react-native'

import type { SearchResult } from './bible-search'
import { formatPassage } from './passage-format'
import type { ShareOutcome } from './passage-share'

// Shown under the commentary on screen, and repeated in the shared text so the
// commentary keeps its label when it's pasted somewhere else.
export const AI_DISCLAIMER =
  'Commentary is written by AI and can make mistakes. Check the passages against your Bible.'

// The whole answer as plain text: the question, the commentary, the passages, then the
// disclaimer and the API.Bible credit. Pure, so it can be tested without a device.
export function formatAnswer(question: string, result: SearchResult): string {
  const passages = result.passages.map(formatPassage)
  // API.Bible repeats the same credit on each passage, so list each distinct line once.
  const credits = Array.from(
    new Set(result.passages.map(passage => passage.credit)),
  ).filter(credit => credit.length > 0)

  const sections = [
    `Question: ${question}`,
    result.commentary.trim(),
    passages.length > 0 ? `Passages\n\n${passages.join('\n\n')}` : '',
    AI_DISCLAIMER,
    credits.join('\n'),
  ]
  return sections.filter(section => section.length > 0).join('\n\n')
}

// Opens the native share sheet with the whole answer. On web, uses the Web Share API when
// the browser has it. Otherwise the caller should fall back to copying.
export async function shareAnswer(
  question: string,
  result: SearchResult,
): Promise<ShareOutcome> {
  const message = formatAnswer(question, result)

  if (Platform.OS === 'web') {
    if (typeof navigator === 'undefined' || !navigator.share) {
      return 'unsupported'
    }
    try {
      await navigator.share({ text: message, title: 'ReflectYah' })
      return 'shared'
    } catch (error) {
      // The user closing the browser share sheet rejects with AbortError.
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'dismissed'
      }
      throw error
    }
  }

  const shareResult = await Share.share(
    { message, title: 'ReflectYah' },
    { dialogTitle: 'Share answer', subject: 'ReflectYah' },
  )

  if (shareResult.action === Share.dismissedAction) {
    return 'dismissed'
  }
  return 'shared'
}
