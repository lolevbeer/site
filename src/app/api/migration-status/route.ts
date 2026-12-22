import { hash } from 'node:crypto'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { MongoClient } from 'mongodb'

const issuer = 'https://token.actions.githubusercontent.com'
const keys = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks`))
const workflow = 'lolevbeer/site/.github/workflows/migration-status.yml@refs/heads/main'
const headers = { 'Cache-Control': 'private, no-store' }

async function isStatusWorkflow(request: Request): Promise<boolean> {
  const auth = request.headers.get('authorization')
  if (!auth?.startsWith('Bearer ')) return false

  try {
    const { payload } = await jwtVerify(auth.slice(7), keys, {
      issuer,
      audience: 'https://lolev.beer/api/migration-status',
      algorithms: ['RS256'],
      requiredClaims: ['exp'],
      maxTokenAge: '2m',
    })
    return (
      payload.repository_id === '452387431' &&
      payload.repository_owner_id === '93797027' &&
      payload.workflow_ref === workflow &&
      (!payload.job_workflow_ref || payload.job_workflow_ref === workflow) &&
      payload.ref === 'refs/heads/main' &&
      payload.event_name === 'workflow_dispatch'
    )
  } catch {
    return false
  }
}

// Bypass Payload initialization: even opening Mongoose models can create indexes.
// The caller controls neither the MongoDB target nor the query.
async function readLedger(uri: string, project: string) {
  const client = new MongoClient(uri, {
    maxPoolSize: 1,
    timeoutMS: 8000,
    readPreference: 'primary',
  })
  try {
    const db = client.db()
    const { srvHost, hosts } = client.options
    const cluster = srvHost ?? hosts.map(String).sort()
    const fingerprint = hash('sha256', JSON.stringify([project, cluster, db.databaseName]))
    // Match Payload's getMigrations: batch -1 is the development marker.
    const names = await db
      .collection<{ name: string; batch: number }>('payload-migrations')
      .distinct('name', { batch: { $ne: -1 } })
    return { fingerprint, applied: names.map((name) => hash('sha256', name)) }
  } finally {
    await client.close()
  }
}

export async function GET(request: Request): Promise<Response> {
  if (process.env.VERCEL_ENV !== 'production' || !(await isStatusWorkflow(request))) {
    return new Response(null, { status: 403, headers })
  }

  const uri = process.env.DATABASE_URI?.trim()
  const project = process.env.VERCEL_PROJECT_ID
  const commit = process.env.VERCEL_GIT_COMMIT_SHA
  if (!uri || !project || !commit) return new Response(null, { status: 503, headers })

  try {
    return Response.json({ commit, ...(await readLedger(uri, project)) }, { headers })
  } catch {
    // Connection errors may include credentials or cluster names.
    return new Response(null, { status: 503, headers })
  }
}
