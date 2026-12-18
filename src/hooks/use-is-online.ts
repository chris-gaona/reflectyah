import { useNetworkState } from 'expo-network'

// Search and voice need the server, so they depend on connectivity.
// Unknown (not yet resolved on launch) counts as online, so the UI doesn't flash offline.
export function useIsOnline() {
  const { isConnected, isInternetReachable } = useNetworkState()
  return isConnected !== false && isInternetReachable !== false
}
