import { baseParse, parserOptions } from '@vue/compiler-dom'
import { parse } from '@vue/compiler-sfc'

const ELEMENT_NODE = 1
const ATTRIBUTE_NODE = 6

export function parseVueTemplate (source, filename) {
  const errors = []
  const { descriptor } = parse(source, {
    filename,
    sourceMap: false,
    onError: error => errors.push(error),
  })

  if (errors.length) {
    throw errors[0]
  }

  if (!descriptor.template) {
    throw new Error(`${filename} has no template`)
  }

  return baseParse(descriptor.template.content, parserOptions)
}

export function walkElements (node, visit) {
  if (node.type === ELEMENT_NODE) {
    visit(node)
  }

  for (const child of node.children ?? []) {
    walkElements(child, visit)
  }

  for (const branch of node.branches ?? []) {
    walkElements(branch, visit)
  }
}

export function headingLevels (ast) {
  const levels = []

  walkElements(ast, node => {
    const match = /^h([1-6])$/i.exec(node.tag)
    if (match) levels.push(Number(match[1]))
  })

  return levels
}

export function staticAttribute (node, name) {
  const attribute = node.props.find(prop =>
    prop.type === ATTRIBUTE_NODE && prop.name === name
  )

  return attribute?.value?.content ?? null
}
