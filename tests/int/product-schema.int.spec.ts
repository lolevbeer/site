import { describe, it, expect } from 'vitest'
import { generateProductSchema } from '@/lib/utils/product-schema'
import type { Media } from '@/src/payload-types'

type BeerInput = Parameters<typeof generateProductSchema>[0]
/** Fixtures set only the fields these tests read. */
const beer = (fields: Partial<BeerInput>) => fields as BeerInput

// Guards the SEO fixes: Product.image must resolve to a REAL absolute URL
// (not a hardcoded .webp path that doesn't exist), and priced offers must
// carry priceValidUntil so Google doesn't warn on the rich result.
describe('generateProductSchema image resolution', () => {
  it('uses the local PNG (image: true) as an absolute URL, not a .webp', () => {
    const schema = generateProductSchema(beer({ name: 'Akko', slug: 'akko', image: true }))
    expect(schema.image).toBe('https://lolev.beer/images/beer/akko.png')
    expect(schema.image).not.toContain('.webp')
  })

  it('makes a relative Payload/Blob URL absolute', () => {
    const schema = generateProductSchema(beer({
      name: 'Alma',
      slug: 'alma',
      image: { url: '/api/media/file/alma.png' } as Media,
    }))
    expect(schema.image).toBe('https://lolev.beer/api/media/file/alma.png')
  })

  it('omits image when there is none', () => {
    const schema = generateProductSchema(beer({ name: 'Nope', slug: 'nope', image: null }))
    expect(schema.image).toBeUndefined()
  })

  it('adds priceValidUntil to a priced offer', () => {
    const schema = generateProductSchema(beer({ name: 'Array', slug: 'array', draftPrice: 7 }))
    const offers = Array.isArray(schema.offers) ? schema.offers : [schema.offers]
    expect(offers[0]?.priceValidUntil).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('generateProductSchema offers and reviews', () => {
  it('names draft vs 4-pack offers and does not default them to InStock', () => {
    const schema = generateProductSchema(beer({
      name: 'Lupula',
      slug: 'lupula',
      draftPrice: 8,
      fourPack: 19,
    }))
    const offers = Array.isArray(schema.offers) ? schema.offers : [schema.offers]
    expect(offers.map((o) => o?.name)).toEqual(['Draft pour', '4-pack'])
    expect(offers.every((o) => o?.availability === 'https://schema.org/InStock')).toBe(false)
  })

  it('offers the half pour, not the hidden full price, for a Half Pour Only beer', () => {
    const schema = generateProductSchema(
      beer({ name: 'Samo', slug: 'samo', draftPrice: 12, halfPour: 7, halfPourOnly: true }),
    )
    const offers = Array.isArray(schema.offers) ? schema.offers : [schema.offers]
    expect(offers.map((o) => [o?.name, o?.price])).toEqual([['Half pour', '7']])
  })

  it('marks offers InStock only when the beer is on a current menu', () => {
    const schema = generateProductSchema(
      beer({ name: 'Lupula', slug: 'lupula', draftPrice: 8 }),
      { inStock: true },
    )
    const offers = Array.isArray(schema.offers) ? schema.offers : [schema.offers]
    expect(offers[0]?.availability).toBe('https://schema.org/InStock')
  })

  it('marks offers OutOfStock when no taproom menu lists the beer', () => {
    const schema = generateProductSchema(
      beer({ name: 'Lupula', slug: 'lupula', draftPrice: 8 }),
      { inStock: false },
    )
    const offers = Array.isArray(schema.offers) ? schema.offers : [schema.offers]
    expect(offers[0]?.availability).toBe('https://schema.org/OutOfStock')
  })

  it('never republishes Untappd ratings or reviews as Product markup', () => {
    const schema = generateProductSchema(beer({
      name: 'Lupula',
      slug: 'lupula',
      untappdRating: 4.07,
      untappdRatingCount: 1600,
      positiveReviews: [
        { username: 'sam', rating: 4, text: 'Great', date: '2026-01-01' },
      ],
    }))
    expect(schema).not.toHaveProperty('aggregateRating')
    expect(schema).not.toHaveProperty('review')
  })
})

describe('generateBeerListSchema', () => {
  it('emits ItemList of beer URLs instead of 146 nested Products', async () => {
    const { generateBeerListSchema } = await import('@/lib/utils/product-schema')
    const schema = generateBeerListSchema([
      beer({ name: 'Lupula', slug: 'lupula', draftPrice: 8 }),
      beer({ name: 'Akko', slug: 'akko', draftPrice: 7 }),
    ])
    expect(schema.numberOfItems).toBe(2)
    expect(schema.itemListElement[0]).toMatchObject({
      '@type': 'ListItem',
      position: 1,
      url: 'https://lolev.beer/beer/lupula',
      name: 'Lupula',
    })
    expect(schema.itemListElement[0]).not.toHaveProperty('item')
  })
})


describe('generateProductSchema description', () => {
  it('keeps the staff-written description', () => {
    const schema = generateProductSchema(beer({ name: 'Akko', slug: 'akko', description: ' Bright and juicy. ' }))
    expect(schema.description).toBe('Bright and juicy.')
  })

  it('describes the beer from its facts when staff wrote nothing', () => {
    const schema = generateProductSchema(
      beer({ name: 'Monarch', slug: 'monarch', abv: 5, style: { name: 'Dry Hopped Pilsner' }, hops: 'Saaz' } as Partial<BeerInput>),
    )
    expect(schema.description).toBe(
      'Monarch is a 5% Dry Hopped Pilsner brewed by Lolev Beer in Pittsburgh, hopped with Saaz.',
    )
  })
})
