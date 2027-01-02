/**
 * next.config.mjs header and redirect rules: Payload's color-scheme client
 * hints stay on the admin (Critical-CH makes Chromium retry every public
 * first navigation), and legacy /api/media/file URLs go to the Blob CDN.
 */
import { afterEach, describe, expect, it } from 'vitest'
import nextConfig, { scopeClientHints } from '../../next.config.mjs'

type Rule = { source: string; headers: { key: string; value: string }[] }

const HINT_KEYS = ['Accept-CH', 'Vary', 'Critical-CH']

function rulesWithKey(rules: Rule[], key: string) {
  return rules.filter((rule) => rule.headers.some((h) => h.key === key))
}

describe('scopeClientHints', () => {
  const payloadRule: Rule = {
    source: '/:path*',
    headers: [
      { key: 'Accept-CH', value: 'Sec-CH-Prefers-Color-Scheme' },
      { key: 'Vary', value: 'Sec-CH-Prefers-Color-Scheme' },
      { key: 'Critical-CH', value: 'Sec-CH-Prefers-Color-Scheme' },
      { key: 'X-Powered-By', value: 'Next.js, Payload' },
    ],
  }

  it('moves only the color-scheme hints to /admin/:path*', () => {
    const rules = scopeClientHints([payloadRule]) as Rule[]
    for (const key of HINT_KEYS) {
      expect(rulesWithKey(rules, key).map((r) => r.source)).toEqual(['/admin/:path*'])
    }
    expect(rulesWithKey(rules, 'X-Powered-By').map((r) => r.source)).toEqual(['/:path*'])
  })

  it('leaves unrelated rules untouched', () => {
    const other: Rule = { source: '/x', headers: [{ key: 'Cache-Control', value: 'no-store' }] }
    expect(scopeClientHints([other])).toEqual([other])
  })

  it('applies to the exported config headers', async () => {
    const rules = (await nextConfig.headers!()) as Rule[]
    expect(rulesWithKey(rules, 'Critical-CH').map((r) => r.source)).toEqual(['/admin/:path*'])
    expect(rules.some((r) => r.source === '/api/media/file/:path*')).toBe(false)
  })
})

describe('legacy media redirect', () => {
  const original = process.env.BLOB_READ_WRITE_TOKEN
  afterEach(() => {
    if (original === undefined) delete process.env.BLOB_READ_WRITE_TOKEN
    else process.env.BLOB_READ_WRITE_TOKEN = original
  })

  it('sends /api/media/file to the Blob store named in the token', async () => {
    process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_AbC123_secretpart'
    const redirects = await nextConfig.redirects!()
    expect(redirects).toContainEqual({
      source: '/api/media/file/:path*',
      destination: 'https://abc123.public.blob.vercel-storage.com/:path*',
      permanent: false,
    })
  })

  it('honors the adapter base-URL override', async () => {
    process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_AbC123_secretpart'
    process.env.STORAGE_VERCEL_BLOB_BASE_URL = 'http://localhost:3010'
    try {
      const redirects = await nextConfig.redirects!()
      expect(redirects).toContainEqual(
        expect.objectContaining({ destination: 'http://localhost:3010/:path*' }),
      )
    } finally {
      delete process.env.STORAGE_VERCEL_BLOB_BASE_URL
    }
  })

  it('leaves /api/media/file to Payload when Blob is off (local dev)', async () => {
    delete process.env.BLOB_READ_WRITE_TOKEN
    const redirects = await nextConfig.redirects!()
    expect(redirects.some((r) => r.source === '/api/media/file/:path*')).toBe(false)
  })
})

