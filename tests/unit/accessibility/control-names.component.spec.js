import { describe, expect, it } from 'vitest'

import {
  attribute,
  descendants,
  eventExpression,
  expectDecorativeVisuals,
  expectNamedControl,
  findByClick,
  findOnly,
  hasVisibleText,
  templateElements
} from '../../helpers/vue-template'

const linkByDestination = (repositoryPath, tag, attributeName, destination) => (
  findOnly(
    repositoryPath,
    (element) => (
      element.tag.toLowerCase() === tag.toLowerCase() &&
      attribute(element, attributeName)?.value === destination
    ),
    `${tag} to ${destination}`
  )
)

describe('header control names', () => {
  it('keeps the current text-labelled main header link without a redundant override', () => {
    const link = linkByDestination(
      'src/components/Header.vue',
      'a',
      'href',
      'https://www.sabbathschoolpersonalministries.org/'
    )

    expect(hasVisibleText(link)).toBe(true)
    expect(attribute(link, 'aria-label')).toBe(null)
  })

  it.each([
    [
      'src/components/ABSG/ABSGHeader.vue',
      'router-link',
      'to',
      '/',
      'Adult Bible Study Guide home'
    ],
    [
      'src/components/InVerse/InVerseHeader.vue',
      'router-link',
      'to',
      '/',
      'inVerse home'
    ],
    [
      'src/components/HeaderAIJBabies.vue',
      'a',
      'href',
      'https://aliveinjesus.info',
      'Alive in Jesus home'
    ],
    [
      'src/components/HeaderAIJBeginner.vue',
      'a',
      'href',
      'https://aliveinjesus.info',
      'Alive in Jesus home'
    ],
    [
      'src/components/HeaderAIJPrimary.vue',
      'a',
      'href',
      'https://aliveinjesus.info',
      'Alive in Jesus home'
    ],
    [
      'src/components/HeaderAIJKindergarten.vue',
      'a',
      'href',
      'https://aliveinjesus.info',
      'Alive in Jesus home'
    ]
  ])('names and hides the visual for %s', (file, tag, name, destination, label) => {
    const link = linkByDestination(file, tag, name, destination)

    expectNamedControl(link, label)
    expectDecorativeVisuals(link)
  })
})

describe('reader and popup control names', () => {
  it.each([
    ["highlightSelection('green')", 'Highlight green'],
    ["highlightSelection('blue')", 'Highlight blue'],
    ["highlightSelection('yellow')", 'Highlight yellow'],
    ["highlightSelection('orange')", 'Highlight orange'],
    ['unHighlightSelection()', 'Remove highlight']
  ])('names the legacy reader action %s', (click, label) => {
    const [button] = findByClick('src/components/Reader.vue', click)

    expect(button.tag).toBe('button')
    expect(attribute(button, 'type')?.value).toBe('button')
    expectNamedControl(button, label)
    expectDecorativeVisuals(button)
  })

  it.each([
    ['highlight(COLORS.BLUE)', 'Highlight blue'],
    ['highlight(COLORS.YELLOW)', 'Highlight yellow'],
    ['highlight(COLORS.ORANGE)', 'Highlight orange'],
    ['highlight(COLORS.GREEN)', 'Highlight green'],
    ['highlight()', 'Remove highlight']
  ])('names the current context-menu action %s', (click, label) => {
    const [button] = findByClick('src/plugins/ContextMenu/ContextMenuView.vue', click)

    expect(button.tag).toBe('button')
    expect(attribute(button, 'type')?.value).toBe('button')
    expectNamedControl(button, label)
    expectDecorativeVisuals(button)
  })

  it.each([
    ['src/components/Reader/ReaderOptions.vue', 'Reader settings'],
    ['src/plugins/Theme/Theme.vue', 'Reading appearance']
  ])('names the icon-only menu trigger in %s', (file, label) => {
    const trigger = findOnly(
      file,
      (element) => element.tag.toLowerCase() === 'menubutton',
      'menu trigger'
    )

    expectNamedControl(trigger, label)
    expectDecorativeVisuals(trigger)
  })

  it('names both popup window controls', () => {
    const controls = templateElements('src/components/Popup.vue').filter((element) => (
      element.tag === 'button' && eventExpression(element)
    ))

    expect(controls).toHaveLength(2)
    expectNamedControl(
      controls.find((control) => eventExpression(control).includes('toggleMini')),
      "minimized ? 'Expand dialog' : 'Minimize dialog'"
    )
    expectNamedControl(
      controls.find((control) => eventExpression(control).includes('closed')),
      'Close dialog'
    )
    controls.forEach(expectDecorativeVisuals)
  })
})

describe('story and auxiliary control names', () => {
  it.each([
    [
      'fullScreenCaptionsShown = !fullScreenCaptionsShown',
      "fullScreenCaptionsShown ? 'Hide captions' : 'Show captions'"
    ],
    ['fullScreen=false', 'Exit full screen']
  ])('uses a named button for the story icon action %s', (click, label) => {
    const [button] = findByClick('src/components/Resources/Blocks/Story.vue', click)

    expect(button.tag).toBe('button')
    expect(attribute(button, 'type')?.value).toBe('button')
    expectNamedControl(button, label)
    expectDecorativeVisuals(button)
  })

  it('names all inline and full-screen story navigation controls', () => {
    const previous = findByClick('src/components/Resources/Blocks/Story.vue', 'prevSlide()')
    const next = findByClick('src/components/Resources/Blocks/Story.vue', 'nextSlide()')

    expect(previous).toHaveLength(2)
    expect(next).toHaveLength(2)

    for (const button of previous) {
      expectNamedControl(button, 'Previous slide')
      expectDecorativeVisuals(button)
    }

    for (const button of next) {
      expectNamedControl(button, 'Next slide')
      expectDecorativeVisuals(button)
    }
  })

  it.each([
    ['src/components/Resources/AudioAuxiliary.vue', 'audioAuxOpen=true', 'Open audio player'],
    ['src/components/Resources/VideoAuxiliary.vue', 'videoAuxOpen=true', 'Open video player'],
    ['src/components/Resources/PDFAuxiliary.vue', 'togglePdf()', "pdfAuxOpen ? 'Hide PDF' : 'Show PDF'"]
  ])('uses a named button for %s', (file, click, label) => {
    const controls = findByClick(file, click)
    const button = controls.find((element) => element.tag === 'button' && !hasVisibleText(element))

    expect(button).toBeDefined()
    expect(attribute(button, 'type')?.value).toBe('button')
    expectNamedControl(button, label)
    expectDecorativeVisuals(button)
  })
})
