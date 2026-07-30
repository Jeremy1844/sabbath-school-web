import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { validateHeadingOutline } from '../../helpers/heading-outline.js'
import { headingLevels, parseVueTemplate, staticAttribute, walkElements } from '../../helpers/vue-template.js'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const sourcePath = relativePath => path.join(repoRoot, ...relativePath.split('/'))
const readSource = relativePath => fs.readFileSync(sourcePath(relativePath), 'utf8')
const fixture = JSON.parse(readSource('tests/fixtures/accessibility/route-headings.json'))

function arrayBody (source, declaration) {
  const marker = `const ${declaration} = [`
  const markerIndex = source.indexOf(marker)
  if (markerIndex < 0) throw new Error(`Missing ${declaration} route array`)

  const start = markerIndex + marker.length - 1
  let depth = 0
  let quote = null
  let escaped = false

  for (let index = start; index < source.length; index += 1) {
    const character = source[index]

    if (quote) {
      if (escaped) escaped = false
      else if (character === '\\') escaped = true
      else if (character === quote) quote = null
      continue
    }

    if (character === "'" || character === '"' || character === '`') {
      quote = character
    } else if (character === '[') {
      depth += 1
    } else if (character === ']') {
      depth -= 1
      if (depth === 0) return source.slice(start + 1, index)
    }
  }

  throw new Error(`Unterminated ${declaration} route array`)
}

function topLevelObjects (source) {
  const objects = []
  let start = -1
  let depth = 0
  let quote = null
  let escaped = false

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]

    if (quote) {
      if (escaped) escaped = false
      else if (character === '\\') escaped = true
      else if (character === quote) quote = null
      continue
    }

    if (character === "'" || character === '"' || character === '`') {
      quote = character
    } else if (character === '{') {
      if (depth === 0) start = index
      depth += 1
    } else if (character === '}') {
      depth -= 1
      if (depth === 0 && start >= 0) objects.push(source.slice(start, index + 1))
    }
  }

  return objects
}

function routeManifest () {
  const routerSource = readSource('src/router/index.js')
  const importPaths = new Map(
    [...routerSource.matchAll(/^import\s+(\w+)\s+from\s+'([^']+\.vue)'/gm)]
      .map(([, identifier, importPath]) => [identifier, importPath])
  )
  const groups = [
    ['routes', 'main'],
    ['absgroutes', 'absg'],
    ['inverseroutes', 'inverse'],
  ]

  return groups.flatMap(([declaration, site]) =>
    topLevelObjects(arrayBody(routerSource, declaration)).map(record => {
      const routePath = record.match(/\bpath:\s*'([^']+)'/)?.[1]
      const name = record.match(/\bname:\s*'([^']+)'/)?.[1]
      const lazyImport = record.match(/\bcomponent:\s*\(\)\s*=>\s*import\('([^']+\.vue)'\)/)?.[1]
      const staticImport = record.match(/\bcomponent:\s*(\w+)/)?.[1]
      const importPath = lazyImport ?? importPaths.get(staticImport)

      if (!routePath || !name || !importPath) {
        throw new Error(`Could not parse route record: ${record}`)
      }

      const absoluteComponent = importPath.startsWith('@/')
        ? sourcePath(`src/${importPath.slice(2)}`)
        : path.resolve(sourcePath('src/router'), importPath)

      return {
        site,
        path: routePath,
        name,
        component: path.relative(repoRoot, absoluteComponent).replaceAll('\\', '/'),
      }
    })
  )
}

function vueFiles (directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const entryPath = path.join(directory, entry.name)
    if (entry.isDirectory()) return vueFiles(entryPath)
    return entry.name.endsWith('.vue') ? [entryPath] : []
  })
}

describe('heading outline validator', () => {
  it.each([
    { label: 'missing h1', levels: [2], error: 'expected exactly one h1, found 0' },
    { label: 'multiple h1 elements', levels: [1, 2, 1], error: 'expected exactly one h1, found 2' },
    { label: 'a skipped level', levels: [1, 3], error: 'heading level skips from h1 to h3' },
  ])('rejects $label', ({ levels, error }) => {
    const result = validateHeadingOutline(levels)

    expect(result.valid).toBe(false)
    expect(result.errors).toContain(error)
  })

  it('accepts sibling sections, nested sections, and returns to a parent level', () => {
    expect(validateHeadingOutline([1, 2, 2, 3, 4, 2])).toEqual({ valid: true, errors: [] })
  })
})

