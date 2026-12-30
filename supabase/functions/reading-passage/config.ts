// Settings for the reading-passage function. Keep product numbers here, not in the handler.

// API.Bible REST base. The passage request is built from this plus the Bible ID and passage ID.
export const API_BIBLE_BASE_URL = 'https://rest.api.bible/v1'

// Passage requests per signed-in user per day, checked by consume_passage_quota in Postgres.
// A full day of reading is one request, so this leaves room for saves and re-reads.
export const PASSAGE_DAILY_LIMIT = 60

// Upstream calls fail fast so a slow provider can't hold the function open.
export const UPSTREAM_TIMEOUT_MS = 15_000

// Options sent to API.Bible. Verse numbers and section titles are on, because the day screen shows both.
// The exact content-type is provisional until the developer's structured-content check (step 0.2)
// confirms how verse numbers come back in each format.
export const PASSAGE_CONTENT_TYPE = 'text'
export const PASSAGE_INCLUDE_VERSE_NUMBERS = 'true'
export const PASSAGE_INCLUDE_TITLES = 'true'
