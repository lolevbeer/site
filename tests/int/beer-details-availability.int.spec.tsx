/**
 * BeerDetails renders taproom availability from server-provided props (no
 * client /api/menus fetch): taproom names link to their landing pages. A
 * failed menu load never reaches here; the page throws (see beer-page spec).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { BeerWithReviews } from '@/lib/utils/payload-api'
import { BeerDetails } from '@/components/beer/beer-details'

vi.mock('@/components/beer/admin-edit-button', () => ({ AdminEditButton: () => null }))
vi.mock('@/components/beer/beer-can-3d', () => ({ BeerCan3D: () => null }))

afterEach(cleanup)

const beer: BeerWithReviews = {
  positiveReviews: [],
  style: 'style-1',
  glass: 'pint',
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  id: 'b1',
  slug: 'akko',
  name: 'Akko',
  abv: 6.2,
  draftPrice: 8,
  fourPack: 18,
}

it('resizes existing crops without trusting arbitrary remote photo URLs', () => {
  const image = 'https://untappd.s3.amazonaws.com/photos/2026_12_27/photo.jpg'
  const crop = 'https://images.untp.beer/crop?width=640&height=640&url='
  const reviews = [
    { username: 'Pat', rating: 4, text: 'Good', image: crop + image },
    { username: 'Jo', rating: 4, text: 'Great', image: crop + 'https://example.org/photo.jpg' },
  ]
  render(
    <BeerDetails
      beer={{ ...beer, positiveReviews: reviews }}
      availability={{ tap: [], cans: [] }}
    />,
  )
  const src = new URL(screen.getByAltText('Review photo by Pat').getAttribute('src')!)
  expect(src.origin + src.pathname).toBe('https://images.untp.beer/crop')
  expect(Object.fromEntries(src.searchParams)).toEqual({
    width: '192',
    height: '192',
    stripmeta: 'true',
    url: image,
  })
  expect(screen.queryByAltText('Review photo by Jo')).toBeNull()
  expect(screen.getByText('Great')).toBeTruthy()
})

it('loads a native Untappd thumbnail and keeps the review when the photo disappears', () => {
  const image = 'https://assets.untappd.com/photos/2026_12_27/photo.jpg'
  const review = { username: 'Sam', rating: 4, text: 'Great beer', image }
  render(
    <BeerDetails
      beer={{ ...beer, positiveReviews: [review] }}
      availability={{ tap: [], cans: [] }}
    />,
  )
  const photo = screen.getByAltText('Review photo by Sam')
  const src = new URL(photo.getAttribute('src')!)
  expect(src.origin).toBe('https://images.untp.beer')
  expect(src.searchParams.get('url')).toBe(image)
  expect(src.searchParams.get('width')).toBe('192')
  expect(photo.hasAttribute('srcset')).toBe(false)
  fireEvent.error(photo)
  expect(screen.queryByAltText('Review photo by Sam')).toBeNull()
  expect(screen.getByText('Great beer')).toBeTruthy()
})

describe('BeerDetails availability', () => {
  it('links each taproom on draft and in cans without fetching', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    render(
      <BeerDetails
        beer={beer}
        availability={{
          tap: [
            { name: 'Lawrenceville', slug: 'lawrenceville' },
            { name: 'Zelienople', slug: 'zelienople' },
          ],
          cans: [{ name: 'Zelienople', slug: 'zelienople' }],
        }}
      />,
    )
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(screen.getByText(/On draft at/).textContent).toBe(
      '• On draft at Lawrenceville and Zelienople',
    )
    expect(screen.getByRole('link', { name: 'Lawrenceville' }).getAttribute('href')).toBe(
      '/lawrenceville',
    )
    const cansLine = screen.getByText(/Cans available at/)
    expect(cansLine.textContent).toBe('• Cans available at Zelienople')
    expect(within(cansLine).getByRole('link', { name: 'Zelienople' }).getAttribute('href')).toBe(
      '/zelienople',
    )
    const zelienople = screen.getAllByRole('link', { name: 'Zelienople' })
    expect(zelienople).toHaveLength(2)
    for (const link of zelienople) expect(link.getAttribute('href')).toBe('/zelienople')
    // In-sentence links need a non-color cue (WCAG 1.4.1), not hover-only underline.
    for (const link of screen.getAllByRole('link', { name: /Lawrenceville|Zelienople/ })) {
      expect(link.className.split(' ')).toContain('underline')
    }
    // Prices follow availability: draft and 4-pack both show.
    expect(screen.getByText(/Draft \$8/)).toBeTruthy()
    expect(screen.getByText(/4 Pack \$18/)).toBeTruthy()
    fetchSpy.mockRestore()
  })

  it('says it is not on tap anywhere when no menu lists it', () => {
    render(<BeerDetails beer={beer} availability={{ tap: [], cans: [] }} />)
    expect(screen.getByText('Not currently available at our taprooms')).toBeTruthy()
  })
})
