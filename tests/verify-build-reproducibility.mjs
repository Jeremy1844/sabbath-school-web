import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourceRoot = resolve(repositoryRoot, 'src')
const outputRoot = resolve(repositoryRoot, 'dist')
const sharedStylesheetImport = "@import '@/absg.css';"
const mediaRouteNames = ['ABSGMedia', 'InVerseMedia']
const shellOwnerCandidates = [
  ['src/ABSGApp.vue', 'src/components/ABSG/ABSGHeader.vue'],
  ['src/InVerseApp.vue', 'src/components/InVerse/InVerseHeader.vue']
]

async function listFiles(root, extension) {
  const files = []

  async function visit(directory) {
    const entries = await readdir(directory, { withFileTypes: true })
    entries.sort((left, right) => left.name.localeCompare(right.name))

    for (const entry of entries) {
      const absolutePath = resolve(directory, entry.name)
      if (entry.isDirectory()) {
        await visit(absolutePath)
      } else if (!extension || entry.name.endsWith(extension)) {
        files.push(absolutePath)
      }
    }
  }

  await visit(root)
  return files
}

async function verifySharedStylesheetOwnership() {
  const owners = []
  const importOnlyStyleBlocks = []
  const vueFiles = await listFiles(sourceRoot, '.vue')

  for (const vueFile of vueFiles) {
    const source = await readFile(vueFile, 'utf8')
    const sourcePath = relative(repositoryRoot, vueFile).replaceAll('\\', '/')
    if (source.includes(sharedStylesheetImport)) {
      owners.push(sourcePath)
    }

    const styleBlocks = source.matchAll(/<style\b([^>]*)>([\s\S]*?)<\/style>/gu)
    for (const [, styleAttributes, styleSource] of styleBlocks) {
      if (!/\bscoped\b/u.test(styleAttributes) &&
          styleSource.includes(sharedStylesheetImport) &&
          styleSource.replaceAll(sharedStylesheetImport, '').trim() === '') {
        importOnlyStyleBlocks.push(sourcePath)
      }
    }
  }

  const actualOwners = new Set(owners)
  const missingShellOwners = shellOwnerCandidates
    .filter(candidates => candidates.every(candidate => !actualOwners.has(candidate)))
    .map(candidates => candidates.join(' or '))

  if (missingShellOwners.length || importOnlyStyleBlocks.length) {
    throw new Error([
      'Shared ABSG styles must load through both application shells without import-only lazy chunks.',
      `Missing shell owners: ${missingShellOwners.join(', ') || 'none'}`,
      `Import-only style blocks: ${importOnlyStyleBlocks.join(', ') || 'none'}`
    ].join('\n'))
  }
}

function runBuild() {
  const viteCli = resolve(repositoryRoot, 'node_modules/vite/bin/vite.js')

  return new Promise((resolveBuild, rejectBuild) => {
    const output = []
    const child = spawn(process.execPath, [viteCli, 'build'], {
      cwd: repositoryRoot,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe']
    })

    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', chunk => output.push(chunk))
    child.stderr.on('data', chunk => output.push(chunk))
    child.once('error', rejectBuild)
    child.once('exit', (code, signal) => {
      if (code === 0) {
        resolveBuild()
      } else {
        rejectBuild(new Error([
          `Build failed with ${signal ? `signal ${signal}` : `exit code ${code}`}.`,
          output.join('').trim()
        ].filter(Boolean).join('\n')))
      }
    })
  })
}

