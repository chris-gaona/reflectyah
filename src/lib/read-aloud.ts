import type { SearchResult } from './bible-search'

// Longest piece sent to the speech engine in one go. Android limits the input length,
// so longer text is split. Kept well under the limit.
export const SPEECH_CHUNK_MAX_CHARS = 3000

// One thing read aloud on its own. statusLabel is what the player says while it reads it.
export type SpeechSegment = {
  text: string
  statusLabel: string
}

// One call to the speech engine. segmentIndex ties it back to what the user sees.
export type SpeechUtterance = {
  text: string
  segmentIndex: number
}

// A voice as expo-speech lists it. quality is "Default" or "Enhanced".
export type SpeechVoiceOption = {
  identifier: string
  language: string
  quality: string
}

// Turns "John 14:27" into "John 14, verse 27" and "1 Corinthians 13:4-7" into
// "1 Corinthians 13, verses 4 to 7", so the engine doesn't read the colon or dash aloud.
// Only for Bible text. A testimony's own times, like "3:15", must not go through this.
export function spokenReference(text: string): string {
  return text
    .replace(/(\d+):(\d+)\s*[-–]\s*(\d+)/g, '$1, verses $2 to $3')
    .replace(/(\d+):(\d+)/g, '$1, verse $2')
}

// Search answer: the commentary first, then each passage with its reference. The AI
// disclaimer and the API.Bible credit are not read. Empty commentary is skipped.
export function buildSearchSegments(result: SearchResult): SpeechSegment[] {
  const segments: SpeechSegment[] = []
  const commentary = result.commentary.trim()
  if (commentary) {
    segments.push({
      text: spokenReference(commentary),
      statusLabel: 'Reading commentary',
    })
  }
  const total = result.passages.length
  result.passages.forEach((passage, index) => {
    segments.push({
      text: `${spokenReference(passage.reference)}. ${passage.text.trim()}`,
      statusLabel: `Reading passage ${index + 1} of ${total}`,
    })
  })
  return segments
}

// Splits each segment into utterances no longer than maxChars, keeping segment order.
export function buildSpeechUtterances(
  segments: SpeechSegment[],
  maxChars = SPEECH_CHUNK_MAX_CHARS,
): SpeechUtterance[] {
  return segments.flatMap((segment, segmentIndex) =>
    splitForSpeech(segment.text, maxChars).map(text => ({
      text,
      segmentIndex,
    })),
  )
}

// Splits at sentence ends, packing sentences up to maxChars. A sentence longer than
// maxChars is split at spaces. Returns no pieces for blank text.
export function splitForSpeech(
  text: string,
  maxChars = SPEECH_CHUNK_MAX_CHARS,
): string[] {
  const sentences = text.match(/[^.!?]+(?:[.!?]+|$)\s*/g) ?? []
  const pieces: string[] = []
  let current = ''

  for (const raw of sentences) {
    const sentence = raw.trim()
    if (!sentence) {
      continue
    }
    if (sentence.length > maxChars) {
      if (current) {
        pieces.push(current)
        current = ''
      }
      pieces.push(...splitAtSpaces(sentence, maxChars))
      continue
    }
    const joined = current ? `${current} ${sentence}` : sentence
    if (joined.length > maxChars) {
      pieces.push(current)
      current = sentence
    } else {
      current = joined
    }
  }
  if (current) {
    pieces.push(current)
  }
  return pieces
}

// Cuts a long run of text at the last space before maxChars. Cuts mid-word only when there is no space.
function splitAtSpaces(text: string, maxChars: number): string[] {
  const pieces: string[] = []
  let rest = text.trim()
  while (rest.length > maxChars) {
    let cut = rest.lastIndexOf(' ', maxChars)
    if (cut <= 0) {
      cut = maxChars
    }
    pieces.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest) {
    pieces.push(rest)
  }
  return pieces
}

// An Enhanced US English voice: the only kind the app pins. Android can list the language as
// en_US, so the separator is normalized first.
function isEnhancedUsEnglish(voice: SpeechVoiceOption): boolean {
  return (
    voice.language.toLowerCase().replace('_', '-').startsWith('en-us') &&
    voice.quality === 'Enhanced'
  )
}

// Picks an Enhanced US English voice when the device has one. Returns undefined otherwise, so
// the app uses the system voice choice. A default voice is never pinned, because that would
// override what the user picked in system settings.
export function pickSpeechVoice(
  voices: SpeechVoiceOption[],
): string | undefined {
  return voices.find(isEnhancedUsEnglish)?.identifier
}

// True when the device has an Enhanced US English voice, the best voice the app reads with.
// False means the user could get a more natural voice by downloading one in system settings.
export function hasEnhancedUsEnglishVoice(
  voices: SpeechVoiceOption[],
): boolean {
  return voices.some(isEnhancedUsEnglish)
}
