// Runs one async task at a time. While one is running, only the newest request is kept, and it runs next.
// For work that can't be cancelled, so an older run can't finish after a newer one.
export function createLatestOnly(): (task: () => Promise<unknown>) => void {
  let running = false
  let next: (() => Promise<unknown>) | null = null

  async function run(task: () => Promise<unknown>) {
    running = true

    try {
      await task()
    } finally {
      running = false
      const queued = next
      next = null

      if (queued !== null) {
        void run(queued)
      }
    }
  }

  return task => {
    if (running) {
      next = task
    } else {
      void run(task)
    }
  }
}
