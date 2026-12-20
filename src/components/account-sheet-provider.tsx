import { router } from 'expo-router'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import { AccountSheet } from './account-sheet'

type AccountSheetContextValue = {
  open: () => void
}

const AccountSheetContext = createContext<AccountSheetContextValue | null>(null)

// Owns the account sheet and renders it above the whole app, so the bottom tabs
// are covered too. Mount once, in the root layout.
export function AccountSheetProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  // Sign-in and sign-up open after the sheet closes, so the two don't overlap.
  const pendingRouteRef = useRef<'/sign-in' | '/sign-up' | null>(null)

  useEffect(() => {
    if (!isOpen && pendingRouteRef.current !== null) {
      const route = pendingRouteRef.current
      pendingRouteRef.current = null
      router.push(route)
    }
  }, [isOpen])

  const open = useCallback(() => setIsOpen(true), [])
  const close = useCallback(() => setIsOpen(false), [])
  const goTo = useCallback((route: '/sign-in' | '/sign-up') => {
    pendingRouteRef.current = route
    setIsOpen(false)
  }, [])
  const onSignIn = useCallback(() => goTo('/sign-in'), [goTo])
  const onCreateAccount = useCallback(() => goTo('/sign-up'), [goTo])

  const value = useMemo(() => ({ open }), [open])

  return (
    <AccountSheetContext.Provider value={value}>
      {children}
      {isOpen ? (
        <AccountSheet
          onClose={close}
          onSignIn={onSignIn}
          onCreateAccount={onCreateAccount}
        />
      ) : null}
    </AccountSheetContext.Provider>
  )
}

// Returns open(), which shows the account sheet from anywhere in the app.
export function useAccountSheet(): AccountSheetContextValue {
  const context = useContext(AccountSheetContext)
  if (context === null) {
    throw new Error('useAccountSheet must be used inside AccountSheetProvider')
  }
  return context
}
