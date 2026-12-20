// Tunable settings for the bible-search function. Keep product numbers here,
// not in the handler logic.

// Claude model that turns a question into structured passage references.
// Changing it only affects which model answers; the validator still checks the output.
export const SEARCH_MODEL = 'claude-haiku-5-5'
// Anthropic's Messages API endpoint.
export const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages'
// Required header that pins the request format to a known API version.
export const ANTHROPIC_VERSION = '2023-06-01'
// Upper bound on the model's reply. Commentary plus a passage list needs more room than a list alone, so it caps cost.
export const CLAUDE_MAX_TOKENS = 700

// API.Bible REST base. Passage requests are built from this plus the Bible ID and passage ID.
export const API_BIBLE_BASE_URL = 'https://rest.api.bible/v1'

// Searches per user per day, checked by consume_search_quota in Postgres.
// Anonymous users (the only sign-in so far) get the smaller limit.
// Signed-in users get the larger one. Paid tiers are not built yet; see docs/bible-search-plan.md.
export const ANONYMOUS_DAILY_SEARCH_LIMIT = 5
export const SIGNED_IN_DAILY_SEARCH_LIMIT = 20
// Longest question accepted, in characters, after trimming. Longer input gets a 400.
export const MAX_QUESTION_LENGTH = 300
// Longest commentary returned, in characters. Longer text is cut to this length.
export const MAX_COMMENTARY_LENGTH = 800
// Most passages returned per search. Also caps the API.Bible calls per search.
export const MAX_PASSAGES = 5

// Upstream calls fail fast so a slow provider can't hold the function open.
// Edge Functions allow 150 seconds of idle time per request, so 15 seconds per call leaves room.
export const UPSTREAM_TIMEOUT_MS = 15_000
