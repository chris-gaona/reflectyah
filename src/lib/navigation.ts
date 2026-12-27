import { router } from 'expo-router'

// Closes an auth screen. Dismisses a modal if there is one, goes back if there is history,
// and otherwise lands on search. A page opened straight from a URL on web has nothing to go
// back to, and calling back there throws "POP was not handled by any navigator".
export function closeAuthScreen() {
  if (router.canDismiss()) {
    router.dismiss()
    return
  }

  if (router.canGoBack()) {
    router.back()
    return
  }

  router.replace('/')
}

// Leaves a testimony for the testimonies list. Navigate, not back, so it lands on the list
// even when the testimony was opened from somewhere else or the page was reloaded.
export function returnToTestimonies() {
  router.navigate('/testimonies')
}

// Closes any auth modals and lands on the search screen. Used after sign-in, sign-up, and
// password reset, so they end on search even when they were opened from the account screen.
// dismissAll throws "POP_TO_TOP was not handled" when there is no modal to close, such as a
// sign-in page reloaded on web. So it only runs when something can be dismissed.
export function returnToSearch() {
  if (router.canDismiss()) {
    router.dismissAll()
  }

  router.replace('/')
}
