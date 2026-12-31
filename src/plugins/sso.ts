/**
 * Single sign-on for our other apps and Payload MCP access.
 *
 * Staff sign in here once. An app on another domain sends them to Payload's
 * built-in OAuth server (it ships inside @payloadcms/plugin-mcp, under
 * /api/mcp/oauth), they click Allow, and the app gets back a short-lived signed
 * token saying who they are. The app then starts its own session.
 * How another app connects: docs/sso-for-other-apps.md.
 *
 * Four things differ from the plugin's defaults:
 *  - Only explicitly allowlisted callbacks can receive a sign-in. The
 *    plugin lets anyone register a client, so without this any site could ask
 *    staff to "Allow" it.
 *  - A staff member who is already signed in here is not asked to sign in
 *    again when the other app sends them over (see the reload in
 *    guardAuthorize).
 *  - The token is an identity token (issueSsoToken), not a Payload login. It
 *    cannot open the admin or the REST API.
 *  - Separate MCP callbacks get an encrypted, session-bound grant instead.
 */

import { mcpPlugin } from '@payloadcms/plugin-mcp'
import {
  APIError,
  definePlugin,
  executeAuthStrategies,
  getAccessResults,
  jwtSign,
  type PayloadHandler,
  type PayloadRequest,
  type Plugin,
} from 'payload'
import { extractBearerToken, extractJWT } from 'payload/shared'

const MCP_TTL_SECONDS = 3600
// Grants issued before writes were enabled must not silently gain write access.
const MCP_GRANT_TYPE = 'lolev-mcp-read-write'
const contentTools = [
  'findDocuments',
  'countDocuments',
  'getCollectionSchema',
  'createDocuments',
  'updateDocument',
]
const contentCollections = [
  'beers',
  'styles',
  'tags',
  'menus',
  'products',
  'pricing-tiers',
  'locations',
  'holiday-hours',
  'events',
  'recurring-events',
  'food',
  'food-vendors',
  'faqs',
]

/** Seconds a token stays valid. The app reads it once, then keeps its own session. */
const TOKEN_TTL_SECONDS = 300

/** Query flag marking an authorize request that already reloaded through our own page. */
const RELOADED = 'sso_reloaded'

/** Never upgrade an existing identity-only callback to a tool grant. */
function callbackType(uri: string) {
  if (process.env.SSO_REDIRECT_URIS?.split(',').some((entry) => entry.trim() === uri)) return 'sso'
  if (process.env.MCP_REDIRECT_URIS?.split(',').some((entry) => entry.trim() === uri)) return 'mcp'
}

/**
 * Creates the token an app gets after a staff member clicks Allow: who they are
 * (`sub`, `email`, `name`, `roles`), signed with SSO_TOKEN_SECRET (HS256).
 * It carries no `id` or `collection`, which Payload requires of its own login
 * tokens, so it can never be used as one.
 */
async function issueSsoToken({ req }: { req: PayloadRequest }) {
  const secret = process.env.SSO_TOKEN_SECRET?.trim()
  if (!secret || !req.user) throw new APIError('Single sign-on is not configured', 503)
  const { id, email, name, roles } = req.user
  const { token } = await jwtSign({
    fieldsToSign: { sub: String(id), email, name, roles },
    secret,
    tokenExpiration: TOKEN_TTL_SECONDS,
  })
  return { accessToken: token, expiresIn: TOKEN_TTL_SECONDS }
}

/** Only accept authenticated Payload ciphertext, never a cookie or an SSO JWT directly. */
async function authenticateMcp(req: PayloadRequest) {
  const bearer = extractBearerToken(req)
  if (!bearer?.startsWith('v1:')) return null
  let grant: { type: string; exp: number; redirectURI: string; token: string }
  try {
    grant = JSON.parse(req.payload.decrypt(bearer))
  } catch {
    return null
  }
  if (
    grant?.type !== MCP_GRANT_TYPE ||
    !(grant.exp > Date.now()) ||
    callbackType(grant.redirectURI) !== 'mcp'
  ) {
    return null
  }

  // Recheck session validity and load current roles on every tool call.
  const headers = new Headers({ Authorization: `JWT ${grant.token}`, DisableAutologin: 'true' })
  const { user } = await executeAuthStrategies({ headers, payload: req.payload, req })
  return user
}

