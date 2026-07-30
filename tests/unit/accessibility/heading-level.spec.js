import { describe, expect, it } from 'vitest'

import {
  headingTagForDepth,
  normalizeHeadingDepth,
} from '@/components/Resources/Blocks/headingLevel.js'

describe('API heading depth normalization', () => {
  it.each([
    { input: undefined, depth: 1, tag: 'h2' },
    { input: null, depth: 1, tag: 'h2' },
    { input: '', depth: 1, tag: 'h2' },
    { input: '  ', depth: 1, tag: 'h2' },
    { input: true, depth: 1, tag: 'h2' },
    { input: 'nope', depth: 1, tag: 'h2' },
    { input: 3.5, depth: 1, tag: 'h2' },
    { input: Number.POSITIVE_INFINITY, depth: 1, tag: 'h2' },
    { input: -4, depth: 1, tag: 'h2' },
    { input: 0, depth: 1, tag: 'h2' },
    { input: 1, depth: 1, tag: 'h2' },
    { input: '2', depth: 2, tag: 'h3' },
    { input: 3, depth: 3, tag: 'h4' },
    { input: 4, depth: 4, tag: 'h5' },
    { input: 5, depth: 5, tag: 'h6' },
    { input: 6, depth: 6, tag: 'h6' },
    { input: 99, depth: 6, tag: 'h6' },
  ])('maps $input beneath the route h1', ({ input, depth, tag }) => {
    expect(normalizeHeadingDepth(input)).toBe(depth)
    expect(headingTagForDepth(input)).toBe(tag)
  })
})
