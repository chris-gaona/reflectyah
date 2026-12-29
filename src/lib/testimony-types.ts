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
  // Where the 16:9 list crop sits, from 0 to 1 on each axis. 0.5 is centered.
  focusX: number
  focusY: number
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
  // True when this device has unsaved edits for the testimony (a current draft).
  hasDraft: boolean
  syncError: TestimonySyncError | null
  // True when the account's copy was removed on another device, so this device kept it as device-only.
  // Cleared when the user keeps it or saves it to the account again.
  needsReview: boolean
  // The first photo, or null. One photo per testimony for now.
  photo: TestimonyPhoto | null
}

// The fields the anniversary matcher and reminders need. Reading only these keeps the foreground resync cheap.
export type AnniversaryRow = Pick<
  Testimony,
  'id' | 'occurredYear' | 'occurredMonth' | 'createdAt' | 'deletedAt'
>

// Unsaved form text, kept on the device until the testimony is saved or discarded. Photos are not kept in drafts.
export type TestimonyDraft = {
  title: string
  body: string
  occurredYear: number | null
  occurredMonth: number | null
  storage: TestimonyStorage
}

// Where the form keeps its draft. The route builds one for a user and a draft key.
export type TestimonyDraftStore = {
  save: (draft: TestimonyDraft) => Promise<void>
  clear: () => Promise<void>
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
