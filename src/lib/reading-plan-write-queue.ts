// Runs each write to the reading-plan database after the one before it has finished.
//
// Exclusive transactions run on their own connection, and SQLite reports "database is locked" when one
// write meets another. The sync and the screens both write, so they can meet. Queuing the writes keeps
// them from overlapping, so no write needs a retry.
//
// Only leaf writes go through the queue. A queued task must not call another queued write, or it would
// wait on itself. Composite functions call their leaf writes one after another instead.

let tail: Promise<void> = Promise.resolve()

export function queueReadingPlanWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(task)
  // The queue keeps going after a failed write. The caller still gets the error.
  tail = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}
