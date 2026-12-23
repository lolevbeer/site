import { hash } from 'node:crypto'
import { appendFileSync } from 'node:fs'

const endpoint = 'https://lolev.beer/api/migration-status'
const sha = /^[a-f0-9]{40}$/
const digest = /^[a-f0-9]{64}$/

async function getJSON<T>(url: string | URL, token: string, service: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw new Error(`${service} failed (HTTP ${response.status}).`)
  // Don't let JSON parser errors include fragments of an identity or database response.
  return response.json().catch(() => {
    throw new Error(`Invalid ${service} response.`)
  })
}

// Match Payload's readMigrationFiles without importing anything from the candidate.
async function migrationNames(commit: string, token: string): Promise<string[]> {
  const entries = await getJSON<{ name: string; type: string }[]>(
    `https://api.github.com/repos/lolevbeer/site/contents/src/migrations?ref=${commit}`,
    token,
    'Migration directory lookup',
  )
  // The GitHub Contents API returns at most 1,000 entries per directory.
  if (!Array.isArray(entries) || entries.length >= 1000)
    throw new Error('Incomplete migration list.')
  const names: string[] = []
  for (const { name, type } of entries) {
    if (!/\.[tj]s$/.test(name) || /^index\.[tj]s$/.test(name)) continue
    if (type !== 'file' || !/^[a-zA-Z0-9_-]+\.[tj]s$/.test(name)) {
      throw new Error('Invalid migration filename.')
    }
    names.push(name.slice(0, -3))
  }
  if (!names.length || new Set(names).size !== names.length) {
    throw new Error('Missing or duplicate migration names.')
  }
  return names.sort()
}

interface Snapshot {
  commit: string
  fingerprint: string
  applied: string[]
}

async function productionSnapshot(env: NodeJS.ProcessEnv): Promise<Snapshot> {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: url, ACTIONS_ID_TOKEN_REQUEST_TOKEN: token } = env
  if (!url || !token) throw new Error('Run from the GitHub Actions status workflow.')
  const request = new URL(url)
  request.searchParams.set('audience', endpoint)
  const { value } = await getJSON<{ value: string }>(request, token, 'GitHub identity request')
  if (!value) throw new Error('Missing GitHub identity token.')
  const snapshot = await getJSON<Snapshot>(endpoint, value, 'Production status')
  const { commit, fingerprint, applied } = snapshot
  if (
    typeof commit !== 'string' ||
    !sha.test(commit) ||
    typeof fingerprint !== 'string' ||
    !digest.test(fingerprint) ||
    !Array.isArray(applied) ||
    !applied.every((id) => typeof id === 'string' && digest.test(id))
  ) {
    throw new Error('Invalid production status response.')
  }
  return snapshot
}

export async function checkProductionMigrations(env: NodeJS.ProcessEnv) {
  const { PHASE: phase, RELEASE_SHA: release, PREFLIGHT_FINGERPRINT: expected, GH_TOKEN } = env
  if (phase !== 'status' && phase !== 'preflight' && phase !== 'verify') {
    throw new Error('Choose status, preflight or verify.')
  }
  if (phase === 'status' && release) throw new Error('Status checks the live commit only.')
  if (phase !== 'verify' && expected) throw new Error('Use verify to compare a fingerprint.')
  if (phase === 'verify' && (!release || !expected || !digest.test(expected))) {
    throw new Error('Verification requires the release SHA and preflight fingerprint.')
  }
  if (!GH_TOKEN) throw new Error('Missing GitHub token.')

  const { commit, fingerprint, applied } = await productionSnapshot(env)
  const revision = phase === 'status' ? commit : release || env.GITHUB_SHA
  if (!revision || !sha.test(revision)) throw new Error('Use a full Git SHA.')
  const names = await migrationNames(revision, GH_TOKEN)
  const recorded = new Set(applied)
  const pending = names.filter((name) => !recorded.has(hash('sha256', name)))
  const errors: string[] = []
  if (pending.length === names.length)
    errors.push('No matching migration records. Check the target.')
  if (phase !== 'preflight' && pending.length) errors.push('Production has pending migrations.')
  if (phase === 'verify') {
    if (commit !== revision) errors.push('The release commit is not live.')
    if (fingerprint !== expected) errors.push('The database target differs from preflight.')
  }

  const summary = [
    `## Production migrations: ${phase}`,
    `- Live commit: \`${commit}\``,
    `- Checked commit: \`${revision}\``,
    `- Database fingerprint: \`${fingerprint}\``,
    `- Recorded: ${names.length - pending.length} of ${names.length}`,
    `- Pending: ${pending.length}`,
    ...pending.map((name) => `  - \`${name}\``),
    ...errors.map((error) => `- **${error}**`),
  ].join('\n')
  return { summary, passed: !errors.length }
}

if (import.meta.main) {
  const { summary, passed } = await checkProductionMigrations(process.env)
  console.log(summary)
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n')
  if (!passed) process.exitCode = 1
}
