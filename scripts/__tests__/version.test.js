const { bumpVersion } = require('../version')

describe('bumpVersion', () => {
  it('bumps the patch number and keeps the rest', () => {
    expect(bumpVersion('1.2.3', 'patch')).toBe('1.2.4')
  })

  it('bumps the minor number and resets patch', () => {
    expect(bumpVersion('1.2.3', 'minor')).toBe('1.3.0')
  })

  it('bumps the major number and resets minor and patch', () => {
    expect(bumpVersion('1.2.3', 'major')).toBe('2.0.0')
  })

  it('rejects an unknown bump level', () => {
    expect(() => bumpVersion('1.0.0', 'huge')).toThrow(
      'Unknown bump level "huge"',
    )
  })
})
