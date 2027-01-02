import { useCallback, useEffect, useState } from 'react'

import {
  getStoredKeepScreenAwake,
  setStoredKeepScreenAwake,
  subscribeToKeepScreenAwakeChanges,
} from '../lib/keep-screen-awake-choice'

// The keep-screen-on setting for this device. Every screen using it stays in step with the others.
export function useKeepScreenAwake() {
  const [enabled, setEnabledState] = useState(getStoredKeepScreenAwake)

  useEffect(() => {
    return subscribeToKeepScreenAwakeChanges(() => {
      setEnabledState(getStoredKeepScreenAwake())
    })
  }, [])

  const setEnabled = useCallback((next: boolean) => {
    setStoredKeepScreenAwake(next)
  }, [])

  return { enabled, setEnabled }
}
