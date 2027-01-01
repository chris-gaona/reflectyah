import { useState } from 'react'

import { pinPassage, type PinnedPassage } from '../lib/pinned-passage'
import {
  forgetPinHistory,
  readPinHistory,
  removeFromPinHistory,
  savePinHistory,
} from '../lib/pinned-passage-history'

const NO_PINS: PinnedPassage[] = []

export type PinHistoryState = {
  // Newest first. Empty for anonymous, signed-out, or no-user states.
  pins: readonly PinnedPassage[]
  // Pins the verse again, which makes it the day's pin and moves it to the top of the history.
  pinAgain: (pin: PinnedPassage) => void
  // Removes the verse from the history. Does not change the day's pin.
  removePin: (pin: PinnedPassage) => void
  clearAll: () => void
}

// The user's pinned verses, saved on this device. Pass null for anonymous or signed-out users,
// so nothing is read or written for them.
export function usePinHistory(userId: string | null): PinHistoryState {
  // Bumped after each write so the component re-renders with the saved list.
  const [, setRevision] = useState(0)

  // Read on every render. The list is small and local, and this keeps it correct when the user changes.
  const pins = userId == null ? NO_PINS : readPinHistory(userId)

  function bump() {
    setRevision(value => value + 1)
  }

  function pinAgain(pin: PinnedPassage) {
    if (userId == null) {
      return
    }
    pinPassage(userId, pin)
    bump()
  }

  function removePin(pin: PinnedPassage) {
    if (userId == null) {
      return
    }
    savePinHistory(userId, removeFromPinHistory(readPinHistory(userId), pin))
    bump()
  }

  function clearAll() {
    if (userId == null) {
      return
    }
    forgetPinHistory(userId)
    bump()
  }

  return { pins, pinAgain, removePin, clearAll }
}
