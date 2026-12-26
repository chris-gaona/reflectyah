import { DatabaseSync } from 'node:sqlite'

import type { SqlParam, TestimonyDb } from '../lib/testimony-types'

// Runs the real SQL against an in-memory SQLite (Node's built-in driver), wrapped in the async
// interface the app uses. Transactions use BEGIN/COMMIT, like expo-sqlite's exclusive transactions.
export function createTestDb(): { db: TestimonyDb; raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:')

  const db: TestimonyDb = {
    async execAsync(sql) {
      raw.exec(sql)
    },
    async runAsync(sql, params: SqlParam[] = []) {
      const result = raw.prepare(sql).run(...params)
      return { changes: Number(result.changes) }
    },
    async getAllAsync<T>(sql: string, params: SqlParam[] = []) {
      return raw.prepare(sql).all(...params) as T[]
    },
    async getFirstAsync<T>(sql: string, params: SqlParam[] = []) {
      const row = raw.prepare(sql).get(...params)
      return (row ?? null) as T | null
    },
    async withExclusiveTransactionAsync(
      task: (txn: TestimonyDb) => Promise<void>,
    ) {
      raw.exec('BEGIN')

      try {
        await task(db)
        raw.exec('COMMIT')
      } catch (error) {
        raw.exec('ROLLBACK')
        throw error
      }
    },
  }

  return { db, raw }
}