async function verifyMediaContainerStyles() {
  const outputFiles = await listFiles(outputRoot)
  const outputByPath = new Map(outputFiles.map(outputFile => [
    relative(outputRoot, outputFile).replaceAll('\\', '/'),
    outputFile
  ]))
  const entrySources = []

  for (const [outputPath, outputFile] of outputByPath) {
    if (/^assets\/index\.[^.]+\.js$/u.test(outputPath)) {
      const source = await readFile(outputFile, 'utf8')
      if (mediaRouteNames.every(routeName => source.includes(routeName))) {
        entrySources.push(source)
      }
    }
  }

  if (entrySources.length !== 1) {
    throw new Error(`Expected one generated entry chunk containing both media routes; found ${entrySources.length}.`)
  }

  const [entrySource] = entrySources
  const failures = []

  for (const routeName of mediaRouteNames) {
    const escapedRouteName = routeName.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
    const routeJavaScript = [...outputByPath.keys()]
      .filter(outputPath => new RegExp(`^assets/${escapedRouteName}\\.[^.]+\\.js$`, 'u').test(outputPath))
    const routeStylesheets = [...outputByPath.keys()]
      .filter(outputPath => new RegExp(`^assets/${escapedRouteName}\\.[^.]+\\.css$`, 'u').test(outputPath))

    if (routeJavaScript.length !== 1 || routeStylesheets.length !== 1) {
      failures.push(`${routeName}: expected one JavaScript and one stylesheet asset; found ${routeJavaScript.length} and ${routeStylesheets.length}`)
      continue
    }

    const [javaScriptPath] = routeJavaScript
    const [stylesheetPath] = routeStylesheets
    const javaScriptSource = await readFile(outputByPath.get(javaScriptPath), 'utf8')
    const stylesheetSource = await readFile(outputByPath.get(stylesheetPath), 'utf8')
    const scopeIds = new Set(javaScriptSource.match(/data-v-[0-9a-f]+/gu) ?? [])
    const hasUnscopedContainer = /(?:^|[},])\.sspm-container\{/u.test(stylesheetSource)
    const hasMatchingScopedContainer = [...scopeIds]
      .some(scopeId => stylesheetSource.includes(`.sspm-container[${scopeId}]`))
    const preloadStart = entrySource.indexOf(javaScriptPath)
    const preloadContext = preloadStart < 0 ? '' : entrySource.slice(preloadStart, preloadStart + 512)

    if (!hasUnscopedContainer && !hasMatchingScopedContainer) {
      failures.push(`${routeName}: generated stylesheet has no container selector applicable to its component scope`)
    }
    if (!preloadContext.includes(stylesheetPath)) {
      failures.push(`${routeName}: generated entry does not preload its applicable stylesheet with the media chunk`)
    }
  }

  if (failures.length) {
    throw new Error([
      'Media loading containers must retain applicable responsive styles after CSS chunk deduplication.',
      ...failures
    ].join('\n'))
  }
}

async function createOutputManifest() {
  const manifest = new Map()
  const outputFiles = await listFiles(outputRoot)

  for (const outputFile of outputFiles) {
    const outputPath = relative(outputRoot, outputFile).replaceAll('\\', '/')
    const digest = createHash('sha256').update(await readFile(outputFile)).digest('hex')
    manifest.set(outputPath, digest)
  }

  return manifest
}

function manifestDigest(manifest) {
  const canonicalManifest = [...manifest]
    .map(([outputPath, digest]) => `${outputPath}\0${digest}`)
    .join('\n')

  return createHash('sha256').update(canonicalManifest).digest('hex')
}

function compareManifests(expected, actual) {
  const paths = new Set([...expected.keys(), ...actual.keys()])
  return [...paths]
    .sort()
    .filter(outputPath => expected.get(outputPath) !== actual.get(outputPath))
    .map(outputPath => ({
      outputPath,
      expected: expected.get(outputPath) ?? '<missing>',
      actual: actual.get(outputPath) ?? '<missing>'
    }))
}

await verifySharedStylesheetOwnership()

const requestedRuns = Number.parseInt(process.env.BUILD_REPRODUCIBILITY_RUNS ?? '3', 10)
if (!Number.isSafeInteger(requestedRuns) || requestedRuns < 2 || requestedRuns > 10) {
  throw new Error('BUILD_REPRODUCIBILITY_RUNS must be an integer from 2 through 10.')
}

let expectedManifest
let expectedDigest

for (let run = 1; run <= requestedRuns; run += 1) {
  await runBuild()
  await verifyMediaContainerStyles()
  const manifest = await createOutputManifest()
  const digest = manifestDigest(manifest)

  if (!expectedManifest) {
    expectedManifest = manifest
    expectedDigest = digest
  } else {
    const differences = compareManifests(expectedManifest, manifest)
    if (differences.length) {
      throw new Error([
        `Build ${run} differs from build 1 (${differences.length} paths).`,
        ...differences.map(({ outputPath, expected, actual }) =>
          `${outputPath}: ${expected} != ${actual}`)
      ].join('\n'))
    }
  }

  console.log(`Reproducibility build ${run}/${requestedRuns}: ${manifest.size} files, ${digest}`)
}

console.log(`All ${requestedRuns} production builds match ${expectedDigest}.`)