const oauthServer = mcpPlugin({
  mcp: {
    serverOptions: {
      options: {
        instructions: `Lolev collections: ${contentCollections.join(', ')}. Check getCollectionSchema before creating or updating content.`,
      },
    },
  },
  oauth: {
    type: 'builtin',
    issueToken: ({ client: { redirectURI }, req }) => {
      const type = callbackType(redirectURI)
      if (type === 'sso') return issueSsoToken({ req })
      if (type !== 'mcp' || !req.user) throw new APIError('Unauthorized callback', 403)
      const token = extractJWT({ headers: req.headers, payload: req.payload })
      if (!token) throw new APIError('Sign in to Payload to connect MCP', 401)
      const grant = {
        type: MCP_GRANT_TYPE,
        redirectURI,
        token,
        exp: Date.now() + MCP_TTL_SECONDS * 1000,
      }
      return {
        accessToken: req.payload.encrypt(JSON.stringify(grant)),
        expiresIn: MCP_TTL_SECONDS,
      }
    },
  },
  overrideGetAuthorizedMCP: async ({ req, pluginConfig }) => {
    req.user = await authenticateMcp(req)
    if (!req.user) return { items: [], overrideAccess: false }

    const permissions = await getAccessResults({ req })
    const items = []
    for (const item of pluginConfig.items) {
      if (
        item.type !== 'collectionTool' ||
        !contentCollections.includes(item.collectionSlug) ||
        !contentTools.includes(item.mcpName)
      ) {
        continue
      }

      if (await item.tool.access?.({ slug: item.collectionSlug, permissions, req })) {
        items.push(item)
      }
    }
    return { items, overrideAccess: false }
  },
})

/**
 * Wraps Payload's authorize handler: refuses callbacks that are not on the
 * allowlist, and reloads cross-site arrivals once so the session counts.
 */
function guardAuthorize(authorize: PayloadHandler): PayloadHandler {
  return (req) => {
    const url = req.url ? new URL(req.url) : null
    // Required, not optional: without it Payload falls back to the one URL
    // the client registered, which nothing has checked.
    const redirectURI = url?.searchParams.get('redirect_uri')
    if (!url || !redirectURI || !callbackType(redirectURI)) {
      return new Response('This app is not allowed to sign in here.', { status: 400 })
    }
    // A browser sent here by the other app makes a cross-site request, and
    // Payload ignores the session cookie on those, so a signed-in staff
    // member would get the login form again. Reload the same address from
    // a page of our own: that request is same-origin and their session
    // counts. RELOADED keeps it to one reload.
    if (req.headers.get('Sec-Fetch-Site') === 'cross-site' && !url.searchParams.has(RELOADED)) {
      url.searchParams.set(RELOADED, '1')
      const target = (url.pathname + url.search).replaceAll('&', '&amp;')
      return new Response(`<!doctype html><meta http-equiv="refresh" content="0;url=${target}">`, {
        headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/html; charset=utf-8' },
      })
    }
    return authorize(req)
  }
}

/**
 * Puts guardAuthorize in front of Payload's authorize endpoint, the one step
 * every sign-in passes through. Runs after the MCP plugin (order 10), which
 * adds that endpoint.
 */
const redirectAllowlist = definePlugin({
  slug: 'sso-redirect-allowlist',
  order: 20,
  plugin: ({ config }) => {
    let guarded = false
    const endpoints = (config.endpoints ?? []).map((endpoint) => {
      if (endpoint.method !== 'get' || endpoint.path !== '/mcp/oauth/authorize') return endpoint
      guarded = true
      return { ...endpoint, handler: guardAuthorize(endpoint.handler) }
    })
    // Fail the build rather than run without the allowlist if a Payload upgrade moves the endpoint.
    if (!guarded) throw new Error('SSO: authorize endpoint not found, allowlist not applied')
    return { ...config, endpoints }
  },
})()

export const ssoPlugins: Plugin[] = [oauthServer, redirectAllowlist]
