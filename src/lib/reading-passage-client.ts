import { supabase } from './supabase'
import {
  mapFailedCall,
  parsePassageBody,
  type PassageResult,
} from './reading-passage-result'

// Asks the reading-passage function for one day's passage. Signed-in users only.
// Network and HTTP failures are named, so the day screen can say what went wrong.
export async function fetchReadingPassage(
  passageId: string,
): Promise<PassageResult> {
  const { data, error } = await supabase.functions.invoke('reading-passage', {
    body: { passageId },
  })

  if (error) {
    const failure = error as { name?: string; context?: { status?: number } }
    // A request that never got a response is reported as a network failure.
    const networkFailure = failure.name === 'FunctionsFetchError'
    return mapFailedCall(failure.context?.status, networkFailure)
  }

  return parsePassageBody(data)
}
