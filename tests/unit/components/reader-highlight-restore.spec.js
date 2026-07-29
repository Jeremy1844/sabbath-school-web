import { readFileSync } from 'node:fs'

import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  prepareHighlightRestore,
  restoreHighlightsSafely
} from '@/components/Reader/highlightRestore'

const LAST_KNOWN_GOOD = 'type:textContent|10$20$1$highlight_yellow$'
const VALID_RANGE = '10$20$1$highlight_yellow$'
const MALFORMED_WIRE_FUZZ_CORPUS = [
  ['missing module', `|${VALID_RANGE}`],
  ['empty module name', `type:|${VALID_RANGE}`],
  ['unsupported legacy module', `type:TextRange|${VALID_RANGE}`],
  ['case-mutated module', `TYPE:textContent|${VALID_RANGE}`],
  ['module with trailing whitespace', `type:textContent |${VALID_RANGE}`],
  ['comma in place of record delimiter', `type:textContent,${VALID_RANGE}`],
  ['trailing empty record', 'type:textContent|'],
  ['empty record between valid records', `type:textContent|${VALID_RANGE}||30$40$2$highlight_yellow$`],
  ['comma in place of range delimiter', 'type:textContent|10,20$1$highlight_yellow$'],
  ['colon in place of range delimiter', 'type:textContent|10:20$1$highlight_yellow$'],
  ['missing container field', 'type:textContent|10$20$1$highlight_yellow'],
  ['leading whitespace in start', 'type:textContent| 10$20$1$highlight_yellow$'],
  ['explicit plus sign in start', 'type:textContent|+10$20$1$highlight_yellow$'],
  ['fractional start', 'type:textContent|10.0$20$1$highlight_yellow$'],
  ['exponential start', 'type:textContent|1e1$20$1$highlight_yellow$'],
  ['non-ASCII numeric lookalike', 'type:textContent|１０$20$1$highlight_yellow$'],
  ['fractional identifier', 'type:textContent|10$20$1.0$highlight_yellow$'],
  ['exponential identifier', 'type:textContent|10$20$1e0$highlight_yellow$'],
  ['unsafe identifier', 'type:textContent|10$20$9007199254740992$highlight_yellow$']
]

function loadReaderComponent (restoreHighlightsSafely) {
  const source = readFileSync(
    new URL('../../../src/components/Reader.vue', import.meta.url),
    'utf8'
  )
  const script = source.match(/<script>\s*([\s\S]*?)<\/script>/)[1]
  const executable = script
    .replace(/^import .*$/gm, '')
    .replace('export default', 'return')

  return new Function(
    '$',
    'Popup',
    'Bible',
    'BibleVersion',
    'READER_THEME',
    'READER_FONT',
    'READER_SIZE',
    'readerOptionsStore',
    'XCircleIcon',
    'authStore',
    'restoreHighlightsSafely',
    executable
  )(
    vi.fn(),
    {},
    {},
    {},
    {},
    {},
    {},
    vi.fn(),
    {},
    vi.fn(),
    restoreHighlightsSafely
  )
}

function createLiveHighlighter ({ rejectRestore = false } = {}) {
  return {
    state: [LAST_KNOWN_GOOD],
    classAppliers: {
      highlight_yellow: { className: 'highlight_yellow' }
    },
    serialize: vi.fn(() => LAST_KNOWN_GOOD),
    removeAllHighlights: vi.fn(function () {
      this.state = []
    }),
    deserialize: vi.fn(function (serializedHighlights) {
      this.state = [serializedHighlights]
      if (rejectRestore) {
        throw new Error('synthetic deserialize failure')
      }
    })
  }
}

function createValidationHighlighter ({ textLength = 100, rejectRestore = false } = {}) {
  const body = { textContent: 'x'.repeat(textLength) }

  return {
    classAppliers: {
      highlight_yellow: { className: 'highlight_yellow' }
    },
    doc: {
      body,
      getElementById: (id) => id === 'reader-content' ? body : null
    },
    deserialize: vi.fn(() => {
      if (rejectRestore) {
        throw new Error('synthetic validation failure')
      }
    })
  }
}

