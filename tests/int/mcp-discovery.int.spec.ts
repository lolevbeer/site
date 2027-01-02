// @vitest-environment node
import type * as PayloadModule from 'payload'
import type { PayloadRequest, SanitizedConfig } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'

// Keep the Next adapter and OAuth metadata handler real. Only replace Payload's
// database-backed request initialization, as discovery needs no user or database.
vi.mock('payload', async (importOriginal) => {
  const actual = await importOriginal<typeof PayloadModule>()
  return {
    ...actual,
    handleEndpoints: async ({
      config,
      path,
      request,
    }: {
      config: Promise<SanitizedConfig>
      path: string
      request: Request
    }) => {
      const resolvedConfig = await config
      const endpoint = resolvedConfig.endpoints.find(
        (candidate) =>
          candidate.method === request.method.toLowerCase() &&
          `${resolvedConfig.routes.api}${candidate.path}` === path,
      )
      if (!endpoint) return new Response(null, { status: 404 })
      return endpoint.handler(
        Object.assign(request, { payload: { config: resolvedConfig } }) as PayloadRequest,
      )
    },
  }
})

let canonical: (request: Request) => Promise<Response>
let oauthDiscovery: (request: Request) => Promise<Response>
let openidDiscovery: (request: Request) => Promise<Response>

beforeAll(async () => {
  // Load routes only after setting the environment: their config imports validate it.
  vi.stubEnv('DATABASE_URI', process.env.DATABASE_URI || 'mongodb://127.0.0.1:27017/config-test')
  vi.stubEnv('PAYLOAD_SECRET', process.env.PAYLOAD_SECRET || 'config-test-secret')
  const config = (await import('@/src/payload.config')).default
  const { REST_GET } = await import('@payloadcms/next/routes')
  const get = REST_GET(config)
  canonical = (request) =>
    get(request, {
      params: Promise.resolve({ slug: ['mcp', 'oauth', '.well-known', 'openid-configuration'] }),
    })
  oauthDiscovery = (
    await import('@/src/app/.well-known/oauth-authorization-server/api/mcp/oauth/route')
  ).GET
  openidDiscovery = (
    await import('@/src/app/.well-known/openid-configuration/api/mcp/oauth/route')
  ).GET
}, 60_000)

describe('MCP authorization server discovery', () => {
  it.each(['https://lolev.beer', 'https://preview.example.test'])(
    'returns canonical metadata without a redirect on %s',
    async (origin) => {
      const expected = await (
        await canonical(new Request(`${origin}/api/mcp/oauth/.well-known/openid-configuration`))
      ).json()
      for (const [path, handler] of [
        ['/.well-known/oauth-authorization-server/api/mcp/oauth', oauthDiscovery],
        ['/.well-known/openid-configuration/api/mcp/oauth', openidDiscovery],
      ] as const) {
        const response = await handler(new Request(`${origin}${path}`))
        expect(response.status).toBe(200)
        expect(response.headers.get('location')).toBeNull()
        expect(response.headers.get('content-type')).toContain('application/json')
        expect(response.headers.get('cache-control')).toBe('no-store')
        expect(response.headers.get('access-control-allow-origin')).toBe('*')
        const metadata = await response.json()
        expect(metadata).toEqual(expected)
        expect(metadata).toMatchObject({
          issuer: `${origin}/api/mcp/oauth`,
          authorization_endpoint: `${origin}/api/mcp/oauth/authorize`,
          token_endpoint: `${origin}/api/mcp/oauth/token`,
          registration_endpoint: `${origin}/api/mcp/oauth/register`,
          response_types_supported: ['code'],
          code_challenge_methods_supported: ['S256'],
          token_endpoint_auth_methods_supported: ['none'],
        })
      }
    },
  )
})
