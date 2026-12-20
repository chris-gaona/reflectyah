import { Platform } from 'react-native'

// Expo Router's default tab bar content height (TABBAR_HEIGHT_UIKIT in expo-router).
export const TAB_BAR_CONTENT_HEIGHT = 49

// Extra space below the tab icons and labels, on top of the system inset.
export const TAB_BAR_BOTTOM_PADDING = Platform.OS === 'android' ? 12 : 0

// Total height of the bottom tab bar, given the device's bottom safe-area inset.
// Shared so code outside the tab navigator (such as app-wide toasts) can sit just above it.
export function tabBarHeight(bottomInset: number) {
  return TAB_BAR_CONTENT_HEIGHT + bottomInset + TAB_BAR_BOTTOM_PADDING
}
