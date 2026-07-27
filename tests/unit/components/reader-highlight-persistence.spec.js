import { readFileSync } from 'node:fs'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { serializeHighlightsForStorage } from '@/components/Reader/highlightPersistence'

function loadReaderComponent () {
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
    'serializeHighlightsForStorage',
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
    serializeHighlightsForStorage
  )
}

describe('Reader highlight persistence', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each(['type:textContent', 'type:textContent|'])(
    'emits an explicit empty snapshot after deleting the final highlight (%s)',
    (serializedHighlights) => {
      const Reader = loadReaderComponent()
      const emitted = []
      const clearSelection = vi.fn()
      const unhighlightSelection = vi.fn()
      vi.stubGlobal('window', {
        getHighlighterRangeOffset: () => 27,
        highlighter: {
          serialize: () => serializedHighlights,
          unhighlightSelection
        }
      })

      Reader.methods.unHighlightSelection.call({
        $emit: (...args) => emitted.push(args),
        clearSelection,
        onHighlightComplete: Reader.methods.onHighlightComplete,
        showContextMenu: true
      })

      expect(unhighlightSelection).toHaveBeenCalledOnce()
      expect(clearSelection).toHaveBeenCalledOnce()
      expect(emitted).toEqual([
        ['saveHighlights', 'type:textContent']
      ])
    }
  )

  it('keeps and rebases the remaining ranges after deleting one of several highlights', () => {
    const Reader = loadReaderComponent()
    const emitted = []
    vi.stubGlobal('window', {
      getHighlighterRangeOffset: () => 27,
      highlighter: {
        serialize: () => [
          'type:textContent',
          '40$50$11$highlight_yellow$reader-content',
          '75$80$12$highlight_green$reader-content'
        ].join('|')
      }
    })

    Reader.methods.onHighlightComplete.call({
      $emit: (...args) => emitted.push(args)
    })

    expect(emitted).toEqual([[
      'saveHighlights',
      [
        'type:textContent',
        '13$23$11$highlight_yellow$reader-content',
        '48$53$12$highlight_green$reader-content'
      ].join('|')
    ]])
  })

  it('does not send an incompatible serialization module to the text-content endpoint', () => {
    const Reader = loadReaderComponent()
    const emit = vi.fn()
    vi.stubGlobal('window', {
      highlighter: {
        serialize: () => 'type:TextRange'
      }
    })

    Reader.methods.onHighlightComplete.call({ $emit: emit })

    expect(emit).not.toHaveBeenCalled()
  })

  it('keeps the final deletion after the snapshot crosses storage and a fresh reader starts', () => {
    const Reader = loadReaderComponent()
    let stored = 'type:textContent|0$5$11$highlight_yellow$reader-content'

    vi.stubGlobal('window', {
      getHighlighterRangeOffset: () => 27,
      highlighter: {
        serialize: () => 'type:textContent'
      }
    })
    Reader.methods.onHighlightComplete.call({
      $emit: (_event, highlights) => {
        stored = JSON.parse(JSON.stringify({ highlights })).highlights
      }
    })

    const freshHighlighter = {
      highlights: ['stale-server-highlight'],
      removeAllHighlights () {
        this.highlights = []
      },
      deserialize: vi.fn(function () {
        this.highlights = []
      })
    }
    vi.stubGlobal('window', {
      getHighlighterRangeOffset: () => 27,
      highlighter: freshHighlighter
    })

    Reader.methods.setHighlights.call({}, stored)

    expect(stored).toBe('type:textContent')
    expect(freshHighlighter.deserialize).toHaveBeenCalledWith('type:textContent')
    expect(freshHighlighter.highlights).toEqual([])
  })
})
