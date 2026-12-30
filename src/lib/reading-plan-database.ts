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
  await migrateReadingPlanDatabase(db)

  return db
}