function restoreWith (
  serializedHighlights,
  { liveHighlighter, validationHighlighter, containerOffset = 0 }
) {
  const Reader = loadReaderComponent(restoreHighlightsSafely)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('window', {
    getHighlighterRangeOffset: () => containerOffset,
    highlighter: liveHighlighter
  })

  return Reader.methods.setHighlights.call({
    createHighlightValidationHighlighter: () => validationHighlighter,
    restoreHighlightSnapshot: (snapshot) => {
      liveHighlighter.removeAllHighlights()
      liveHighlighter.deserialize(snapshot)
    }
  }, serializedHighlights)
}

describe('Reader highlight restore safety', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it.each([
    'type:textContent|truncated',
    'type:textContent|10$20$1$highlight_yellow$|truncated'
  ])('preserves the last-known-good state for malformed payload %s', (payload) => {
    const liveHighlighter = createLiveHighlighter({ rejectRestore: true })
    const validationHighlighter = createValidationHighlighter({ rejectRestore: true })

    restoreWith(payload, { liveHighlighter, validationHighlighter })

    expect(liveHighlighter.state).toEqual([LAST_KNOWN_GOOD])
    expect(liveHighlighter.removeAllHighlights).not.toHaveBeenCalled()
  })

  it('preserves the last-known-good state for an unsupported future format', () => {
    const liveHighlighter = createLiveHighlighter({ rejectRestore: true })
    const validationHighlighter = createValidationHighlighter({ rejectRestore: true })

    restoreWith(
      'type:textContentV2|10$20$1$highlight_yellow$',
      { liveHighlighter, validationHighlighter }
    )

    expect(liveHighlighter.state).toEqual([LAST_KNOWN_GOOD])
    expect(liveHighlighter.removeAllHighlights).not.toHaveBeenCalled()
  })

  it('rejects out-of-bounds offsets instead of replacing the current state', () => {
    const liveHighlighter = createLiveHighlighter()
    const validationHighlighter = createValidationHighlighter({ textLength: 100 })

    restoreWith(
      'type:textContent|90$150$2$highlight_yellow$',
      { liveHighlighter, validationHighlighter }
    )

    expect(liveHighlighter.state).toEqual([LAST_KNOWN_GOOD])
    expect(liveHighlighter.removeAllHighlights).not.toHaveBeenCalled()
  })

  it('validates in detached state before atomically replacing live highlights', () => {
    const liveHighlighter = createLiveHighlighter()
    const validationHighlighter = createValidationHighlighter()
    const stored = 'type:textContent|5$15$2$highlight_yellow$reader-content'
    const runtime = 'type:textContent|15$25$2$highlight_yellow$reader-content'

    const restored = restoreWith(stored, {
      liveHighlighter,
      validationHighlighter,
      containerOffset: 10
    })

    expect(restored).toBe(true)
    expect(validationHighlighter.deserialize).toHaveBeenCalledWith(runtime)
    expect(liveHighlighter.serialize).toHaveBeenCalledOnce()
    expect(liveHighlighter.removeAllHighlights).toHaveBeenCalledOnce()
    expect(liveHighlighter.deserialize).toHaveBeenCalledWith(runtime)
    expect(liveHighlighter.state).toEqual([runtime])
    expect(validationHighlighter.deserialize.mock.invocationCallOrder[0])
      .toBeLessThan(liveHighlighter.removeAllHighlights.mock.invocationCallOrder[0])
  })

  it('builds validation state in a detached document with the live class contract', () => {
    const Reader = loadReaderComponent(restoreHighlightsSafely)
    const validationDocument = { body: { innerHTML: '' } }
    const validationHighlighter = { addClassApplier: vi.fn() }
    const createHighlighter = vi.fn(() => validationHighlighter)
    const yellow = { className: 'highlight_yellow' }
    const green = { className: 'highlight_green' }
    vi.stubGlobal('window', {
      document: {
        body: { innerHTML: '<main>synthetic reader</main>' },
        implementation: {
          createHTMLDocument: vi.fn(() => validationDocument)
        }
      },
      highlighter: {
        classAppliers: { highlight_yellow: yellow, highlight_green: green }
      },
      rangy: { createHighlighter }
    })

    const result = Reader.methods.createHighlightValidationHighlighter.call({})

    expect(result).toBe(validationHighlighter)
    expect(validationDocument.body.innerHTML).toBe('<main>synthetic reader</main>')
    expect(createHighlighter).toHaveBeenCalledWith(validationDocument)
    expect(validationHighlighter.addClassApplier.mock.calls).toEqual([[yellow], [green]])
  })

  it('rebuilds the live highlighter after scrubbing every registered class from reader content', () => {
    const Reader = loadReaderComponent(restoreHighlightsSafely)
    const readerContent = { textContent: 'synthetic reader' }
    const yellow = { undoToRange: vi.fn() }
    const green = { undoToRange: vi.fn() }
    const currentHighlighter = {
      classAppliers: { highlight_yellow: yellow, highlight_green: green }
    }
    const recoveredHighlighter = {
      addClassApplier: vi.fn(),
      deserialize: vi.fn()
    }
    const ranges = []
    const rangy = {
      createRange: vi.fn(() => {
        const range = { selectNodeContents: vi.fn() }
        ranges.push(range)
        return range
      }),
      createHighlighter: vi.fn(() => recoveredHighlighter)
    }
    const document = { body: {} }
    vi.stubGlobal('window', { document, highlighter: currentHighlighter, rangy })

    Reader.methods.restoreHighlightSnapshot.call({
      $refs: { readerContent }
    }, LAST_KNOWN_GOOD)

    expect(rangy.createRange).toHaveBeenCalledTimes(2)
    expect(ranges[0].selectNodeContents).toHaveBeenCalledWith(readerContent)
    expect(ranges[1].selectNodeContents).toHaveBeenCalledWith(readerContent)
    expect(yellow.undoToRange).toHaveBeenCalledWith(ranges[0])
    expect(green.undoToRange).toHaveBeenCalledWith(ranges[1])
    expect(rangy.createHighlighter).toHaveBeenCalledWith(document)
    expect(recoveredHighlighter.addClassApplier.mock.calls).toEqual([[yellow], [green]])
    expect(recoveredHighlighter.deserialize).toHaveBeenCalledWith(LAST_KNOWN_GOOD)
    expect(window.highlighter).toBe(recoveredHighlighter)
  })

  it.each([
    [{ $refs: { readerContent: {} } }, { classAppliers: {} }],
    [{ $refs: { readerContent: null } }, { classAppliers: {} }]
  ])('refuses recovery when required live state is unavailable', (context, highlighter) => {
    const Reader = loadReaderComponent(restoreHighlightsSafely)
    vi.stubGlobal('window', { highlighter, document: {}, rangy: {} })
    if (context.$refs.readerContent) window.highlighter = null

    expect(() => Reader.methods.restoreHighlightSnapshot.call(
      context,
      LAST_KNOWN_GOOD
    )).toThrow('Highlight recovery state is unavailable')
  })

  it('reports only a recoverable phase without disclosing private payload data', () => {
    const marker = 'private-selected-text-marker'
    const liveHighlighter = createLiveHighlighter()
    const validationHighlighter = createValidationHighlighter()

    restoreWith(
      `type:textContent|10$20$2$${marker}$`,
      { liveHighlighter, validationHighlighter }
    )

    expect(console.error).toHaveBeenCalledOnce()
    expect(console.error).toHaveBeenCalledWith(
      'Unable to restore highlights safely (validation)'
    )
    expect(JSON.stringify(console.error.mock.calls)).not.toContain(marker)
    expect(liveHighlighter.removeAllHighlights).not.toHaveBeenCalled()
  })

  it.each([null, undefined, ''])('ignores an absent payload without touching live state', (payload) => {
    const Reader = loadReaderComponent(restoreHighlightsSafely)

    expect(Reader.methods.setHighlights.call({}, payload)).toBe(false)
  })
})

