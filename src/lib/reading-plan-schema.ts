import type { TestimonyDb } from './testimony-types'

// The reading plan has its own database file and its own user_version track, so its migrations
// never touch the testimonies database. The wrapper shape matches the testimony one, so the same
// expo-sqlite handle and the in-memory test helper both work.
export type ReadingPlanDb = TestimonyDb

// Migrations are only ever added, never edited.
const MIGRATIONS: { version: number; sql: string }[] = [
  {
    version: 1,
    sql: `
      -- One row per user and plan. Only one plan per user is active at a time.
      CREATE TABLE reading_plan (
        user_id TEXT NOT NULL,
        plan_id TEXT NOT NULL,
        start_date TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),
        PRIMARY KEY (user_id, plan_id)
      );

      CREATE UNIQUE INDEX reading_plan_one_active
        ON reading_plan (user_id)
        WHERE is_active = 1;

      -- A row exists only once a day has been checked off or has a resume point.
      -- A day with no row is unchecked.
      CREATE TABLE reading_progress (
        user_id TEXT NOT NULL,
        plan_id TEXT NOT NULL,
        day INTEGER NOT NULL CHECK (day >= 1),
        completed_at TEXT NULL,
        resume_chapter INTEGER NULL,
        resume_verse INTEGER NULL,
        dirty INTEGER NOT NULL DEFAULT 1 CHECK (dirty IN (0, 1)),
        server_updated_at TEXT NULL,
        PRIMARY KEY (user_id, plan_id, day)
      );

      -- Saved passage text for offline reading. Each row expires 14 days after saved_at.
      -- The device holds at most 14 rows in total, across all users and plans.
      CREATE TABLE reading_saved_day (
        user_id TEXT NOT NULL,
        plan_id TEXT NOT NULL,
        day INTEGER NOT NULL CHECK (day >= 1),
        passage_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        saved_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        source TEXT NOT NULL CHECK (source IN ('opened', 'chosen')),
        PRIMARY KEY (user_id, plan_id, day)
      );

      CREATE INDEX reading_saved_day_expires_idx
        ON reading_saved_day (expires_at);

      CREATE INDEX reading_saved_day_source_saved_idx
        ON reading_saved_day (source, saved_at);
    `,
  },
  {
    version: 2,
    sql: `
      -- Sync bookkeeping per user: the choice dirty flag, the choice cursor, and the progress cursor.
      CREATE TABLE reading_sync_state (
        user_id TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        PRIMARY KEY (user_id, key)
      );
    `,
  },
  {
    version: 3,
    sql: `
      -- When the reader last checked or unchecked this day. The card shows the day with the latest value,
      -- so the card's day survives a reload and matches on other devices. NULL means never touched.
      ALTER TABLE reading_progress ADD COLUMN current_at TEXT NULL;
    `,
  },
]

export const READING_PLAN_SCHEMA_VERSION =
  MIGRATIONS[MIGRATIONS.length - 1].version

// Runs every migration newer than the database's user_version, in order.
// `upTo` stops early. Tests use it to build an older database and check upgrades.
export async function migrateReadingPlanDatabase(
  db: ReadingPlanDb,
  { upTo = READING_PLAN_SCHEMA_VERSION }: { upTo?: number } = {},
): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>(
    'PRAGMA user_version',
    [],
  )
  const current = row?.user_version ?? 0

  for (const migration of MIGRATIONS) {
    if (migration.version <= current || migration.version > upTo) {
      continue
    }

    await db.withExclusiveTransactionAsync(async txn => {
      await txn.execAsync(migration.sql)
      // PRAGMA can't take bound parameters, but the version is a constant from this file.
      await txn.execAsync(`PRAGMA user_version = ${migration.version}`)
    })
  }
}
