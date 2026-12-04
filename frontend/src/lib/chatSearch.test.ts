import { describe, expect, it } from 'vitest'
import { findMatches } from './chatSearch'

describe('findMatches', () => {
  it('ignores case and accents and returns ranges of the original text', () => {
    const text = 'A medicação: MEDICACAO e Medicação.'
    const ranges = findMatches(text, 'medicacao')
    expect(ranges.map(([start, end]) => text.slice(start, end))).toEqual(['medicação', 'MEDICACAO', 'Medicação'])
  })

  it('finds accented queries in plain text and handles emoji around matches', () => {
    const text = '👍 análise feita'
    expect(findMatches(text, 'ANÁLISE').map(([start, end]) => text.slice(start, end))).toEqual(['análise'])
  })

  it('returns nothing for an empty query or no match', () => {
    expect(findMatches('Olá', '  ')).toEqual([])
    expect(findMatches('Olá', 'adeus')).toEqual([])
  })
})
