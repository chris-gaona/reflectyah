// Shapes shared by the testimony store, repository, and validation.

// 'synced' is saved to the account. 'device_only' stays on this device and has no server copy.
export type TestimonyStorage = 'synced' | 'device_only'

export type TestimonyInput = {
  title: string | null
  body: string
  occurredYear: number | null
  occurredMonth: number | null
}

export type TestimonyPhoto = {
  id: string
  localUri: string
  storagePath: string | null
  width: number | null
  height: number | null
  // Shown while the image loads. Null when there is no hash.
  blurhash: string | null
}

// A problem sync couldn't fix on its own, shown on the testimony so the user can act on it.
// 'push_failed': saving the testimony or its photo to the account failed on several runs in a row.
export type TestimonySyncError =
  'photo_missing' | 'photo_download_failed' | 'push_failed'

export type Testimony = {
  id: string
  userId: string
  title: string | null
  body: string
  occurredYear: number | null
  occurredMonth: number | null
  storage: TestimonyStorage
  createdAt: string
  updatedAt: string
  deletedAt: string | null
  dirty: boolean
  syncError: TestimonySyncError | null
  // The first photo, or null. One photo per testimony for now.
  photo: TestimonyPhoto | null
}

// The subset of expo-sqlite's SQLiteDatabase that the repository uses.
// Tests pass a plain adapter, so the repository doesn't import expo-sqlite.
export type SqlParam = string | number | null

export interface TestimonyDb {
  execAsync(sql: string): Promise<void>
  // params is required, since expo-sqlite's runAsync requires it. Pass [] when there are none.
  runAsync(sql: string, params: SqlParam[]): Promise<{ changes: number }>
  getAllAsync<T>(sql: string, params: SqlParam[]): Promise<T[]>
  getFirstAsync<T>(sql: string, params: SqlParam[]): Promise<T | null>
  // Matches expo-sqlite, which returns nothing from the task. Pass results out through a variable.
  withExclusiveTransactionAsync(
    task: (txn: TestimonyDb) => Promise<void>,
  ): Promise<void>
}