describe('Content-Security-Policy-Report-Only (#259)', () => {
  const saved = { dsn: process.env.NEXT_PUBLIC_SENTRY_DSN, env: process.env.VERCEL_ENV }
  afterEach(() => {
    for (const [key, value] of [
      ['NEXT_PUBLIC_SENTRY_DSN', saved.dsn],
      ['VERCEL_ENV', saved.env],
    ] as const) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })

  async function cspValue(): Promise<string> {
    const rules = (await nextConfig.headers!()) as Rule[]
    const found = rulesWithKey(rules, 'Content-Security-Policy-Report-Only')
    // Later rules scope admin avatars and allow same-origin draft-menu framing.
    expect(found.map((r) => r.source)).toEqual(['/:path*', '/admin/:path*', '/m/:menuUrl/preview'])
    return found[0].headers.find((h) => h.key === 'Content-Security-Policy-Report-Only')!.value
  }

  it('reports on every path without enforcing', async () => {
    const value = await cspValue()
    expect(value).toContain("object-src 'none'")
    expect(value).toContain("frame-ancestors 'none'")
    // The kiosk boards' realtime socket and the beer map's tiles must stay allowed.
    expect(value).toMatch(/connect-src [^;]*wss:\/\/\*\.ably\.net/)
    expect(value).toMatch(/connect-src [^;]*https:\/\/api\.mapbox\.com/)
    const rules = (await nextConfig.headers!()) as Rule[]
    expect(rulesWithKey(rules, 'Content-Security-Policy')).toEqual([])
  })

  it('allows the linked Ads collection paths without trusting third-party scripts or hosts', async () => {
    const value = await cspValue()
    const sources = (name: string) =>
      value
        .split('; ')
        .find((directive) => directive.startsWith(`${name} `))!
        .split(' ')
        .slice(1)

    for (const directive of ['connect-src', 'img-src']) {
      expect(sources(directive)).toEqual(
        expect.arrayContaining([
          'https://www.google.com/ccm/collect',
          'https://ad.doubleclick.net/ccm/s/collect',
        ]),
      )
      for (const broadSource of [
        'https://www.google.com',
        'https://*.google.com',
        'https://ad.doubleclick.net',
        'https://*.doubleclick.net',
        'https://www.googleadservices.com',
        'https://*.googleadservices.com',
      ]) {
        expect(sources(directive)).not.toContain(broadSource)
      }
    }
    expect(sources('connect-src')).toContain(
      'https://www.googleadservices.com/pagead/set_partitioned_cookie',
    )
    expect(sources('img-src')).not.toContain(
      'https://www.googleadservices.com/pagead/set_partitioned_cookie',
    )
    expect(sources('script-src')).toEqual([
      "'self'",
      "'unsafe-inline'",
      "'wasm-unsafe-eval'",
      'https://www.googletagmanager.com',
    ])
  })

  it('keeps unverified scripts, frames and form destinations restricted', async () => {
    const value = await cspValue()
    expect(value).not.toContain('facebook.net')
    expect(value).not.toContain('vercel.live')
    expect(value).not.toContain("'unsafe-eval'")
    expect(value.split('; ')).toContain("form-action 'self'")
    expect(value.split('; ')).toContain('frame-src https://www.google.com')
  })

  it('allows only Payload avatar images on admin pages, not public or draft-menu pages', async () => {
    const rules = (await nextConfig.headers!()) as Rule[]
    const policies = rulesWithKey(rules, 'Content-Security-Policy-Report-Only')
    for (const rule of policies) {
      const policy = rule.headers.find((h) => h.key === 'Content-Security-Policy-Report-Only')!.value
      if (rule.source === '/admin/:path*') {
        expect(policy).toMatch(/img-src [^;]*https:\/\/www\.gravatar\.com\/avatar\//)
        expect(policy).toContain("frame-ancestors 'none'")
      } else {
        expect(policy).not.toContain('gravatar.com')
      }
    }
  })

  it('sends production violations to the Sentry security endpoint from the DSN', async () => {
    process.env.NEXT_PUBLIC_SENTRY_DSN = 'https://abc123@o42.ingest.us.sentry.io/77'
    process.env.VERCEL_ENV = 'production'
    expect(await cspValue()).toContain(
      'report-uri https://o42.ingest.us.sentry.io/api/77/security/?sentry_key=abc123',
    )
  })

  it('sends no reports from previews', async () => {
    process.env.NEXT_PUBLIC_SENTRY_DSN = 'https://abc123@o42.ingest.us.sentry.io/77'
    process.env.VERCEL_ENV = 'preview'
    expect(await cspValue()).not.toContain('report-uri')
  })
})
