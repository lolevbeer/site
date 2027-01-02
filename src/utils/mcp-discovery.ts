import config from '@payload-config'
import { REST_GET } from '@payloadcms/next/routes'

const getMetadata = REST_GET(config)
const metadataContext = {
  params: Promise.resolve({
    slug: ['mcp', 'oauth', '.well-known', 'openid-configuration'],
  }),
}

/** Serve Payload's issuer metadata directly; OAuth clients may not follow redirects. */
export function getMcpDiscovery(request: Request): Promise<Response> {
  return getMetadata(request, metadataContext)
}
