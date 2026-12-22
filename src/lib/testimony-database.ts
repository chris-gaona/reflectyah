import * as SQLite from 'expo-sqlite'

import { migrateTestimonyDatabase } from './testimony-schema'
import type { TestimonyDb } from './testimony-types'

const DATABASE_NAME = 'testimonies.db'

// Opens the on-device testimonies database and applies any pending migrations.
// Call once and reuse the handle. Native only: web doesn't keep a local copy in phase 1.
export async function openTestimonyDatabase(): Promise<TestimonyDb> {
  const db = await SQLite.openDatabaseAsync(DATABASE_NAME)
  await migrateTestimonyDatabase(db)

  return db
}
