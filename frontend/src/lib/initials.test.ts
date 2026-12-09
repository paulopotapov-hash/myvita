import { describe, expect, it } from 'vitest'
import { firstNameOf, greetingNameOf, initialsOf } from './initials'

describe('names', () => {
  it('greets with the first name and keeps a professional title', () => {
    expect(greetingNameOf('Dr. Miguel Santos')).toBe('Dr. Miguel')
    expect(greetingNameOf('Dra. Joana Ribeiro')).toBe('Dra. Joana')
    expect(greetingNameOf('Sofia Costa')).toBe('Sofia')
    expect(greetingNameOf('Dr.')).toBe('Dr.')
    expect(greetingNameOf('  ')).toBe('')
    expect(firstNameOf('Ana Ferreira')).toBe('Ana')
    expect(initialsOf('Ana Maria Silva')).toBe('AS')
  })
})
