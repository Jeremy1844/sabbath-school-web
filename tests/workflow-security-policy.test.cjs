'use strict'

const fs = require('fs')
const path = require('path')

const repositoryRoot = path.resolve(__dirname, '..')
const workflowDirectory = path.join(repositoryRoot, '.github', 'workflows')
const workflowFiles = fs.readdirSync(workflowDirectory)
  .filter((file) => /\.ya?ml$/i.test(file))
  .sort()
const checkoutReference = 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1'
const setupNodeReference = 'actions/setup-node@820762786026740c76f36085b0efc47a31fe5020'
const approvedActionReferences = new Set([
  checkoutReference,
  setupNodeReference
])

const failures = []

function requirePolicy (condition, message) {
  if (!condition) failures.push(message)
}

function runBodies (source) {
  const lines = source.split(/\r?\n/)
  const bodies = []

  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/^(\s*)run:\s*(.*)$/)
    if (!match) continue

    const indentation = match[1].length
    const body = [match[2]]

    if (match[2] === '|' || match[2] === '>') {
      for (index += 1; index < lines.length; index += 1) {
        const nextIndentation = (lines[index].match(/^\s*/) || [''])[0].length
        if (lines[index].trim() && nextIndentation <= indentation) {
          index -= 1
          break
        }
        body.push(lines[index])
      }
    }

    bodies.push(body.join('\n'))
  }

  return bodies
}

requirePolicy(workflowFiles.length > 0, 'at least one workflow must be audited')

for (const workflowFile of workflowFiles) {
  const source = fs.readFileSync(path.join(workflowDirectory, workflowFile), 'utf8')
  const actionReferences = [...source.matchAll(/^\s*(?:-\s+)?uses:\s*([^\s#]+)/gm)]
    .map((match) => match[1])
    .filter((reference) => !reference.startsWith('./') && !reference.startsWith('docker://'))
  const checkoutReferences = actionReferences.filter((reference) => reference === checkoutReference)
  const nonPersistentCheckouts = source.match(/persist-credentials:\s*false/g) || []

  requirePolicy(actionReferences.length > 0, `${workflowFile}: actions must be enumerated`)
  requirePolicy(
    actionReferences.every((reference) => /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+@[0-9a-f]{40}$/.test(reference)),
    `${workflowFile}: every external action must use an immutable full commit SHA`
  )
  requirePolicy(
    actionReferences.every((reference) => approvedActionReferences.has(reference)),
    `${workflowFile}: every external action commit must be explicitly reviewed and allowlisted`
  )
  requirePolicy(
    checkoutReferences.length > 0 && nonPersistentCheckouts.length === checkoutReferences.length,
    `${workflowFile}: every checkout must disable persisted credentials`
  )
  requirePolicy(
    /^permissions:\r?\n {2}contents: read(?:\r?\n|$)/m.test(source),
    `${workflowFile}: workflow permissions must default to contents: read`
  )
  requirePolicy(
    /^concurrency:\r?\n {2}group:\s*\S.+\r?\n {2}cancel-in-progress:\s*(?:true|false)(?:\r?\n|$)/m.test(source),
    `${workflowFile}: workflow concurrency must be explicit`
  )
  requirePolicy(!/^\s*pull_request_target:/m.test(source), `${workflowFile}: pull_request_target is not approved`)
  requirePolicy(
    runBodies(source).every((body) => !body.includes('${{')),
    `${workflowFile}: expressions must enter commands through typed/quoted environment boundaries, not inline shell generation`
  )
}

const deployWorkflow = fs.readFileSync(path.join(workflowDirectory, 'deploy.yml'), 'utf8')
requirePolicy(
  /group:\s*deploy-\$\{\{ github\.repository \}\}-\$\{\{ github\.ref \}\}/.test(deployWorkflow),
  'deploy.yml: deployment concurrency must be scoped by repository and ref'
)
requirePolicy(
  /cancel-in-progress:\s*false/.test(deployWorkflow),
  'deploy.yml: an in-flight deployment must never be cancelled by a newer run'
)
requirePolicy(
  /if:\s*github\.repository\s*==\s*'Adventech\/sabbath-school-web'/.test(deployWorkflow),
  'deploy.yml: deployment must be restricted to the upstream repository'
)
requirePolicy(
  /persist-credentials:\s*false/.test(deployWorkflow),
  'deploy.yml: the checkout token must not persist after checkout'
)
requirePolicy(!/set-output/.test(deployWorkflow), 'deploy.yml: deprecated command-generated outputs are forbidden')
requirePolicy(
  /branches:\r?\n {6}- master\r?\n {6}- stage/.test(deployWorkflow) && !/^\s*(?:pull_request|pull_request_target|workflow_dispatch|schedule):/m.test(deployWorkflow),
  'deploy.yml: only pushes to the established master/stage branches may trigger deployment'
)
requirePolicy(
  /if: github\.ref == 'refs\/heads\/stage'\r?\n {8}run: yarn build --mode stage/.test(deployWorkflow) &&
    /if: github\.ref == 'refs\/heads\/master'\r?\n {8}run: yarn build(?:\r?\n|$)/.test(deployWorkflow),
  'deploy.yml: stage and production build modes must remain explicitly mapped'
)
requirePolicy(
  /if: github\.ref == 'refs\/heads\/stage'\r?\n {8}run: aws s3 cp dist\/ s3:\/\/sabbath-school-stage\.adventech\.io\b/.test(deployWorkflow) &&
    /if: github\.ref == 'refs\/heads\/master'\r?\n {8}run: aws s3 cp dist\/ s3:\/\/sabbath-school\.adventech\.io\b/.test(deployWorkflow),
  'deploy.yml: stage and production deployment targets must remain explicitly mapped'
)

const testWorkflow = fs.readFileSync(path.join(workflowDirectory, 'test.yml'), 'utf8')
requirePolicy(
  /node tests\/workflow-security-policy\.test\.cjs/.test(deployWorkflow) &&
    /node tests\/workflow-security-policy\.test\.cjs/.test(testWorkflow),
  'workflow security policy must gate both deployment and test workflows'
)

if (failures.length > 0) {
  console.error(`Workflow security policy failed (${failures.length}):`)
  for (const failure of failures) console.error(`- ${failure}`)
  process.exitCode = 1
} else {
  console.log(`Workflow security policy passed for ${workflowFiles.length} workflow(s).`)
}
