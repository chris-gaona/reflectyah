import { router } from 'expo-router'

// Closes any auth modals and lands on the search screen. Used after sign-in, sign-up, and
// password reset, so they end on search even when they were opened from the account screen.
export function returnToSearch() {
  router.dismissAll()
  router.replace('/')
}
