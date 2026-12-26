import { createLatestOnly } from '../latest-only'

function deferred() {
  let resolve: () => void = () => {}
  const promise = new Promise<void>(done => {
    resolve = done
  })

  return { promise, resolve }
}

const flush = () => new Promise(done => setTimeout(done, 0))

describe('createLatestOnly', () => {
  it('waits for the running task, then runs only the newest request', async () => {
    const schedule = createLatestOnly()
    const first = deferred()
    const started: string[] = []

    schedule(() => {
      started.push('first')
      return first.promise
    })
    schedule(async () => {
      started.push('second')
    })
    schedule(async () => {
      started.push('third')
    })

    expect(started).toEqual(['first'])

    first.resolve()
    await flush()

    expect(started).toEqual(['first', 'third'])
  })

  it('runs a new task straight away once idle', async () => {
    const schedule = createLatestOnly()
    const started: number[] = []

    schedule(async () => {
      started.push(1)
    })
    await flush()
    schedule(async () => {
      started.push(2)
    })

    expect(started).toEqual([1, 2])
  })
})
