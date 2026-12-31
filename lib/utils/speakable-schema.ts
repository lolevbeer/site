/** Speakable content for the public About and FAQ pages. */
import { LOLEV_BASE_URL } from './schema-shared'

function generateSpeakableSchema(name: string, path: string, cssSelector: string[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name,
    url: `${LOLEV_BASE_URL}${path}`,
    speakable: {
      '@type': 'SpeakableSpecification',
      cssSelector,
    },
  }
}

export function generateFAQSpeakableSchema() {
  return generateSpeakableSchema('FAQ - Lolev Beer', '/faq', [
    '[data-speakable="faq-answer"]',
    '.accordion-content',
  ])
}

export function generateAboutSpeakableSchema() {
  return generateSpeakableSchema('About Lolev Beer', '/about', [
    '[data-speakable="philosophy"]',
    '[data-speakable="locations"]',
  ])
}
