import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourceRoot = resolve(repositoryRoot, 'src')
const outputRoot = resolve(repositoryRoot, 'dist')
const sharedStylesheetImport = "@import '@/absg.css';"
const expectedOwners = new Set([
  'src/ABSGApp.vue',
  'src/InVerseApp.vue'
])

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
  const vueFiles = await listFiles(sourceRoot, '.vue')

  for (const vueFile of vueFiles) {
    const source = await readFile(vueFile, 'utf8')
    if (source.includes(sharedStylesheetImport)) {
      owners.push(relative(repositoryRoot, vueFile).replaceAll('\\', '/'))
    }
  }

  const actualOwners = new Set(owners)
  const missingOwners = [...expectedOwners].filter(owner => !actualOwners.has(owner))
  const unexpectedOwners = [...actualOwners].filter(owner => !expectedOwners.has(owner))

  if (missingOwners.length || unexpectedOwners.length) {
    throw new Error([
      'Shared ABSG styles must be owned by the two application shells.',
      `Missing owners: ${missingOwners.join(', ') || 'none'}`,
      `Unexpected owners: ${unexpectedOwners.join(', ') || 'none'}`
    ].join('\n'))
  }
}

function runBuild() {
  const viteCli = resolve(repositoryRoot, 'node_modules/vite/bin/vite.js')

  return new Promise((resolveBuild, rejectBuild) => {
    const child = spawn(process.execPath, [viteCli, 'build'], {
      cwd: repositoryRoot,
      env: process.env,
      stdio: 'inherit'
    })

    child.once('error', rejectBuild)
    child.once('exit', (code, signal) => {
      if (code === 0) {
        resolveBuild()
      } else {
        rejectBuild(new Error(`Build failed with ${signal ? `signal ${signal}` : `exit code ${code}`}.`))
      }
    })
  })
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
