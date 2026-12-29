import type { SearchResult } from './bible-search'

// Longest piece sent to the speech engine in one go. Android limits the input length,
// so longer text is split. Kept well under the limit.
export const SPEECH_CHUNK_MAX_CHARS = 3000

// Matches the voice search language, so reading and voice search expect the same kind of speech.
// The better-voice prompt is remembered per language under this same code.
export const SPEECH_LANGUAGE = 'en-US'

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
  name?: string
}

const NUMBERED_BOOK_ORDINALS: Record<string, string> = {
  '1': 'First',
  '2': 'Second',
  '3': 'Third',
}

// Turns "John 14:27" into "John 14, verse 27" and "1 Corinthians 13:4-7" into
// "First Corinthians 13, verses 4 to 7", so the engine doesn't read the colon or dash aloud.
// Only for Bible text. A testimony's own times, like "3:15", must not go through this.
export function spokenReference(text: string): string {
  return text
    .replace(
      /\b([123]) (?=(?:Samuel|Kings|Chronicles|Corinthians|Thessalonians|Timothy|Peter|John)\b)/g,
      (_match, digit: string) => `${NUMBERED_BOOK_ORDINALS[digit]} `,
    )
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

// Straight and curly double quotation marks. The speech engine reads these aloud when they sit
// at the end of a sentence (for example after `."`), so they are removed before speaking.
const DOUBLE_QUOTE_MARKS = /["\u201C\u201D\u201E\u00AB\u00BB]/g

// Removes double quotation marks so the engine doesn't speak them. Single quotes and apostrophes
// stay, since they sit inside words ("don't") and the engine doesn't read those aloud.
export function removeDoubleQuoteMarks(text: string): string {
  return text.replace(DOUBLE_QUOTE_MARKS, '')
}

// Splits each segment into utterances no longer than maxChars, keeping segment order.
export function buildSpeechUtterances(
  segments: SpeechSegment[],
  maxChars = SPEECH_CHUNK_MAX_CHARS,
): SpeechUtterance[] {
  return segments.flatMap((segment, segmentIndex) =>
    splitForSpeech(removeDoubleQuoteMarks(segment.text), maxChars).map(
      text => ({
        text,
        segmentIndex,
      }),
    ),
  )
}

// Splits at sentence ends, packing sentences up to maxChars. A sentence longer than
// maxChars is split at spaces. Returns no pieces for blank text.
export function splitForSpeech(
  text: string,
  maxChars = SPEECH_CHUNK_MAX_CHARS,
): string[] {
  // A closing quote after the end mark stays with its sentence, so it isn't cut off as its own piece.
  const sentences = text.match(/[^.!?]+(?:[.!?]+['"\u2019\u201D]*|$)\s*/g) ?? []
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

// Android can list the language as en_US, so the separator is normalized first.
function isUsEnglish(voice: SpeechVoiceOption): boolean {
  return voice.language.toLowerCase().replace('_', '-').startsWith('en-us')
}

// How natural a US English voice is: 2 for Premium, 1 for Enhanced, 0 for anything else.
// expo-speech reports iOS Premium voices as "Default" quality, so they are recognized by their
// identifier.
function usEnglishVoiceRank(voice: SpeechVoiceOption): number {
  if (!isUsEnglish(voice)) {
    return 0
  }
  if (voice.identifier.includes('.premium.')) {
    return 2
  }
  return voice.quality === 'Enhanced' ? 1 : 0
}

// The most natural US English voice on the device, or undefined when there is only a basic one.
export function pickSpeechVoice(
  voices: SpeechVoiceOption[],
): string | undefined {
  const best = Math.max(0, ...voices.map(usEnglishVoiceRank))
  if (best === 0) {
    return undefined
  }
  return voices.find(voice => usEnglishVoiceRank(voice) === best)?.identifier
}

// True when the device has a Premium or Enhanced US English voice. False means the user could
// get a more natural voice by downloading one in system settings.
export function hasEnhancedUsEnglishVoice(
  voices: SpeechVoiceOption[],
): boolean {
  return voices.some(voice => usEnglishVoiceRank(voice) > 0)
}

// The voice to speak with. The user's pick is used while it is still installed. Otherwise iOS
// uses its best voice, and Android returns undefined so the system settings decide.
export function resolveSpeechVoice(
  voices: SpeechVoiceOption[],
  chosen: string | null,
  isIos: boolean,
): string | undefined {
  if (chosen !== null && voices.some(voice => voice.identifier === chosen)) {
    return chosen
  }
  return isIos ? pickSpeechVoice(voices) : undefined
}

// The quality label shown beside a voice in the picker.
export function voiceQualityLabel(voice: SpeechVoiceOption): string {
  const rank = usEnglishVoiceRank(voice)
  if (rank === 2) {
    return 'Premium'
  }
  return rank === 1 ? 'Enhanced' : 'Standard'
}

// Whether an Android voice needs the internet. Android names local voices with a "-local"
// suffix and network voices with "-network", but the rest of the name varies, so a voice
// without either suffix gets no label rather than a guess.
export function voiceAvailabilityLabel(
  voice: SpeechVoiceOption,
): string | null {
  const identifier = voice.identifier.toLowerCase()
  if (identifier.endsWith('-network')) {
    return 'Needs internet'
  }
  if (identifier.endsWith('-local')) {
    return 'Works offline'
  }
  return null
}

// The name a voice is known by. iOS names are human readable. Android reports the identifier.
export function voiceDisplayName(voice: SpeechVoiceOption): string {
  return voice.name || voice.identifier
}

// The name shown for the voice that will be used: the chosen voice, or the one the system
// speaks with. Matches the picker's names, so "Voice 2" means the same voice on both screens.
export function speechVoiceName(
  voices: SpeechVoiceOption[],
  chosen: string | null,
  isIos: boolean,
): string {
  const identifier = resolveSpeechVoice(voices, chosen, isIos)
  if (identifier === undefined) {
    return 'System default'
  }
  const usVoices = listUsEnglishVoices(voices)
  const index = usVoices.findIndex(voice => voice.identifier === identifier)
  if (index === -1) {
    return 'System default'
  }
  return isIos ? voiceDisplayName(usVoices[index]) : `Voice ${index + 1}`
}

// The US English voices for the picker: the most natural first, then by name, so the order
// stays the same between opens.
export function listUsEnglishVoices(
  voices: SpeechVoiceOption[],
): SpeechVoiceOption[] {
  return voices
    .filter(isUsEnglish)
    .sort(
      (a, b) =>
        usEnglishVoiceRank(b) - usEnglishVoiceRank(a) ||
        voiceDisplayName(a).localeCompare(voiceDisplayName(b)),
    )
}
