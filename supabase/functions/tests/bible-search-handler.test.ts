import {
  buildReferenceTool,
  buildSystemPrompt,
  handleSearch,
  readCommentary,
  readQuestion,
  type SearchConfig,
  type SearchDeps,
} from '../bible-search/handler'

const config: SearchConfig = {
  maxQuestionLength: 300,
  maxCommentaryLength: 800,
  maxPassages: 5,
  translation: 'Test Translation',
  credit: 'Test credit',
}

// Shape of the model's tool input: commentary plus references.
function modelReply(references: unknown, commentary = 'A short reply.') {
  return { commentary, references }
}

function makeDeps(overrides: Partial<SearchDeps> = {}): SearchDeps {
  return {
    // Returns searches left after this one (a user with 3 of 5 used has 2 left).
    consumeQuota: jest.fn().mockResolvedValue(2),
    askModel: jest
      .fn()
      .mockResolvedValue(
        modelReply([{ book: 'PSA', chapter: 23, start: 1, end: 4 }]),
      ),
    fetchPassage: jest.fn().mockResolvedValue({
      status: 'ok',
      reference: 'Psalm 23:1-4',
      text: 'The LORD is my shepherd.',
    }),
    ...overrides,
  }
}

const validBody = { question: '  How do I deal with worry?  ' }

describe('readQuestion', () => {
  it('returns the trimmed question', () => {
    expect(readQuestion(validBody, 300)).toBe('How do I deal with worry?')
  })

  it('rejects missing, non-string, empty, and too-long questions', () => {
    expect(readQuestion(undefined, 300)).toBeNull()
    expect(readQuestion({}, 300)).toBeNull()
    expect(readQuestion({ question: 42 }, 300)).toBeNull()
    expect(readQuestion({ question: '   ' }, 300)).toBeNull()
    expect(readQuestion({ question: 'x'.repeat(301) }, 300)).toBeNull()
  })
})

describe('readCommentary', () => {
  it('returns trimmed commentary', () => {
    expect(readCommentary(modelReply([], '  Be still.  '), 800)).toBe(
      'Be still.',
    )
  })

  it('cuts commentary to the maximum length', () => {
    expect(readCommentary(modelReply([], 'x'.repeat(50)), 10)).toBe(
      'x'.repeat(10),
    )
  })

  it('returns an empty string when commentary is missing or not text', () => {
    expect(readCommentary({ references: [] }, 800)).toBe('')
    expect(readCommentary({ commentary: 7, references: [] }, 800)).toBe('')
    expect(readCommentary(null, 800)).toBe('')
  })
})