describe('prepareHighlightRestore', () => {
  it('accepts the canonical empty legacy snapshot', () => {
    const validationHighlighter = createValidationHighlighter()

    const prepared = prepareHighlightRestore('type:textContent', 10, validationHighlighter)

    expect(prepared).toBe('type:textContent')
    expect(validationHighlighter.deserialize).toHaveBeenCalledWith('type:textContent')
  })

  it('preserves valid nonempty legacy records and optional serialized text fields', () => {
    const validationHighlighter = createValidationHighlighter()
    const stored = [
      'type:textContent',
      '5$15$1$highlight_yellow$reader-content$synthetic$selection',
      '20$30$2$highlight_yellow$'
    ].join('|')
    const runtime = [
      'type:textContent',
      '15$25$1$highlight_yellow$reader-content$synthetic$selection',
      '30$40$2$highlight_yellow$'
    ].join('|')

    expect(prepareHighlightRestore(stored, 10, validationHighlighter)).toBe(runtime)
    expect(validationHighlighter.deserialize).toHaveBeenCalledWith(runtime)
  })

  it('round-trips a deterministic Unicode and named-container corpus without wire drift', () => {
    const body = { textContent: 'x'.repeat(4096) }
    const named = { textContent: 'Ω😀'.repeat(1024) }
    const validationHighlighter = {
      classAppliers: {
        highlight_yellow: {},
        'highlight_żółty': {}
      },
      doc: {
        body,
        getElementById: (id) => id === 'named-container' ? named : null
      },
      deserialize: vi.fn()
    }
    let seed = 0x12345678
    const next = () => {
      seed = (1664525 * seed + 1013904223) >>> 0
      return seed
    }

    for (let id = 1; id <= 1000; id++) {
      const start = next() % 1800
      const width = (next() % 32) + 1
      const offset = next() % 64
      const className = id % 2 ? 'highlight_yellow' : 'highlight_żółty'
      const container = id % 3 ? '' : 'named-container'
      const optionalText = 'synthetic Ω😀 $ field <img onerror=marker>'
      const stored = `type:textContent|${start}$${start + width}$${id}$${className}$${container}$${optionalText}`
      const runtime = `type:textContent|${start + offset}$${start + width + offset}$${id}$${className}$${container}$${optionalText}`

      expect(prepareHighlightRestore(stored, offset, validationHighlighter)).toBe(runtime)
    }

    expect(validationHighlighter.deserialize).toHaveBeenCalledTimes(1000)
  })

  it.each(MALFORMED_WIRE_FUZZ_CORPUS)(
    'rejects deterministic malformed-wire mutation: %s',
    (_name, payload) => {
      const validationHighlighter = createValidationHighlighter()

      expect(() => prepareHighlightRestore(payload, 0, validationHighlighter)).toThrow()
      expect(validationHighlighter.deserialize).not.toHaveBeenCalled()
    }
  )

  it.each([
    ['record delimiter in optional text', 'type:textContent|1$2$1$highlight_yellow$$before|after'],
    ['range delimiter in class', 'type:textContent|1$2$1$highlight$yellow$'],
    ['range delimiter in container', 'type:textContent|1$2$1$highlight_yellow$named$container']
  ])('rejects an unescaped %s', (_name, payload) => {
    const validationHighlighter = createValidationHighlighter()

    expect(() => prepareHighlightRestore(payload, 0, validationHighlighter)).toThrow()
    expect(validationHighlighter.deserialize).not.toHaveBeenCalled()
  })

  it.each([
    ['missing payload', null, 0, () => createValidationHighlighter()],
    ['empty payload', '', 0, () => createValidationHighlighter()],
    ['fractional offset', LAST_KNOWN_GOOD, 0.5, () => createValidationHighlighter()],
    ['NaN offset', LAST_KNOWN_GOOD, Number.NaN, () => createValidationHighlighter()],
    ['infinite offset', LAST_KNOWN_GOOD, Number.POSITIVE_INFINITY, () => createValidationHighlighter()],
    ['string offset', LAST_KNOWN_GOOD, '0', () => createValidationHighlighter()],
    ['future type', 'type:textContentV2|10$20$1$highlight_yellow$', 0, () => createValidationHighlighter()],
    ['truncated range', 'type:textContent|10$20', 0, () => createValidationHighlighter()],
    ['nonnumeric integer', 'type:textContent|ten$20$1$highlight_yellow$', 0, () => createValidationHighlighter()],
    ['unsafe integer', 'type:textContent|9007199254740992$20$1$highlight_yellow$', 0, () => createValidationHighlighter()],
    ['missing validator', LAST_KNOWN_GOOD, 0, () => null],
    ['missing validator document', LAST_KNOWN_GOOD, 0, () => ({})],
    ['missing validator body', LAST_KNOWN_GOOD, 0, () => ({ doc: {} })],
    [
      'missing named container',
      'type:textContent|10$20$1$highlight_yellow$missing',
      0,
      () => createValidationHighlighter()
    ],
    [
      'non-text container',
      'type:textContent|10$20$1$highlight_yellow$reader-content',
      0,
      () => ({
        classAppliers: { highlight_yellow: {} },
        doc: {
          body: { textContent: 'body' },
          getElementById: () => ({ textContent: null })
        },
        deserialize: vi.fn()
      })
    ]
  ])('rejects %s before temporary deserialization', (_name, payload, offset, makeValidator) => {
    const validationHighlighter = makeValidator()

    expect(() => prepareHighlightRestore(payload, offset, validationHighlighter)).toThrow()
    if (validationHighlighter?.deserialize) {
      expect(validationHighlighter.deserialize).not.toHaveBeenCalled()
    }
  })

  it.each([
    ['zero id', 'type:textContent|10$20$0$highlight_yellow$'],
    ['negative id', 'type:textContent|10$20$-1$highlight_yellow$'],
    [
      'unsafe rebased start',
      `type:textContent|${Number.MAX_SAFE_INTEGER}$${Number.MAX_SAFE_INTEGER}$1$highlight_yellow$`
    ],
    [
      'unsafe rebased end',
      `type:textContent|1$${Number.MAX_SAFE_INTEGER}$1$highlight_yellow$`
    ],
    ['negative rebased start', 'type:textContent|-1$20$1$highlight_yellow$'],
    ['non-increasing range', 'type:textContent|20$20$1$highlight_yellow$'],
    ['end past container', 'type:textContent|90$101$1$highlight_yellow$']
  ])('rejects %s', (_name, payload) => {
    const offset = _name.startsWith('unsafe rebased') ? 1 : 0
    const validationHighlighter = createValidationHighlighter()

    expect(() => prepareHighlightRestore(payload, offset, validationHighlighter)).toThrow()
    expect(validationHighlighter.deserialize).not.toHaveBeenCalled()
  })

  it('rejects duplicate identifiers before temporary deserialization', () => {
    const validationHighlighter = createValidationHighlighter()
    const payload = [
      'type:textContent',
      '10$20$1$highlight_yellow$',
      '30$40$1$highlight_yellow$'
    ].join('|')

    expect(() => prepareHighlightRestore(payload, 0, validationHighlighter)).toThrow()
    expect(validationHighlighter.deserialize).not.toHaveBeenCalled()
  })

  it.each([
    ['missing class registry', null],
    ['unknown class', {}]
  ])('rejects a range with %s', (_name, classAppliers) => {
    const validationHighlighter = createValidationHighlighter()
    validationHighlighter.classAppliers = classAppliers

    expect(() => prepareHighlightRestore(LAST_KNOWN_GOOD, 0, validationHighlighter)).toThrow()
    expect(validationHighlighter.deserialize).not.toHaveBeenCalled()
  })
})

