/**
 * The pure pieces of rendering a beer's label images: `metalnessFrom` turns a
 * mask plate into the black/white metalness map (both the PDF route and the
 * `.label` route use it), and `defaultMaster` picks which uploaded master the
 * beer editor preselects for a label.
 *
 * jsdom has no canvas backend, so the canvases here are small fakes that hold
 * pixels in arrays; the threshold itself is what is under test.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { metalnessFrom } from '@/src/components/admin/pdf-label-textures'
import { defaultMaster } from '@/lib/beers/label-file'

/** A fake 2D context holding `width`×`height` RGBA pixels. */
function fakeContext(width: number, height: number, pixels?: number[]) {
  const data = pixels ? new Uint8ClampedArray(pixels) : new Uint8ClampedArray(width * height * 4)
  const ctx = {
    fillStyle: '',
    fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
      // Only a full fill with black is ever used.
      expect([x, y, w, h]).toEqual([0, 0, width, height])
      for (let i = 0; i < data.length; i += 4) {
        data[i] = data[i + 1] = data[i + 2] = 0
        data[i + 3] = 255
      }
    }),
    getImageData: vi.fn(() => ({ data })),
    createImageData: vi.fn((w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) })),
    putImageData: vi.fn((img: { data: Uint8ClampedArray }) => data.set(img.data)),
  }
  return { ctx, data }
}

/** A fake canvas of the given size whose 2D context holds `pixels`. */
const fakeCanvas = (width: number, height: number, pixels?: number[]) => {
  const { ctx } = fakeContext(width, height, pixels)
  return { width, height, getContext: () => ctx } as unknown as HTMLCanvasElement
}

/** Makes every canvas `document.createElement` builds use a fake context; returns its pixels. */
function captureCreatedCanvas() {
  const created: { data?: Uint8ClampedArray } = {}
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    const { ctx, data } = fakeContext(this.width, this.height)
    created.data = data
    return ctx as unknown as CanvasRenderingContext2D
  } as never)
  return created
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('metalnessFrom', () => {
  it('makes white mask pixels metallic and coloured ones matte', () => {
    const created = captureCreatedCanvas()
    const art = fakeCanvas(2, 1)
    // One white pixel, one #009CD7 (Lolev blue) pixel.
    const mask = fakeCanvas(2, 1, [255, 255, 255, 255, 0x00, 0x9c, 0xd7, 255])

    const out = metalnessFrom(art, mask)

    expect([out.width, out.height]).toEqual([2, 1])
    expect([...created.data!]).toEqual([255, 255, 255, 255, 0, 0, 0, 255])
  })

  it('is all black without a mask', () => {
    const created = captureCreatedCanvas()

    const out = metalnessFrom(fakeCanvas(2, 1), null)

    expect([out.width, out.height]).toEqual([2, 1])
    expect([...created.data!]).toEqual([0, 0, 0, 255, 0, 0, 0, 255])
  })

  it('tolerates a mask a pixel off the art size, but not more', () => {
    captureCreatedCanvas()
    expect(() => metalnessFrom(fakeCanvas(2, 2), fakeCanvas(3, 2))).not.toThrow()
    expect(() => metalnessFrom(fakeCanvas(2, 2), fakeCanvas(4, 2))).toThrow(
      "Mask dimensions (4x2) don't match art dimensions (2x2)",
    )
  })
})

describe('defaultMaster', () => {
  // Newest first, as the masters list is fetched.
  const masters = [
    { id: 'm-new', name: 'Anniversary', masterId: 'anniversary' },
    { id: 'm-old', name: 'Lolev', masterId: 'lolev' },
  ]

  it('picks the master the label names', () => {
    expect(defaultMaster(masters, 'lolev')?.id).toBe('m-old')
  })

  it('falls back to the newest when none matches or the label names none', () => {
    expect(defaultMaster(masters, 'other')?.id).toBe('m-new')
    expect(defaultMaster(masters, undefined)?.id).toBe('m-new')
  })

  it('is null when there are no masters', () => {
    expect(defaultMaster([], 'lolev')).toBeNull()
  })
})
