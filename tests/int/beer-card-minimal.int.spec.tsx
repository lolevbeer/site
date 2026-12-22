/**
 * The minimal beer tile (/beer grid, taproom "Cans to go"): ABV is visible so
 * beers compare without opening each page, the whole tile is one link with no
 * extra "View Details" button, and the image asks for a two-column width on
 * phones (#336).
 */
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { BeerCard } from '@/components/beer/beer-card'

vi.mock('@/components/location/location-provider', () => ({
  useLocationContext: () => ({ currentLocation: 'lawrenceville' }),
}))
vi.mock('@/components/motion', () => ({
  MotionCard: ({ children }: { children: React.ReactNode }) => children,
}))
afterEach(cleanup)

const beer = {
  variant: 'lupula',
  name: 'Lupula',
  type: 'Hazy IPA',
  abv: 7,
  image: '/images/beer/lupula.png',
  availability: {},
}

it('shows style and ABV, with the tile as its only link', () => {
  render(<BeerCard beer={beer} variant="minimal" />)
  expect(screen.getByText('7.0%')).toBeTruthy()
  expect(screen.getByText('Hazy IPA')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'View Details' })).toBeNull()
  expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/beer/lupula'])
})

it('lets the browser discover a first-row image before layout and lazy-load later tiles', () => {
  const { rerender } = render(<BeerCard beer={beer} variant="minimal" priority />)
  const image = () => screen.getByRole('img', { name: 'Lupula - Hazy IPA' })
  expect(image().getAttribute('loading')).toBe('eager')
  expect(image().getAttribute('fetchpriority')).toBe('high')
  expect(image().getAttribute('sizes')).toContain('calc(50vw - 28px)')
  rerender(<BeerCard beer={beer} variant="minimal" />)
  expect(image().getAttribute('loading')).toBe('lazy')
  expect(image().getAttribute('fetchpriority')).not.toBe('high')
})
