/** BreadcrumbList and WebPage structured data. */
import { LOLEV_BASE_URL } from './schema-shared'

export interface BreadcrumbItem {
  label: string
  href: string
}

export function generateBreadcrumbSchema(
  breadcrumbs: BreadcrumbItem[],
  baseUrl: string = LOLEV_BASE_URL,
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.label,
      // The current page does not need an item URL.
      ...(index < breadcrumbs.length - 1 && { item: `${baseUrl}${crumb.href}` }),
    })),
  }
}

export interface WebPageOptions {
  name: string
  description?: string
  path: string
  dateModified?: string
}

export function generateWebPageSchema(
  options: WebPageOptions,
  baseUrl: string = LOLEV_BASE_URL,
) {
  const url = `${baseUrl}${options.path}`
  const origin = baseUrl.replace(/\/$/, '')
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    name: options.name,
    description: options.description,
    url,
    isPartOf: { '@id': `${origin}/#website` },
    about: { '@id': `${origin}/#org` },
    dateModified: options.dateModified,
    inLanguage: 'en-US',
  }
}