describe('restoreHighlightsSafely transaction', () => {
  function validArguments (overrides = {}) {
    const liveHighlighter = createLiveHighlighter()
    const validationHighlighter = createValidationHighlighter()

    const args = {
      serializedHighlights: LAST_KNOWN_GOOD,
      containerOffset: 0,
      liveHighlighter,
      createValidationHighlighter: () => validationHighlighter,
      onFailure: vi.fn(),
      ...overrides
    }
    args.restoreLastKnownGood = overrides.restoreLastKnownGood || ((snapshot) => {
      args.liveHighlighter.removeAllHighlights()
      args.liveHighlighter.deserialize(snapshot)
    })
    return args
  }

  it('does not touch live state when detached validation throws', () => {
    const args = validArguments({
      createValidationHighlighter: () => createValidationHighlighter({ rejectRestore: true })
    })

    expect(restoreHighlightsSafely(args)).toBe(false)
    expect(args.liveHighlighter.removeAllHighlights).not.toHaveBeenCalled()
    expect(args.onFailure).toHaveBeenCalledWith('validation')
  })

  it('does not touch live state when the validation factory throws', () => {
    const args = validArguments({
      createValidationHighlighter: () => {
        throw new Error('synthetic clone failure')
      }
    })

    expect(restoreHighlightsSafely(args)).toBe(false)
    expect(args.liveHighlighter.removeAllHighlights).not.toHaveBeenCalled()
    expect(args.onFailure).toHaveBeenCalledWith('validation')
  })

  it('does not mutate when the last-known-good snapshot cannot be captured', () => {
    const liveHighlighter = createLiveHighlighter()
    liveHighlighter.serialize.mockImplementation(() => {
      throw new Error('synthetic snapshot failure')
    })
    const args = validArguments({ liveHighlighter })

    expect(restoreHighlightsSafely(args)).toBe(false)
    expect(liveHighlighter.removeAllHighlights).not.toHaveBeenCalled()
    expect(args.onFailure).toHaveBeenCalledWith('snapshot')
  })

  it('rolls back the last-known-good snapshot after an unexpected live failure', () => {
    const liveHighlighter = createLiveHighlighter()
    liveHighlighter.deserialize.mockImplementation(function (serializedHighlights) {
      this.state = [serializedHighlights]
      if (serializedHighlights !== LAST_KNOWN_GOOD) {
        throw new Error('synthetic live failure')
      }
    })
    const candidate = 'type:textContent|30$40$2$highlight_yellow$'
    const args = validArguments({ serializedHighlights: candidate, liveHighlighter })

    expect(restoreHighlightsSafely(args)).toBe(false)
    expect(liveHighlighter.removeAllHighlights).toHaveBeenCalledTimes(2)
    expect(liveHighlighter.deserialize).toHaveBeenLastCalledWith(LAST_KNOWN_GOOD)
    expect(liveHighlighter.state).toEqual([LAST_KNOWN_GOOD])
    expect(args.onFailure).toHaveBeenCalledWith('apply')
  })

  it('reports rollback failure without exposing the serialized payload', () => {
    const liveHighlighter = createLiveHighlighter({ rejectRestore: true })
    const args = validArguments({
      serializedHighlights: 'type:textContent|30$40$2$highlight_yellow$',
      liveHighlighter
    })

    expect(restoreHighlightsSafely(args)).toBe(false)
    expect(args.onFailure).toHaveBeenCalledWith('rollback')
    expect(args.onFailure).not.toHaveBeenCalledWith(expect.stringContaining('type:textContent'))
  })

  it('reports rollback when no state-recovery callback is available', () => {
    const liveHighlighter = createLiveHighlighter()
    liveHighlighter.deserialize.mockImplementation(() => {
      throw new Error('synthetic live failure')
    })
    const args = validArguments({ liveHighlighter })
    delete args.restoreLastKnownGood

    expect(restoreHighlightsSafely(args)).toBe(false)
    expect(args.onFailure).toHaveBeenCalledWith('rollback')
  })

  it('supports repeated valid replacements without retaining an earlier candidate', () => {
    const args = validArguments()
    const first = 'type:textContent|30$40$2$highlight_yellow$'
    const second = 'type:textContent|50$60$3$highlight_yellow$'

    args.serializedHighlights = first
    expect(restoreHighlightsSafely(args)).toBe(true)
    expect(args.liveHighlighter.state).toEqual([first])

    args.serializedHighlights = second
    expect(restoreHighlightsSafely(args)).toBe(true)
    expect(args.liveHighlighter.state).toEqual([second])
    expect(args.onFailure).not.toHaveBeenCalled()
  })

  it('uses a no-op failure reporter when none is supplied', () => {
    const args = validArguments()
    delete args.onFailure
    args.serializedHighlights = 'invalid'

    expect(restoreHighlightsSafely(args)).toBe(false)
    expect(args.liveHighlighter.removeAllHighlights).not.toHaveBeenCalled()
  })
})
