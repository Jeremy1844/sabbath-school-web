import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { parse as parseTemplate } from '@vue/compiler-dom'
import { parse as parseSfc } from '@vue/compiler-sfc'

const repositoryRoot = fileURLToPath(new URL('../..', import.meta.url))

const walkElements = (node, elements) => {
  if (node.type === 1) {
    elements.push(node)
  }

  if (node.children) {
    for (const child of node.children) {
      walkElements(child, elements)
    }
  }
}

export const templateElements = (repositoryPath) => {
  const filename = path.join(repositoryRoot, repositoryPath)
  const source = fs.readFileSync(filename, 'utf8')
  const { descriptor, errors } = parseSfc(source, { filename })

  if (errors.length) {
    throw errors[0]
  }

  if (!descriptor.template) {
    throw new Error(`Missing template in ${repositoryPath}`)
  }

  const ast = parseTemplate(descriptor.template.content)
  const elements = []
  walkElements(ast, elements)

  return elements
}

export const attribute = (element, name) => {
  const normalizedName = name.toLowerCase()

  for (const property of element.props) {
    if (property.type === 6 && property.name.toLowerCase() === normalizedName) {
      return {
        bound: false,
        value: property.value?.content ?? ''
      }
    }

    if (
      property.type === 7 &&
      property.name === 'bind' &&
      property.arg?.type === 4 &&
      property.arg.content.toLowerCase() === normalizedName
    ) {
      return {
        bound: true,
        value: property.exp?.content ?? ''
      }
    }
  }

  return null
}

export const eventExpression = (element, eventName = 'click') => {
  const event = element.props.find((property) => (
    property.type === 7 &&
    property.name === 'on' &&
    property.arg?.type === 4 &&
    property.arg.content.toLowerCase() === eventName.toLowerCase()
  ))

  return event?.exp?.content ?? null
}

export const descendants = (element) => {
  const elements = []

  for (const child of element.children) {
    walkElements(child, elements)
  }

  return elements
}

export const hasVisibleText = (node) => {
  if (node.type === 2) {
    return Boolean(node.content.trim())
  }

  if (node.type === 5) {
    return true
  }

  return node.children?.some(hasVisibleText) ?? false
}

export const findOnly = (repositoryPath, predicate, description) => {
  const matches = templateElements(repositoryPath).filter(predicate)

  if (matches.length !== 1) {
    throw new Error(
      `Expected one ${description} in ${repositoryPath}; found ${matches.length}`
    )
  }

  return matches[0]
}

export const findByClick = (repositoryPath, expression) => (
  templateElements(repositoryPath).filter((element) => (
    eventExpression(element)?.replace(/\s+/g, ' ').includes(expression)
  ))
)

export const expectNamedControl = (element, expectedLabel) => {
  const label = attribute(element, 'aria-label')

  if (!label) {
    throw new Error(`Missing aria-label on ${element.tag}: ${element.loc.source}`)
  }

  if (label.value !== expectedLabel) {
    throw new Error(
      `Expected aria-label ${JSON.stringify(expectedLabel)} on ${element.tag}; ` +
      `received ${JSON.stringify(label.value)}`
    )
  }
}

export const expectDecorativeVisuals = (element) => {
  const visuals = descendants(element).filter((descendant) => (
    descendant.tag.toLowerCase() === 'img' ||
    descendant.tag.toLowerCase() === 'svg' ||
    /icon$|logo$/i.test(descendant.tag) ||
    /\bbg-(?:blue|green|orange|yellow)-/.test(attribute(descendant, 'class')?.value ?? '')
  ))

  if (!visuals.length) {
    throw new Error(`Expected a visual descendant in ${element.loc.source}`)
  }

  for (const visual of visuals) {
    const ariaHidden = attribute(visual, 'aria-hidden')
    const emptyAlt = visual.tag.toLowerCase() === 'img' && attribute(visual, 'alt')?.value === ''

    if (ariaHidden?.value !== 'true' && !emptyAlt) {
      throw new Error(`Visual is not decorative: ${visual.loc.source}`)
    }
  }
}
