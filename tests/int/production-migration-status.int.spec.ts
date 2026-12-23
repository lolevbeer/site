// @vitest-environment node
import { hash } from 'node:crypto'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkProductionMigrations } from '@/scripts/production-migration-status'
import { GET } from '@/src/app/api/migration-status/route'

const endpoint = 'https://lolev.beer/api/migration-status'
const live = 'a'.repeat(40)
const candidate = 'b'.repeat(40)
const fingerprint = 'c'.repeat(64)

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('production migration ledger access', async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const jwk = await exportJWK(publicKey)

  beforeEach(() => {
    vi.stubEnv('VERCEL_ENV', 'production')
    vi.stubEnv('VERCEL_PROJECT_ID', 'test-project')
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', live)
    vi.stubEnv('DATABASE_URI', 'invalid://sensitive-value')
    vi.stubGlobal('fetch', async () => Response.json({ keys: [jwk] }))
  })

  async function signedRequest(overrides = {}, key = privateKey) {
    const token = await new SignJWT({
      iss: 'https://token.actions.githubusercontent.com',
      aud: endpoint,
      repository_id: '452387431',
      repository_owner_id: '93797027',
      workflow_ref: 'lolevbeer/site/.github/workflows/migration-status.yml@refs/heads/main',
      ref: 'refs/heads/main',
      event_name: 'workflow_dispatch',
      exp: Math.floor(Date.now() / 1000) + 60,
      ...overrides,
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuedAt()
      .sign(key)
    return new Request(endpoint, { headers: { Authorization: `Bearer ${token}` } })
  }

  it.each([
    { repository_id: 'other' },
    { repository_owner_id: 'other' },
    { workflow_ref: 'lolevbeer/site/.github/workflows/ci.yml@refs/heads/main' },
    { job_workflow_ref: 'other/reusable.yml' },
    { ref: 'refs/heads/other' },
    { event_name: 'pull_request_target' },
    { aud: 'another-service' },
    { iss: 'https://other.example' },
    { exp: 1 },
  ])('rejects a signed token with incorrect claims: %j', async (claims) => {
    expect((await GET(await signedRequest(claims))).status).toBe(403)
  })

  it('rejects anonymous requests, wrong signing keys and valid tokens on previews', async () => {
    expect((await GET(new Request(endpoint))).status).toBe(403)
    const other = await generateKeyPair('RS256')
    expect((await GET(await signedRequest({}, other.privateKey))).status).toBe(403)
    vi.stubEnv('VERCEL_ENV', 'preview')
    expect((await GET(await signedRequest())).status).toBe(403)
  })

  it('does not expose a database error to the authorized workflow or a cache', async () => {
    const response = await GET(await signedRequest())
    expect(response.status).toBe(503)
    expect(response.headers.get('Cache-Control')).toContain('no-store')
    expect(await response.text()).toBe('')
  })
})

describe('migration release checks', () => {
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: 'test',
    ACTIONS_ID_TOKEN_REQUEST_URL: 'https://issuer.example/token',
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'test-request-token',
    GH_TOKEN: 'test-github-token',
    GITHUB_SHA: candidate,
    PHASE: 'status',
  }
  const verify = { ...env, PHASE: 'verify', RELEASE_SHA: live, PREFLIGHT_FINGERPRINT: fingerprint }

  function ledger(commit: string, ...names: string[]) {
    const applied = names.map((name) => hash('sha256', name))
    vi.stubGlobal('fetch', async (url: string | URL) => {
      if (String(url) === endpoint) return Response.json({ commit, fingerprint, applied })
      if (new URL(url).host === 'issuer.example') return Response.json({ value: 'test-identity' })
      const files = ['index.ts', 'first.ts', 'recovery']
      if (new URL(url).searchParams.get('ref') === candidate) files.push('second.js')
      return Response.json(files.map((name) => ({ name, type: 'file' })))
    })
  }

  it('checks the live revision by default and lists new migrations before promotion', async () => {
    ledger(live, 'first')
    const status = await checkProductionMigrations(env)
    expect(status.passed).toBe(true)
    expect(status.summary).toContain('Recorded: 1 of 1')
    const before = await checkProductionMigrations({ ...env, PHASE: 'preflight' })
    expect(before.passed).toBe(true)
    expect(before.summary).toContain('`second`')
    expect(before.summary).toContain(fingerprint)
  })

  it('fails status and verify when the live commit is missing a migration', async () => {
    ledger(candidate, 'first', 'unrelated')
    for (const options of [env, { ...verify, RELEASE_SHA: candidate }]) {
      const result = await checkProductionMigrations(options)
      expect(result.passed).toBe(false)
      expect(result.summary).toContain('`second`')
    }
  })

  it('fails verification on a wrong deployment or changed target even when all names match', async () => {
    ledger(live, 'first', 'second')
    expect((await checkProductionMigrations(verify)).passed).toBe(true)
    const wrongCommit = await checkProductionMigrations({ ...verify, RELEASE_SHA: candidate })
    const wrongTarget = await checkProductionMigrations({
      ...verify,
      PREFLIGHT_FINGERPRINT: 'f'.repeat(64),
    })
    expect(wrongCommit.passed).toBe(false)
    expect(wrongTarget.passed).toBe(false)
  })

  it('never accepts an empty ledger as a preflight or verifies without evidence', async () => {
    ledger(live)
    expect((await checkProductionMigrations({ ...env, PHASE: 'preflight' })).passed).toBe(false)
    await expect(checkProductionMigrations({ ...env, PHASE: 'verify' })).rejects.toThrow(
      /preflight/,
    )
  })
})
