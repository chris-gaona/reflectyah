import * as Clipboard from 'expo-clipboard'
import { Platform, Share } from 'react-native'

import type { SearchPassage } from './bible-search'

// Plain text used for both copy and share, so the two actions always match.
// Example: "John 3:16 (NIV)\nFor God so loved the world..."
export function formatPassage(passage: SearchPassage): string {
  return `${passage.reference} (${passage.translation})\n${passage.text}`
}

// Returns true when the text reached the clipboard.
export async function copyPassage(passage: SearchPassage): Promise<boolean> {
  return Clipboard.setStringAsync(formatPassage(passage))
}

export type ShareOutcome = 'shared' | 'dismissed' | 'unsupported'

// Opens the native share sheet. On web, uses the Web Share API when the browser has it.
// Otherwise the caller should fall back to copying.
export async function sharePassage(
  passage: SearchPassage,
): Promise<ShareOutcome> {
  const message = formatPassage(passage)

  if (Platform.OS === 'web') {
    if (typeof navigator === 'undefined' || !navigator.share) {
      return 'unsupported'
    }
    try {
      await navigator.share({ text: message, title: passage.reference })
      return 'shared'
    } catch (error) {
      // The user closing the browser share sheet rejects with AbortError.
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'dismissed'
      }
      throw error
    }
  }

  const result = await Share.share(
    { message, title: passage.reference },
    { dialogTitle: `Share ${passage.reference}`, subject: passage.reference },
  )

  if (result.action === Share.dismissedAction) {
    return 'dismissed'
  }
  return 'shared'
}
