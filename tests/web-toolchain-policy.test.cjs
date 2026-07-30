const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")

const repositoryRoot = path.resolve(__dirname, "..")
const manifest = JSON.parse(
  fs.readFileSync(path.join(repositoryRoot, "package.json"), "utf8"),
)
const nodeVersion = "24.18.0"
const yarnVersion = "1.22.22"
const workflow = fs.readFileSync(
  path.join(repositoryRoot, ".github", "workflows", "deploy.yml"),
  "utf8",
)
const testWorkflow = fs.readFileSync(
  path.join(repositoryRoot, ".github", "workflows", "test.yml"),
  "utf8",
)

test("repository declares the exact supported Node and Yarn toolchain", () => {
  assert.equal(
    fs.readFileSync(path.join(repositoryRoot, ".node-version"), "utf8").trim(),
    nodeVersion,
  )
  assert.equal(manifest.packageManager, `yarn@${yarnVersion}`)
  assert.deepEqual(manifest.engines, { node: `>=${nodeVersion} <25` })
})

test("deployment selects an immutable runner and exact Node release", () => {
  assert.match(workflow, /runs-on:\s*ubuntu-24\.04/)
  assert.match(
    workflow,
    /uses:\s*actions\/setup-node@820762786026740c76f36085b0efc47a31fe5020/,
  )
  assert.match(workflow, /node-version:\s*['"]?24\.18\.0['"]?/)
  assert.doesNotMatch(workflow, /check-latest:/)
})

test("deployment resolves the declared Yarn release through Corepack", () => {
  assert.match(workflow, /corepack enable/)
  assert.match(workflow, /test "\$\(node --version\)" = "v24\.18\.0"/)
  assert.match(workflow, /test "\$\(yarn --version\)" = "1\.22\.22"/)
  assert.doesNotMatch(workflow, /borales\/actions-yarn/)
  assert.doesNotMatch(workflow, /npm\s+(?:install|i)\s+(?:--global|-g)\s+yarn/)
})

test("deployment performs one frozen, non-interactive install", () => {
  const frozenInstalls = workflow.match(
    /yarn install --frozen-lockfile --non-interactive/g,
  ) || []

  assert.equal(frozenInstalls.length, 1)
  assert.doesNotMatch(workflow, /^\s*-\s*run:\s*yarn\s*$/m)
  assert.match(workflow, /cache:\s*['"]?yarn['"]?/)
  assert.match(workflow, /cache-dependency-path:\s*yarn\.lock/)
  assert.match(
    workflow,
    /git diff --exit-code -- package\.json yarn\.lock/,
  )
})

test("deployment gates a local build with this policy suite", () => {
  assert.match(workflow, /node --test tests\/web-toolchain-policy\.test\.cjs/)
  assert.match(workflow, /yarn build\b/)
  assert.doesNotMatch(workflow, /\bnpx\s+vite\b/)
})

test("the test foundation uses the supported production toolchain", () => {
  assert.equal(
    (testWorkflow.match(/runs-on:\s*ubuntu-24\.04/g) || []).length,
    2,
  )
  assert.equal(
    (testWorkflow.match(/node-version:\s*24\.18\.0/g) || []).length,
    2,
  )
  assert.equal(
    (testWorkflow.match(
      /uses:\s*actions\/setup-node@820762786026740c76f36085b0efc47a31fe5020/g,
    ) || []).length,
    2,
  )
  assert.doesNotMatch(testWorkflow, /ubuntu-latest/)
  assert.doesNotMatch(testWorkflow, /node-version:\s*16(?:\.|\b)/)
  assert.match(testWorkflow, /corepack enable/)
  assert.doesNotMatch(testWorkflow, /corepack prepare/)
  assert.match(testWorkflow, /test "\$\(yarn --version\)" = "1\.22\.22"/)
  assert.match(
    testWorkflow,
    /yarn install --frozen-lockfile --non-interactive/,
  )
  assert.match(
    testWorkflow,
    /node --test tests\/web-toolchain-policy\.test\.cjs/,
  )
})