describe('handleSearch', () => {
  it('returns 405 for non-POST requests without using quota or the model', async () => {
    const deps = makeDeps()

    const result = await handleSearch(
      { method: 'GET', body: validBody },
      deps,
      config,
    )

    expect(result).toEqual({
      status: 405,
      body: { error: 'method_not_allowed' },
    })
    expect(deps.consumeQuota).not.toHaveBeenCalled()
    expect(deps.askModel).not.toHaveBeenCalled()
  })

  it('returns 400 for an invalid question without using quota', async () => {
    const deps = makeDeps()

    const result = await handleSearch(
      { method: 'POST', body: { question: '' } },
      deps,
      config,
    )

    expect(result).toEqual({ status: 400, body: { error: 'invalid_question' } })
    expect(deps.consumeQuota).not.toHaveBeenCalled()
  })

  it('returns 429 without calling the model when the quota is used up', async () => {
    const deps = makeDeps({ consumeQuota: jest.fn().mockResolvedValue(null) })

    const result = await handleSearch(
      { method: 'POST', body: validBody },
      deps,
      config,
    )

    expect(result).toEqual({ status: 429, body: { error: 'quota_exceeded' } })
    expect(deps.askModel).not.toHaveBeenCalled()
  })

  it('returns 503 when the model call fails, and does not fetch passages', async () => {
    const deps = makeDeps({
      askModel: jest.fn().mockRejectedValue(new Error('timeout')),
    })

    const result = await handleSearch(
      { method: 'POST', body: validBody },
      deps,
      config,
    )

    expect(result).toEqual({
      status: 503,
      body: { error: 'model_unavailable' },
    })
    expect(deps.fetchPassage).not.toHaveBeenCalled()
  })

  it('sends the trimmed question to the model', async () => {
    const deps = makeDeps()

    await handleSearch({ method: 'POST', body: validBody }, deps, config)

    expect(deps.askModel).toHaveBeenCalledWith('How do I deal with worry?')
  })

  it('returns commentary, passages with translation and credit, and the validated passage IDs', async () => {
    const deps = makeDeps({
      askModel: jest
        .fn()
        .mockResolvedValue(
          modelReply(
            [{ book: 'PSA', chapter: 23, start: 1, end: 4 }],
            'Worry is common. Psalm 23 speaks of trust.',
          ),
        ),
    })

    const result = await handleSearch(
      { method: 'POST', body: validBody },
      deps,
      config,
    )

    expect(deps.fetchPassage).toHaveBeenCalledWith('PSA.23.1-PSA.23.4')
    expect(result).toEqual({
      status: 200,
      body: {
        commentary: 'Worry is common. Psalm 23 speaks of trust.',
        passages: [
          {
            reference: 'Psalm 23:1-4',
            text: 'The LORD is my shepherd.',
            translation: 'Test Translation',
            credit: 'Test credit',
          },
        ],
        dropped: 0,
        remaining: 2,
      },
    })
  })

  it('returns commentary even when no passages are found', async () => {
    const deps = makeDeps({
      askModel: jest
        .fn()
        .mockResolvedValue(
          modelReply([], 'Nothing here fits well. Try asking another way.'),
        ),
    })

    const result = await handleSearch(
      { method: 'POST', body: validBody },
      deps,
      config,
    )

    expect(result).toEqual({
      status: 200,
      body: {
        commentary: 'Nothing here fits well. Try asking another way.',
        passages: [],
        dropped: 0,
        remaining: 2,
      },
    })
    expect(deps.fetchPassage).not.toHaveBeenCalled()
  })

  it('caps commentary at the configured length', async () => {
    const deps = makeDeps({
      askModel: jest.fn().mockResolvedValue(modelReply([], 'y'.repeat(900))),
    })

    const result = await handleSearch(
      { method: 'POST', body: validBody },
      deps,
      config,
    )

    expect(result.status).toBe(200)
    if (result.status !== 200) return
    expect(result.body.commentary).toHaveLength(800)
  })

  it('returns empty commentary when the model omits it, and still returns passages', async () => {
    const deps = makeDeps({
      askModel: jest.fn().mockResolvedValue({
        references: [{ book: 'PSA', chapter: 23, start: 1, end: 4 }],
      }),
    })

    const result = await handleSearch(
      { method: 'POST', body: validBody },
      deps,
      config,
    )

    expect(result.status).toBe(200)
    if (result.status !== 200) return
    expect(result.body.commentary).toBe('')
    expect(result.body.passages).toHaveLength(1)
  })

  it('uses the copyright API.Bible sent for each passage', async () => {
    const deps = makeDeps({
      askModel: jest.fn().mockResolvedValue(
        modelReply([
          { book: 'PSA', chapter: 23, start: 1 },
          { book: 'JHN', chapter: 3, start: 16 },
        ]),
      ),
      fetchPassage: jest
        .fn()
        .mockResolvedValueOnce({
          status: 'ok',
          reference: 'Psalm 23:1',
          text: 'text one',
          copyright: 'Copyright A',
        })
        .mockResolvedValueOnce({
          status: 'ok',
          reference: 'John 3:16',
          text: 'text two',
          copyright: 'Copyright B',
        }),
    })

    const result = await handleSearch(
      { method: 'POST', body: validBody },
      deps,
      config,
    )

    expect(result.status).toBe(200)
    if (result.status !== 200) return
    expect(result.body.passages.map(p => p.credit)).toEqual([
      'Copyright A',
      'Copyright B',
    ])
  })

  it('falls back to the configured credit when API.Bible sends no copyright', async () => {
    const deps = makeDeps({
      fetchPassage: jest.fn().mockResolvedValue({
        status: 'ok',
        reference: 'Psalm 23:1',
        text: 'text',
        copyright: '',
      }),
    })

    const result = await handleSearch(
      { method: 'POST', body: validBody },
      deps,
      config,
    )

    expect(result.status).toBe(200)
    if (result.status !== 200) return
    expect(result.body.passages[0].credit).toBe('Test credit')
  })

  it('merges overlapping references before fetching', async () => {
    const deps = makeDeps({
      askModel: jest.fn().mockResolvedValue(
        modelReply([
          { book: 'PSA', chapter: 23, start: 1, end: 4 },
          { book: 'PSA', chapter: 23, start: 3, end: 6 },
        ]),
      ),
    })

    await handleSearch({ method: 'POST', body: validBody }, deps, config)

    expect(deps.fetchPassage).toHaveBeenCalledTimes(1)
    expect(deps.fetchPassage).toHaveBeenCalledWith('PSA.23.1-PSA.23.6')
  })

  it('counts invalid references, over-limit passages, and missing passages as dropped', async () => {
    const references = [
      { book: 'PSA', chapter: 23, start: 1 },
      { book: 'NOPE', chapter: 1, start: 1 },
      { book: 'ROM', chapter: 8, start: 28 },
      { book: 'JHN', chapter: 3, start: 16 },
      { book: 'HEB', chapter: 11, start: 1 },
      { book: 'JAS', chapter: 1, start: 5 },
      { book: 'REV', chapter: 21, start: 4 },
    ]
    const deps = makeDeps({
      askModel: jest.fn().mockResolvedValue(modelReply(references)),
      fetchPassage: jest
        .fn()
        .mockImplementation(async (id: string) =>
          id === 'ROM.8.28-ROM.8.28'
            ? { status: 'not_found' }
            : { status: 'ok', reference: id, text: 'text' },
        ),
    })

    const result = await handleSearch(
      { method: 'POST', body: validBody },
      deps,
      config,
    )

    // 1 invalid (NOPE), 1 over the 5-passage cap (REV), 1 not found (ROM).
    expect(result.status).toBe(200)
    if (result.status !== 200) return
    expect(result.body.dropped).toBe(3)
    expect(result.body.passages).toHaveLength(4)
  })

  it('drops a passage whose fetch rejects, without failing the whole search', async () => {
    const deps = makeDeps({
      askModel: jest.fn().mockResolvedValue(
        modelReply([
          { book: 'PSA', chapter: 23, start: 1 },
          { book: 'JHN', chapter: 3, start: 16 },
        ]),
      ),
      fetchPassage: jest
        .fn()
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValueOnce({
          status: 'ok',
          reference: 'John 3:16',
          text: 'For God so loved',
        }),
    })

    const result = await handleSearch(
      { method: 'POST', body: validBody },
      deps,
      config,
    )

    expect(result.status).toBe(200)
    if (result.status !== 200) return
    expect(result.body.passages.map(p => p.reference)).toEqual(['John 3:16'])
    expect(result.body.dropped).toBe(1)
  })

  it('treats a malformed model answer as no references, with no commentary', async () => {
    const deps = makeDeps({
      askModel: jest.fn().mockResolvedValue({ not: 'a list' }),
    })

    const result = await handleSearch(
      { method: 'POST', body: validBody },
      deps,
      config,
    )

    expect(result.status).toBe(200)
    if (result.status !== 200) return
    expect(result.body.passages).toEqual([])
    expect(result.body.commentary).toBe('')
    expect(result.body.dropped).toBe(1)
  })
})

