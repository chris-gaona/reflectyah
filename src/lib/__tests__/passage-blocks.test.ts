import {
  anchorOf,
  isTitleLine,
  parsePassageBlocks,
  startChapterOf,
  type PassageBlock,
} from '../passage-blocks'

// Excerpts from the reading-passage response, in the same layout API.Bible returns.
const GENESIS_START = `The Account of Creation
 [1] In the beginning God created the heavens and the earth. [2] The earth was formless and empty, and darkness covered the deep waters.

 [3] Then God said, “Let there be light,” and there was light. [4] And God saw that the light was good.
 [5] God called the light “day” and the darkness “night.”
 And evening passed and morning came, marking the first day.
 [31] Then God looked over all he had made, and he saw that it was very good!
 And evening passed and morning came, marking the sixth day.
 [1] So the creation of the heavens and the earth and everything in them was completed.

 [4] This is the account of the creation of the heavens and the earth.
The Man and Woman in Eden
When the LORD God made the earth and the heavens, [5] neither wild plants nor grains were growing on the earth.
 [25] Now the man and his wife were both naked, but they felt no shame.
The Man and Woman Sin
 [1] The serpent was the shrewdest of all the wild animals the LORD God had made.
“Because you have done this, you are cursed
 more than all animals, domestic and wild.
 [23] “At last!” the man exclaimed.
“This one is bone from my bone,
 and flesh from my flesh!`

const MATTHEW_START = `The Ancestors of Jesus the Messiah
 [1] This is a record of the ancestors of Jesus the Messiah, a descendant of David and of Abraham:

 [2] Abraham was the father of Isaac.
Isaac was the father of Jacob.
 [17] All those listed above include fourteen generations from Abraham to David.
The Birth of Jesus the Messiah
 [18] This is how Jesus the Messiah was born.`

function allTextOf(blocks: PassageBlock[]): string {
  return blocks
    .flatMap(block => (block.kind === 'line' ? block.parts : []))
    .map(part => (part.kind === 'text' ? part.text : String(part.verse)))
    .join(' ')
}

describe('startChapterOf', () => {
  it('reads the chapter from a passage ID', () => {
    expect(startChapterOf('GEN.1.1-GEN.3.24')).toBe(1)
    expect(startChapterOf('PSA.119.1-PSA.119.88')).toBe(119)
    expect(startChapterOf('1CH.2.1-1CH.2.55')).toBe(2)
  })

  it('falls back to chapter 1 for an unrecognised ID', () => {
    expect(startChapterOf('nonsense')).toBe(1)
  })
})

describe('isTitleLine', () => {
  it('treats a short capitalised line with no ending punctuation as a title', () => {
    expect(isTitleLine('The Man and Woman in Eden')).toBe(true)
    expect(isTitleLine('Paradise Lost: God’s Judgment')).toBe(true)
  })

  it('does not treat verse lines, quotes, or punctuated lines as titles', () => {
    expect(isTitleLine('[1] In the beginning')).toBe(false)
    expect(isTitleLine('“Because you have done this, you are cursed')).toBe(
      false,
    )
    expect(isTitleLine('Then he said to the woman,')).toBe(false)
    expect(
      isTitleLine(
        'And evening passed and morning came, marking the first day.',
      ),
    ).toBe(false)
    expect(isTitleLine('male and female he created them.')).toBe(false)
  })
})

