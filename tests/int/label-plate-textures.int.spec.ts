/**
 * label-plate-textures, the `.label` route's texture step: with the vendored
 * render bundle mocked, it pins the six font files it fetches from
 * /label-fonts/ (the names public/label-fonts holds), the pixel budget it
 * passes the bundle (the PDF route's MAX_AREA), and that the mask plate the
 * bundle always returns becomes the metalness map.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const bundle = vi.hoisted(() => ({ renderLabelPlates: vi.fn(), labelMasterId: vi.fn() }))
const metalnessFrom = vi.hoisted(() => vi.fn(() => 'metalness'))

vi.mock('@/vendor/label-render/label-render', () => bundle)
vi.mock('@/src/components/admin/pdf-label-textures', async (original) => ({
  ...(await original<typeof import('@/src/components/admin/pdf-label-textures')>()),
  metalnessFrom,
}))

import { MAX_AREA } from '@/src/components/admin/pdf-label-textures'
import { renderLabelTextures } from '@/src/components/admin/label-plate-textures'

const art = { width: 20, height: 10 }
const mask = { width: 20, height: 10 }

beforeEach(() => {
  bundle.renderLabelPlates.mockReset().mockResolvedValue({ art, mask })
  metalnessFrom.mockClear()
  // jsdom has no 2D canvas; the copy of the art plate only needs drawImage.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('renderLabelTextures', () => {
  it('fetches the six bundled fonts and renders at MAX_AREA', async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      arrayBuffer: async () => new TextEncoder().encode(url).buffer,
    }))
    vi.stubGlobal('fetch', fetchMock)
    const label = new Uint8Array([1])
    const master = new Uint8Array([2])

    const { baseCanvas, metalnessCanvas } = await renderLabelTextures(label, master)

    expect(fetchMock.mock.calls.map(([url]) => url).sort()).toEqual([
      '/label-fonts/BarlowCondensed-Bold.ttf',
      '/label-fonts/BarlowCondensed-Regular.ttf',
      '/label-fonts/BarlowCondensed-SemiBold.ttf',
      '/label-fonts/Poppins-Bold.ttf',
      '/label-fonts/Poppins-Regular.ttf',
      '/label-fonts/Poppins-SemiBold.ttf',
    ])
    const [input] = bundle.renderLabelPlates.mock.calls[0]
    expect(input.maxArea).toBe(MAX_AREA)
    expect(input.label).toBe(label)
    expect(input.master).toBe(master)
    const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
    expect(text(input.fonts.poppins.semibold)).toBe('/label-fonts/Poppins-SemiBold.ttf')
    expect(text(input.fonts['barlow-condensed'].bold)).toBe('/label-fonts/BarlowCondensed-Bold.ttf')
    expect([baseCanvas.width, baseCanvas.height]).toEqual([20, 10])
    expect(metalnessFrom).toHaveBeenCalledWith(baseCanvas, mask)
    expect(metalnessCanvas).toBe('metalness')
  })
})
