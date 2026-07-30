import { describe, expect, it } from 'vitest'

import {
  attribute,
  descendants,
  expectDecorativeVisuals,
  expectNamedControl,
  findByClick,
  findOnly,
  hasVisibleText,
  templateElements
} from '../../helpers/vue-template'

describe('quarterlies route control names', () => {
  it('names the large icon-only group link', () => {
    const link = findOnly(
      'src/views/Quarterlies.vue',
      (element) => (
        element.tag.toLowerCase() === 'router-link' &&
        descendants(element).some((child) => (
          child.tag === 'ChevronRightIcon' &&
          attribute(child, 'class')?.value.includes('w-12')
        ))
      ),
      'large group link'
    )

    expectNamedControl(link, '`View all quarterlies in ${group.name}`')
    expectDecorativeVisuals(link)
  })

  it('retains visible titles for both background-cover link variants', () => {
    const coverLinks = templateElements('src/views/Quarterlies.vue').filter((element) => (
      element.tag.toLowerCase() === 'router-link' &&
      attribute(element, 'class')?.value.includes('max-w-ss-cover')
    ))

    expect(coverLinks).toHaveLength(2)
    coverLinks.forEach((link) => expect(hasVisibleText(link)).toBe(true))
  })
})

describe('reader route control names', () => {
  it('names the image-only quarterly cover link', () => {
    const link = findOnly(
      'src/views/Read.vue',
      (element) => (
        element.tag.toLowerCase() === 'router-link' &&
        attribute(element, 'class')?.value.includes('w-4/12')
      ),
      'quarterly cover link'
    )

    expectNamedControl(link, '`Back to ${quarterly.quarterly.title}`')
    expectDecorativeVisuals(link)
  })

  it.each([
    ['audioOpen = true', 'Open audio player', 2],
    ['videoOpen = true', 'Open video player', 2]
  ])('names every %s route variant', (click, label, count) => {
    const buttons = findByClick('src/views/Read.vue', click)

    expect(buttons).toHaveLength(count)
    for (const button of buttons) {
      expect(button.tag).toBe('button')
      expect(attribute(button, 'type')?.value).toBe('button')
      expectNamedControl(button, label)
      expectDecorativeVisuals(button)
    }
  })

  it('names the stateful PDF control', () => {
    const [button] = findByClick('src/views/Read.vue', 'showPdf = !showPdf')

    expectNamedControl(button, "showPdf ? 'Hide PDF' : 'Show PDF'")
    expectDecorativeVisuals(button)
  })
})

describe('document route control names', () => {
  it.each([
    'src/views/Document.vue',
    'src/views/ABSG/ABSGDocument.vue',
    'src/views/InVerse/InVerseDocument.vue'
  ])('names the image-only publication link in %s', (file) => {
    const link = findOnly(
      file,
      (element) => (
        element.tag.toLowerCase() === 'router-link' &&
        attribute(element, 'class')?.value === 'shrink-0'
      ),
      'publication cover link'
    )

    expectNamedControl(link, '`Back to ${resource.title}`')
    expectDecorativeVisuals(link)
  })

  it('uses a named native control to enter story full screen', () => {
    const [button] = findByClick('src/views/SegmentStory.vue', 'enterFullScreen()')

    expect(button.tag).toBe('button')
    expect(attribute(button, 'type')?.value).toBe('button')
    expectNamedControl(button, 'Open full screen')
    expectDecorativeVisuals(button)
  })
})
