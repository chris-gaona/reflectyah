import * as SQLite from 'expo-sqlite'

import {
  migrateReadingPlanDatabase,
  type ReadingPlanDb,
} from './reading-plan-schema'

const DATABASE_NAME = 'reading-plan.db'

// Opens the on-device reading-plan database and applies pending migrations.
// Call once and reuse the handle. Native only, like the testimonies database.
export async function openReadingPlanDatabase(): Promise<ReadingPlanDb> {
  const db = await SQLite.openDatabaseAsync(DATABASE_NAME)
  // WAL lets a read run while a write commits. The sync's exclusive transaction runs on its own connection,
  // so with the default journal a read on the shared connection could block its commit. The mode is stored
  // in the file, so after the first open this does nothing.
  await db.execAsync('PRAGMA journal_mode = WAL')
  await migrateReadingPlanDatabase(db)

  return db
}