describe('reference tool and prompt', () => {
  it('limits the tool to the API.Bible book codes and the passage cap', () => {
    const tool = buildReferenceTool(5) as {
      input_schema: {
        required: string[]
        properties: {
          references: {
            maxItems: number
            items: { properties: { book: { enum: string[] } } }
          }
        }
      }
    }
    const references = tool.input_schema.properties.references

    expect(references.maxItems).toBe(5)
    expect(references.items.properties.book.enum).toHaveLength(66)
    expect(references.items.properties.book.enum).toContain('JHN')
  })

  it('requires commentary and references in the tool', () => {
    const tool = buildReferenceTool(5) as {
      input_schema: { required: string[] }
    }

    expect(tool.input_schema.required).toEqual(['commentary', 'references'])
  })

  it('tells the model not to write verse text and to stay within the cap', () => {
    const prompt = buildSystemPrompt(5)

    expect(prompt).toMatch(/Never write verse text/)
    expect(prompt).toMatch(/at most 5 passages/)
  })

  it('tells the model that spoken chapter and verse digits can run together', () => {
    const prompt = buildSystemPrompt(5)

    expect(prompt).toMatch(/spoken aloud/)
    expect(prompt).toMatch(/Romans 51 to 5/)
  })

  it('tells the model not to quote or paraphrase verse wording in the commentary', () => {
    const prompt = buildSystemPrompt(5)

    expect(prompt).toMatch(/Do not quote or paraphrase verse wording/)
  })
})
