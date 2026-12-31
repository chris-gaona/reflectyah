import { supabase } from './supabase'
import {
  NotSignedInError,
  type ProgressWrite,
  type ReadingPlanRemote,
  type RemoteChoice,
  type RemoteProgress,
} from './reading-plan-sync'

const CHOICE_TABLE = 'reading_plan_choice'
const PROGRESS_TABLE = 'reading_progress'

// PostgREST returns at most 1000 rows per request by default.
const PAGE_SIZE = 1000
// Keeps each upsert request small. A day is at most 105 verses, so one day is one row.
const WRITE_CHUNK = 200

// Postgres timestamps can carry microseconds. The device stores milliseconds, so truncate.
function toMillis(value: string): string {
  return new Date(value).toISOString()
}

type ChoiceDbRow = {
  plan_id: string | null
  start_date: string | null
  updated_at: string
}

type ProgressDbRow = {
  plan_id: string
  day: number
  completed_at: string | null
  resume_chapter: number | null
  resume_verse: number | null
  current_at: string | null
  updated_at: string
}

function toProgress(row: ProgressDbRow): RemoteProgress {
  return {
    planId: row.plan_id,
    day: row.day,
    completedAt: row.completed_at ? toMillis(row.completed_at) : null,
    resumeChapter: row.resume_chapter,
    resumeVerse: row.resume_verse,
    currentAt: row.current_at ? toMillis(row.current_at) : null,
    updatedAt: toMillis(row.updated_at),
  }
}

function requireUser(userId: string | null): string {
  if (!userId) throw new NotSignedInError()
  return userId
}

export function createSupabaseReadingPlanRemote(): ReadingPlanRemote {
  return {
    async fetchChoice(userId: string): Promise<RemoteChoice | null> {
      const { data, error } = await supabase
        .from(CHOICE_TABLE)
        .select('plan_id, start_date, updated_at')
        .eq('user_id', requireUser(userId))
        .maybeSingle<ChoiceDbRow>()
      if (error) throw error
      if (!data) return null
      return {
        planId: data.plan_id,
        startDate: data.start_date,
        updatedAt: toMillis(data.updated_at),
      }
    },

    async writeChoice(userId, choice) {
      const { data, error } = await supabase
        .from(CHOICE_TABLE)
        .upsert(
          {
            user_id: requireUser(userId),
            plan_id: choice?.planId ?? null,
            start_date: choice?.startDate ?? null,
          },
          { onConflict: 'user_id' },
        )
        .select('updated_at')
        .single<{ updated_at: string }>()
      if (error) throw error
      return { updatedAt: toMillis(data.updated_at) }
    },

    async writeProgress(userId, rows: ProgressWrite[]) {
      const owner = requireUser(userId)
      const acks: { planId: string; day: number; updatedAt: string }[] = []
      for (let start = 0; start < rows.length; start += WRITE_CHUNK) {
        const chunk = rows.slice(start, start + WRITE_CHUNK)
        const { data, error } = await supabase
          .from(PROGRESS_TABLE)
          .upsert(
            chunk.map(row => ({
              user_id: owner,
              plan_id: row.planId,
              day: row.day,
              completed_at: row.completedAt,
              resume_chapter: row.resumeChapter,
              resume_verse: row.resumeVerse,
              current_at: row.currentAt,
            })),
            { onConflict: 'user_id,plan_id,day' },
          )
          .select('plan_id, day, updated_at')
        if (error) throw error
        for (const row of (data ?? []) as Pick<
          ProgressDbRow,
          'plan_id' | 'day' | 'updated_at'
        >[]) {
          acks.push({
            planId: row.plan_id,
            day: row.day,
            updatedAt: toMillis(row.updated_at),
          })
        }
      }
      return acks
    },

    async fetchProgressSince(userId, since) {
      const owner = requireUser(userId)
      const out: RemoteProgress[] = []
      // Stable order so paging never skips or repeats a row.
      for (let from = 0; ; from += PAGE_SIZE) {
        let query = supabase
          .from(PROGRESS_TABLE)
          .select(
            'plan_id, day, completed_at, resume_chapter, resume_verse, current_at, updated_at',
          )
          .eq('user_id', owner)
        // `>=` rather than `>`. Postgres now() is the start time of the writing transaction, so a
        // slow write can commit with an older timestamp than a row already read. Re-reading the
        // boundary row is harmless: applying a row twice gives the same result.
        if (since) query = query.gte('updated_at', since)
        const { data, error } = await query
          .order('updated_at', { ascending: true })
          .order('plan_id', { ascending: true })
          .order('day', { ascending: true })
          .range(from, from + PAGE_SIZE - 1)
        if (error) throw error
        const page = (data ?? []) as ProgressDbRow[]
        out.push(...page.map(toProgress))
        if (page.length < PAGE_SIZE) break
      }
      return out
    },
  }
}
