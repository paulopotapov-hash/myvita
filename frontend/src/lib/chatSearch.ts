/** One character folded for search: lower case, without accents ("É" -> "e"). */
function fold(char: string): string {
  return char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/**
 * Where `query` occurs in `text`, ignoring case and accents ("medicacao" finds
 * "Medicação"), as [start, end) ranges of the original text.
 */
export function findMatches(text: string, query: string): Array<[number, number]> {
  const needle = Array.from(query.trim()).map(fold).join('')
  if (!needle) return []
  // The folded text, and for each of its positions the original index it came from.
  let folded = ''
  const origin: number[] = []
  let index = 0
  for (const char of text) {
    const piece = fold(char)
    for (let k = 0; k < piece.length; k += 1) origin.push(index)
    folded += piece
    index += char.length
  }
  origin.push(index)
  const ranges: Array<[number, number]> = []
  let from = folded.indexOf(needle)
  while (from !== -1) {
    const end = from + needle.length
    // Ends after the last original character that produced the match.
    ranges.push([origin[from], end < origin.length - 1 ? origin[end] : index])
    from = folded.indexOf(needle, end)
  }
  return ranges
}
