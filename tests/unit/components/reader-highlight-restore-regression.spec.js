import { readFileSync } from 'node:fs'

import { afterEach, describe, expect, it, vi } from 'vitest'

const LAST_KNOWN_GOOD = 'type:textContent|10$20$1$highlight_yellow$'

function loadReaderComponent (restoreHighlightsSafely = () => false) {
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

function createLiveHighlighter () {
  return {
    state: [LAST_KNOWN_GOOD],
    removeAllHighlights: vi.fn(function () {
      this.state = []
    }),
    deserialize: vi.fn(function (candidate) {
      const firstCandidateRange = candidate.split('|')[1] || candidate
      this.state = [firstCandidateRange]
      throw new Error('synthetic late Rangy failure')
    })
  }
}

function attemptRestore (payload) {
  const Reader = loadReaderComponent()
  const liveHighlighter = createLiveHighlighter()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('window', {
    getHighlighterRangeOffset: () => 0,
    highlighter: liveHighlighter
  })

  Reader.methods.setHighlights.call({}, payload)
  return liveHighlighter
}

describe('Reader malformed-highlight restore regression', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it.each([
    ['truncated record', 'type:textContent|truncated'],
    [
      'valid record followed by a truncated record',
      'type:textContent|10$20$2$highlight_yellow$|truncated'
    ],
    [
      'unsupported future module',
      'type:textContentV2|10$20$2$highlight_yellow$'
    ],
    [
      'range beyond the current document',
      'type:textContent|90$150$2$highlight_yellow$'
    ]
  ])('preserves last-known-good state for %s', (_name, payload) => {
    const liveHighlighter = attemptRestore(payload)

    expect(liveHighlighter.state).toEqual([LAST_KNOWN_GOOD])
    expect(liveHighlighter.removeAllHighlights).not.toHaveBeenCalled()
  })
})