describe('parsePassageBlocks', () => {
  it('removes the brackets from verse numbers', () => {
    const blocks = parsePassageBlocks(GENESIS_START, 'GEN.1.1-GEN.3.24')
    const text = allTextOf(blocks)
    expect(text).not.toMatch(/\[\d+\]/)
    expect(text).toContain('1 In the beginning')
  })

  it('emits section titles as title blocks', () => {
    const blocks = parsePassageBlocks(GENESIS_START, 'GEN.1.1-GEN.3.24')
    const titles = blocks.flatMap(block =>
      block.kind === 'title' ? [block.text] : [],
    )
    expect(titles).toEqual([
      'The Account of Creation',
      'The Man and Woman in Eden',
      'The Man and Woman Sin',
    ])
  })

  it('starts a new chapter where verse 1 follows a higher verse, numbered from the passage ID', () => {
    const blocks = parsePassageBlocks(GENESIS_START, 'GEN.1.1-GEN.3.24')
    const chapters = blocks.flatMap(block =>
      block.kind === 'chapter' ? [block.chapter] : [],
    )
    expect(chapters).toEqual([1, 2, 3])
  })

  it('shows the starting chapter before the first verse of a run', () => {
    const blocks = parsePassageBlocks(MATTHEW_START, 'MAT.1.1-MAT.1.25')
    const chapterIndex = blocks.findIndex(block => block.kind === 'chapter')
    const firstVerseIndex = blocks.findIndex(
      block => block.kind === 'line' && anchorOf(block) !== null,
    )
    expect(blocks[chapterIndex]).toEqual({
      kind: 'chapter',
      chapter: 1,
      bookStart: false,
    })
    expect(chapterIndex).toBeLessThan(firstVerseIndex)
    expect(blocks.filter(block => block.kind === 'chapter')).toHaveLength(1)
  })

  it('shows the starting chapter for a run that begins mid-chapter', () => {
    const blocks = parsePassageBlocks(
      ' [5] Then the LORD spoke.\n [6] And he answered.',
      'EXO.3.5-EXO.3.6',
    )
    expect(blocks[0]).toEqual({ kind: 'chapter', chapter: 3, bookStart: false })
  })

  it('puts the chapter number above a section title that comes directly before it', () => {
    const blocks = parsePassageBlocks(GENESIS_START, 'GEN.1.1-GEN.3.24')
    const titleIndex = blocks.findIndex(
      block => block.kind === 'title' && block.text === 'The Man and Woman Sin',
    )
    expect(blocks[titleIndex - 1]).toEqual({
      kind: 'chapter',
      chapter: 3,
      bookStart: false,
    })
    expect(blocks[titleIndex].kind).toBe('title')
  })

  it('keeps verse order when it swaps a chapter and a title', () => {
    const blocks = parsePassageBlocks(GENESIS_START, 'GEN.1.1-GEN.3.24')
    const verses = blocks.flatMap(block => {
      const anchor = anchorOf(block)
      return anchor === null ? [] : [`${anchor.chapter}:${anchor.verse}`]
    })
    const chapter3 = verses.indexOf('3:1')
    expect(chapter3).toBeGreaterThan(verses.indexOf('2:25'))
    expect(verses.slice(chapter3, chapter3 + 2)).toEqual(['3:1', '3:23'])
  })

  it('places the chapter block before the verse that starts the chapter', () => {
    const blocks = parsePassageBlocks(GENESIS_START, 'GEN.1.1-GEN.3.24')
    const index = blocks.findIndex(
      block => block.kind === 'chapter' && block.chapter === 2,
    )
    const next = blocks[index + 1]
    expect(next.kind).toBe('line')
    if (next.kind === 'line') {
      expect(anchorOf(next)).toEqual({ chapter: 2, verse: 1 })
    }
  })

  it('gives each verse line its chapter, so resume points can use it', () => {
    const blocks = parsePassageBlocks(GENESIS_START, 'GEN.1.1-GEN.3.24')
    const anchors = blocks.flatMap(block => {
      const anchor = anchorOf(block)
      return anchor === null ? [] : [anchor]
    })
    expect(anchors).toContainEqual({ chapter: 1, verse: 1 })
    expect(anchors).toContainEqual({ chapter: 2, verse: 4 })
    expect(anchors).toContainEqual({ chapter: 3, verse: 23 })
  })

  it('marks lines after a blank line with breakBefore', () => {
    const blocks = parsePassageBlocks(MATTHEW_START, 'MAT.1.1-MAT.1.25')
    const lines = blocks.flatMap(block =>
      block.kind === 'line' ? [block] : [],
    )
    const afterBlank = lines.find(line => anchorOf(line)?.verse === 2)
    expect(afterBlank?.breakBefore).toBe(true)
    const sameParagraph = lines.find(line => anchorOf(line)?.verse === 17)
    expect(sameParagraph?.breakBefore).toBe(false)
  })

  it('keeps text-only lines and gives them no anchor', () => {
    const blocks = parsePassageBlocks(GENESIS_START, 'GEN.1.1-GEN.3.24')
    const eveningLine = blocks.find(
      block =>
        block.kind === 'line' &&
        block.parts.some(
          part =>
            part.kind === 'text' && part.text.startsWith('And evening passed'),
        ),
    )
    expect(eveningLine).toBeDefined()
    expect(anchorOf(eveningLine as PassageBlock)).toBeNull()
  })

  it('returns no blocks for empty text', () => {
    expect(parsePassageBlocks('  \n \n', 'GEN.1.1-GEN.1.2')).toEqual([])
  })
})
