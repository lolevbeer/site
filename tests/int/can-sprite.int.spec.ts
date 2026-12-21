import { afterEach, describe, expect, it, vi } from 'vitest'
import { canSpriteAnimation } from '@/lib/utils/media-utils'
import { generateCanRenders } from '@/src/components/admin/record-can-video'

// Record the view painted into each tile, without requiring WebGL in jsdom.
const view = vi.hoisted(() => ({ angle: 0 }))
vi.mock('@/components/beer/can-scene', () => ({
  createCanScene: async () => ({
    wrap: 1,
    renderer: { domElement: document.createElement('canvas') },
    setAzimuth: (angle: number) => {
      view.angle = angle
    },
    setSize: vi.fn(),
    render: vi.fn(),
    dispose: vi.fn(),
  }),
}))
vi.mock('@/src/components/admin/pdf-label-textures', () => ({
  canvasToWebpBlob: async () => new Blob(),
}))

afterEach(() => vi.restoreAllMocks())

describe('can rotation sprites', () => {
  it('preserves all 72 original angles, including row changes and the loop seam', async () => {
    const angles = new Map<string, number>()
    const drawImage = (_image: unknown, x: number, y: number) => angles.set(`${x},${y}`, view.angle)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D)
    const art = document.createElement('canvas')
    const progress = vi.fn()
    await generateCanRenders(art, art, progress)
    expect(progress).toHaveBeenLastCalledWith(37, 37)
    // CSS starts 18 steps into a 0,1,2,2,1,0 row sweep. Each row traverses
    // 12 intervals, alternating left-to-right and right-to-left.
    for (let frame = 0; frame <= 72; frame++) {
      const step = (frame + 18) % 72
      const leg = Math.floor(step / 12)
      const row = [0, 1, 2, 2, 1, 0][leg]
      const col = leg % 2 ? 12 - (step % 12) : step % 12
      expect(angles.get(`${col * 256},${row * 320}`), `frame ${frame}`).toBeCloseTo(
        0.35 * Math.sin((frame / 72) * Math.PI * 2),
        12,
      )
    }
  })

  it('starts a compact sheet facing forward, moving toward the first turn', () => {
    const style = canSpriteAnimation({ url: '/sprite.webp?v=2', width: 3328, height: 960 })
    expect(style?.backgroundSize).toBe('1300% 300%')
    expect(style?.animation).toBe(
      'can-sweep-x 2400ms steps(12) -1800ms infinite, can-sweep-y 7200ms step-end -1800ms infinite',
    )
  })

  it.each([{ url: '/old.png' }, { url: '/old.webp', width: 3072, height: 1920 }])(
    'keeps existing sheets on the full forward-only grid: $url',
    (media) => {
      const style = canSpriteAnimation(media) as Record<string, string>
      expect(style.backgroundSize).toBe('1200% 600%')
      expect(style['--can-sprite-x-end']).toBe(`${1200 / 11}%`)
      expect(style['--can-sprite-y-end']).toBe('120%')
    },
  )

  it('keeps the still image for old videos and unpopulated media', () => {
    expect(canSpriteAnimation({ url: '/old.webm' })).toBeUndefined()
    expect(canSpriteAnimation('media-id')).toBeUndefined()
  })
})
