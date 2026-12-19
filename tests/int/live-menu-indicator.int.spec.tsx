/**
 * LiveMenu renders the right board for each menu type and shows the realtime
 * bolt inside the themed frame only while the display is connected to Ably.
 */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Menu } from '@/src/payload-types'

const stream = vi.hoisted(() => ({
  value: { menu: undefined, theme: 'light', realtime: false, pushCount: 0 } as {
    menu: unknown
    theme: 'light' | 'dark'
    realtime: boolean
    pushCount: number
  },
}))
vi.mock('@/lib/hooks/use-menu-stream', () => ({
  useMenuStream: (_url: string, initialMenu: Menu) => ({
    ...stream.value,
    menu: stream.value.menu === undefined ? initialMenu : stream.value.menu,
  }),
}))
vi.mock('@/components/menu/board-menu', () => ({
  BoardMenu: ({ menu, labelVideos }: { menu: Menu; labelVideos?: boolean }) => (
    <div data-testid={menu.type} data-label-videos={String(labelVideos)} />
  ),
}))

import { LiveMenu } from '@/components/menu/live-menu'

const menu = (type: string, extra: Partial<Menu> = {}) =>
  ({ id: 'm1', url: 'l-draft', type, items: [], ...extra }) as unknown as Menu

beforeEach(() => {
  stream.value = { menu: undefined, theme: 'light', realtime: false, pushCount: 0 }
})
afterEach(cleanup)

describe('LiveMenu boards', () => {
  it('clears a withdrawn menu without restoring the initial board', () => {
    stream.value.menu = null
    const { container } = render(<LiveMenu menuUrl="l-draft" initialMenu={menu('draft')} />)
    expect(container.innerHTML).toBe('')
  })

  it('passes animateCans through to the cans labels, defaulting to on', () => {
    const { rerender } = render(<LiveMenu menuUrl="c" initialMenu={menu('cans')} />)
    expect(screen.getByTestId('cans').getAttribute('data-label-videos')).toBe('true')
    rerender(<LiveMenu menuUrl="c" initialMenu={menu('cans', { animateCans: false })} />)
    expect(screen.getByTestId('cans').getAttribute('data-label-videos')).toBe('false')
  })

  it('renders nothing for an unknown menu type, even when connected', () => {
    stream.value = { ...stream.value, realtime: true }
    const { container } = render(<LiveMenu menuUrl="x" initialMenu={menu('mystery')} />)
    expect(container.innerHTML).toBe('')
  })
})

describe('LiveMenu theme frame', () => {
  // Board theme is set per display, not by the device's site theme, so the
  // frame's inline vars carry the highlight color (amber Untappd ratings).
  it.each([
    ['dark', '#ffb900'],
    ['light', '#bb4d00'],
  ] as const)('%s board frame sets --color-highlight %s', (theme, color) => {
    stream.value = { ...stream.value, theme }
    render(<LiveMenu menuUrl="l-draft" initialMenu={menu('draft')} />)
    const frame = screen.getByTestId('draft').closest<HTMLElement>('.h-dvh')!
    expect(frame.style.getPropertyValue('--color-highlight')).toBe(color)
  })
})

describe('LiveMenu realtime indicator', () => {
  it('shows no bolt while the display is polling only', () => {
    render(<LiveMenu menuUrl="l-draft" initialMenu={menu('draft')} />)
    expect(screen.queryByRole('img', { name: 'Live updates connected' })).toBeNull()
  })

  it.each(['draft', 'other', 'cans'])(
    'shows the bolt in the themed frame for a connected %s board',
    (type) => {
      stream.value = { ...stream.value, realtime: true }
      render(<LiveMenu menuUrl="l-draft" initialMenu={menu(type)} />)
      const bolt = screen.getByRole('img', { name: 'Live updates connected' })
      const board = screen.getByTestId(type)
      // Same frame as the board, so it inherits the theme's CSS variables.
      expect(bolt.parentElement).toBe(board.closest('.h-dvh'))
      // Hidden on phones, where the tap-list banner sits in that corner.
      expect(bolt.className).toContain('portrait:pointer-coarse:hidden')
    },
  )

  it('restarts the pulse when a push arrives', () => {
    stream.value = { ...stream.value, realtime: true, pushCount: 0 }
    const { rerender } = render(<LiveMenu menuUrl="l-draft" initialMenu={menu('draft')} />)
    const before = screen.getByRole('img').querySelector('svg')
    stream.value = { ...stream.value, pushCount: 1 }
    rerender(<LiveMenu menuUrl="l-draft" initialMenu={menu('draft')} />)
    expect(screen.getByRole('img').querySelector('svg')).not.toBe(before)
  })
})
