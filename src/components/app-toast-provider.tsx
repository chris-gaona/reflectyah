import { useSegments } from 'expo-router'
import { createContext, type ReactNode, useContext } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { type ToastVariant, useToast } from '../hooks/use-toast'
import { tabBarHeight } from '../theme/tab-bar'
import { Toast } from './toast'

type ShowAppToast = (text: string, variant?: ToastVariant) => void

const AppToastContext = createContext<ShowAppToast | null>(null)

// Same gap the search screen uses between its toast and the tabs.
const TOAST_BOTTOM_GAP = 12

// Mounted at the root so a message can outlive the screen that raised it, such as a
// success message shown just before a modal closes. On tab screens it sits just above the
// bottom tabs, matching the search screen's toast.
export function AppToastProvider({ children }: { children: ReactNode }) {
  const { message, variant, show } = useToast()
  const insets = useSafeAreaInsets()
  const segments = useSegments()
  // Screens outside the tabs (such as the account screen) have no tab bar, so the toast sits
  // just above the home indicator instead.
  const onTabs = segments[0] === '(tabs)'
  const bottomOffset =
    (onTabs ? tabBarHeight(insets.bottom) : insets.bottom) + TOAST_BOTTOM_GAP

  return (
    <AppToastContext.Provider value={show}>
      {children}
      {message !== null ? (
        <Toast
          message={message}
          variant={variant}
          bottomOffset={bottomOffset}
        />
      ) : null}
    </AppToastContext.Provider>
  )
}

export function useAppToast(): ShowAppToast {
  const show = useContext(AppToastContext)
  if (show === null) {
    throw new Error('useAppToast must be used inside AppToastProvider')
  }
  return show
}
