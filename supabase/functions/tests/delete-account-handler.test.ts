import {
  handleDeleteAccount,
  type DeleteAccountDeps,
} from '../delete-account/handler'

function fakeDeps(overrides: Partial<DeleteAccountDeps> = {}) {
  const deps: DeleteAccountDeps = {
    userIdForToken: jest.fn(async () => 'user-1'),
    removeAvatar: jest.fn(async () => undefined),
    removeTestimonyMedia: jest.fn(async () => undefined),
    purgeTestimonyData: jest.fn(async () => undefined),
    deleteUser: jest.fn(async () => undefined),
    ...overrides,
  }
  return deps
}

const VALID = { method: 'POST', authHeader: 'Bearer good-token' }

describe('handleDeleteAccount', () => {
  it('rejects methods other than POST', async () => {
    const deps = fakeDeps()

    const result = await handleDeleteAccount(
      { method: 'GET', authHeader: 'Bearer good-token' },
      deps,
    )

    expect(result).toEqual({
      status: 405,
      body: { error: 'method_not_allowed' },
    })
    expect(deps.deleteUser).not.toHaveBeenCalled()
  })

  it('rejects a request with no Authorization header', async () => {
    const deps = fakeDeps()

    const result = await handleDeleteAccount(
      { method: 'POST', authHeader: null },
      deps,
    )

    expect(result).toEqual({ status: 401, body: { error: 'unauthorized' } })
    expect(deps.userIdForToken).not.toHaveBeenCalled()
    expect(deps.deleteUser).not.toHaveBeenCalled()
  })

  it('rejects a token that does not belong to a valid session', async () => {
    const deps = fakeDeps({ userIdForToken: jest.fn(async () => null) })

    const result = await handleDeleteAccount(VALID, deps)

    expect(result).toEqual({ status: 401, body: { error: 'unauthorized' } })
    expect(deps.deleteUser).not.toHaveBeenCalled()
  })

  it('deletes only the user the token belongs to', async () => {
    const deps = fakeDeps({
      userIdForToken: jest.fn(async () => 'caller-42'),
    })

    const result = await handleDeleteAccount(VALID, deps)

    expect(result).toEqual({ status: 200, body: { deleted: true } })
    expect(deps.userIdForToken).toHaveBeenCalledWith('good-token')
    expect(deps.deleteUser).toHaveBeenCalledTimes(1)
    expect(deps.deleteUser).toHaveBeenCalledWith('caller-42')
  })

  it('removes photos and testimony data before deleting the user', async () => {
    const order: string[] = []
    const deps = fakeDeps({
      userIdForToken: jest.fn(async () => 'caller-42'),
      removeAvatar: jest.fn(async () => {
        order.push('removeAvatar')
      }),
      removeTestimonyMedia: jest.fn(async () => {
        order.push('removeTestimonyMedia')
      }),
      purgeTestimonyData: jest.fn(async () => {
        order.push('purgeTestimonyData')
      }),
      deleteUser: jest.fn(async () => {
        order.push('deleteUser')
      }),
    })

    await handleDeleteAccount(VALID, deps)

    expect(deps.removeAvatar).toHaveBeenCalledWith('caller-42')
    expect(deps.removeTestimonyMedia).toHaveBeenCalledWith('caller-42')
    expect(deps.purgeTestimonyData).toHaveBeenCalledWith('caller-42')
    expect(order).toEqual([
      'removeAvatar',
      'removeTestimonyMedia',
      'purgeTestimonyData',
      'deleteUser',
    ])
  })

  it('keeps the account when testimony photos cannot be removed', async () => {
    const deps = fakeDeps({
      removeTestimonyMedia: jest.fn(async () => {
        throw new Error('testimony media removal failed: storage unavailable')
      }),
    })

    await expect(handleDeleteAccount(VALID, deps)).rejects.toThrow(
      'testimony media removal failed',
    )
    expect(deps.purgeTestimonyData).not.toHaveBeenCalled()
    expect(deps.deleteUser).not.toHaveBeenCalled()
  })

  it('keeps the account when the avatar cannot be removed', async () => {
    const deps = fakeDeps({
      removeAvatar: jest.fn(async () => {
        throw new Error('avatar removal failed: storage unavailable')
      }),
    })

    await expect(handleDeleteAccount(VALID, deps)).rejects.toThrow(
      'avatar removal failed',
    )
    expect(deps.deleteUser).not.toHaveBeenCalled()
  })

  it('passes a deletion failure up so the entry point returns a 500', async () => {
    const deps = fakeDeps({
      deleteUser: jest.fn(async () => {
        throw new Error('delete failed: database unavailable')
      }),
    })

    await expect(handleDeleteAccount(VALID, deps)).rejects.toThrow(
      'delete failed',
    )
  })
})
