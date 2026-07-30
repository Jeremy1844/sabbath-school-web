import { describe, expect, it } from 'vitest'

import { BlockStyle } from '@/components/Resources/Style/BlockStyle.js'
import { ResourceTitleTextStyle } from '@/components/Resources/Style/ResourceTextStyle.js'
import { SegmentTitleTextStyle } from '@/components/Resources/Style/SegmentTextStyle.js'

describe('heading markdown rendering', () => {
  it.each([
    ['API block', BlockStyle],
    ['resource title', ResourceTitleTextStyle],
    ['segment title', SegmentTitleTextStyle],
  ])('keeps %s markdown inline inside a native heading', (_, style) => {
    const rendered = style.getRenderedHeadingText('A **bold** title')

    expect(rendered).toBe('A <strong>bold</strong> title')
    expect(rendered).not.toMatch(/<p[\s>]/)
  })
})
