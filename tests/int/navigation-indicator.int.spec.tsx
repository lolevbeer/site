import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'

const route = vi.hoisted(() => ({ pathname: '/beer/gray-wolf' }))
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }))
vi.mock('next/link', () => ({
  default: ({ prefetch, ...props }: ComponentProps<'a'> & { prefetch?: false }) => (
    <a {...props} data-prefetch={String(prefetch)} />
  ),
}))

import { Navigation } from '@/components/layout/navigation'

let notifyResize: () => void

beforeEach(() => {
  route.pathname = '/beer/gray-wolf'
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) {
      notifyResize = callback
    }
    observe() {}
    disconnect() {}
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('desktop navigation indicator', () => {
  it('follows nested routes and resizes to the selected label', () => {
    const { rerender } = render(<Navigation />)
    const nav = screen.getByRole('navigation', { name: 'Main navigation' })
    const beer = screen.getByRole('link', { name: 'Beer' })
    expect(beer.getAttribute('aria-current')).toBe('page')

    Object.defineProperties(beer, {
      offsetLeft: { value: 120 },
      offsetWidth: { value: 40, configurable: true },
    })
    notifyResize()
    expect(nav.style.getPropertyValue('--nav-indicator-x')).toBe('120px')
    expect(nav.style.getPropertyValue('--nav-indicator-width')).toBe('40px')

    Object.defineProperty(beer, 'offsetWidth', { value: 48 })
    notifyResize()
    expect(nav.style.getPropertyValue('--nav-indicator-width')).toBe('48px')

    route.pathname = '/food'
    rerender(<Navigation />)
    const food = screen.getByRole('link', { name: 'Food' })
    Object.defineProperties(food, {
      offsetLeft: { value: 184 },
      offsetWidth: { value: 44 },
    })
    notifyResize()
    expect(beer.hasAttribute('aria-current')).toBe(false)
    expect(food.getAttribute('aria-current')).toBe('page')
    expect(nav.style.getPropertyValue('--nav-indicator-x')).toBe('184px')
    expect(nav.style.getPropertyValue('--nav-indicator-width')).toBe('44px')
  })

  it('does not mark Beer active on the beer map or keep a stale underline on other pages', () => {
    route.pathname = '/beer-map'
    const { rerender } = render(<Navigation />)
    expect(screen.getByRole('link', { name: 'Find Our Beer' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Beer' }).hasAttribute('aria-current')).toBe(false)

    const map = screen.getByRole('link', { name: 'Find Our Beer' })
    Object.defineProperty(map, 'offsetWidth', { value: 100 })
    notifyResize()
    const nav = screen.getByRole('navigation', { name: 'Main navigation' })
    expect(nav.dataset.indicatorReady).toBe('true')

    route.pathname = '/privacy'
    rerender(<Navigation />)
    expect(nav.querySelector('[aria-current]')).toBeNull()
    expect(nav.dataset.indicatorReady).toBeUndefined()
  })
})