describe('route heading contract', () => {
  it('matches the complete three-site router fixture exactly', () => {
    expect(routeManifest()).toEqual(
      fixture.routes.map(({ redirectOnly, titleSource, ...route }) => route)
    )
  })

  it('owns one non-visual h1 that follows route-updated document titles', () => {
    const routeHeadingSource = readSource('src/components/RouteHeading.vue')
    const ast = parseVueTemplate(routeHeadingSource, 'src/components/RouteHeading.vue')
    const headings = []

    walkElements(ast, node => {
      if (node.tag === 'h1') headings.push(node)
    })

    expect(headings).toHaveLength(1)
    expect(staticAttribute(headings[0], 'class')?.split(/\s+/)).toContain('sr-only')
    expect(routeHeadingSource).toMatch(/useTitle\(null,\s*\{\s*observe:\s*true\s*\}\)/)
    expect(routeHeadingSource).toContain('{{ pageTitle }}')

    for (const [site, shellPath] of Object.entries(fixture.siteShells)) {
      const shellSource = readSource(shellPath)
      expect(shellSource, site).toContain("import RouteHeading from '@/components/RouteHeading.vue'")
      expect(shellSource.match(/<RouteHeading\s*\/>/g), site).toHaveLength(1)
    }
  })

  it('requires every rendered route to declare the title source observed by the h1', () => {
    for (const route of fixture.routes.filter(route => !route.redirectOnly)) {
      expect(route.titleSource, `${route.site}:${route.path}`).toBeTruthy()
      const titleSource = readSource(route.titleSource)
      expect(titleSource, route.titleSource).toContain('useTitle')
      expect(titleSource, route.titleSource).toMatch(/title\.value\s*=/)
    }
  })

  it('keeps all static component headings below the single route h1 without skips', () => {
    const files = vueFiles(sourcePath('src'))
    const failures = []

    for (const filename of files) {
      const relativePath = path.relative(repoRoot, filename).replaceAll('\\', '/')
      if (relativePath === 'src/components/RouteHeading.vue') continue

      try {
        const levels = [1, ...headingLevels(parseVueTemplate(fs.readFileSync(filename, 'utf8'), relativePath))]
        const result = validateHeadingOutline(levels)
        if (!result.valid) failures.push(`${relativePath}: ${result.errors.join('; ')}`)
      } catch (error) {
        failures.push(`${relativePath}: compiler error: ${error.message}`)
      }
    }

    expect(failures).toEqual([])
  })

  it('matches the reviewed visible section outline fixture exactly', () => {
    for (const [relativePath, expectedLevels] of Object.entries(fixture.componentOutlines)) {
      const levels = headingLevels(parseVueTemplate(readSource(relativePath), relativePath))
      expect(levels, relativePath).toEqual(expectedLevels)
    }
  })

  it('keeps API headings dynamic and optional subtitles non-structural', () => {
    const headingSource = readSource('src/components/Resources/Blocks/Heading.vue')
    const headingAst = parseVueTemplate(headingSource, 'Heading.vue')
    const dynamicHeading = []
    walkElements(headingAst, node => {
      if (node.tag === 'component') dynamicHeading.push(node)
    })

    expect(dynamicHeading).toHaveLength(1)
    expect(headingSource).toContain(':is="headingTag"')
    expect(headingSource).toContain('mt-4 mb-0')
    expect(headingSource).toContain('BlockStyle.getRenderedHeadingText')

    for (const relativePath of [
      'src/views/SegmentBlocks.vue',
      'src/components/Resources/ResourceItem.vue',
      'src/components/ABSG/ABSGResourceItem.vue',
    ]) {
      const ast = parseVueTemplate(readSource(relativePath), relativePath)
      const subtitleTags = []
      walkElements(ast, node => {
        const className = staticAttribute(node, 'class') ?? ''
        if (className.includes('subtitle')) subtitleTags.push(node.tag)
      })
      expect(subtitleTags, relativePath).not.toContain('h1')
      expect(subtitleTags, relativePath).not.toContain('h2')
    }
  })
})
