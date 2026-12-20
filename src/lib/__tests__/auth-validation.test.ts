import {
  PASSWORD_MIN_LENGTH,
  isValidCode,
  isValidEmail,
  isValidPassword,
  normalizeEmail,
} from '../auth-validation'

describe('auth validation', () => {
  describe('normalizeEmail', () => {
    it('trims and lowercases', () => {
      expect(normalizeEmail('  Sam@Example.COM ')).toBe('sam@example.com')
    })
  })

  describe('isValidEmail', () => {
    it('accepts a normal address', () => {
      expect(isValidEmail('sam@example.com')).toBe(true)
    })

    it('rejects addresses without a domain part', () => {
      expect(isValidEmail('sam@example')).toBe(false)
      expect(isValidEmail('samexample.com')).toBe(false)
      expect(isValidEmail('')).toBe(false)
    })

    it('rejects addresses with spaces inside', () => {
      expect(isValidEmail('sam @example.com')).toBe(false)
    })
  })

  describe('isValidPassword', () => {
    it('requires the minimum length', () => {
      expect(PASSWORD_MIN_LENGTH).toBe(8)
      expect(isValidPassword('1234567')).toBe(false)
      expect(isValidPassword('12345678')).toBe(true)
    })
  })

  describe('isValidCode', () => {
    it('accepts exactly six digits', () => {
      expect(isValidCode('123456')).toBe(true)
      expect(isValidCode(' 123456 ')).toBe(true)
    })

    it('rejects other lengths and non-digits', () => {
      expect(isValidCode('12345')).toBe(false)
      expect(isValidCode('1234567')).toBe(false)
      expect(isValidCode('12a456')).toBe(false)
    })
  })
})
