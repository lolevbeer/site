/**
 * BeerCan3D respects the visitor's motion and scrolling needs:
 * - auto-rotate stays off under `prefers-reduced-motion: reduce`;
 * - the canvas lets vertical swipes scroll the page (OrbitControls sets
 *   `touch-action: none`, which would trap a phone visitor on the can).
 *
 * three.js is mocked: createCanScene returns a bare canvas and OrbitControls
 * mimics the real constructor's touch-action write.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, cleanup, waitFor } from '@testing-library/react'
import { BeerCan3D } from '@/components/beer/beer-can-3d'

const created: Array<{ autoRotate: boolean; listeners: Record<string, () => void> }> = []
const renders = { count: 0, scenes: 0 }
const deltas: number[] = []
let inView = true
let intersect: (visible: boolean) => void
let resize: () => void

vi.mock('@/components/beer/can-scene', () => ({
  createCanScene: async () => (
    renders.scenes++,
    {
      camera: {},
      renderer: { domElement: document.createElement('canvas') },
      render: () => {
        renders.count++
      },
      setSize: () => {},
      dispose: () => {},
    }
  ),
}))

vi.mock('three/addons/controls/OrbitControls.js', () => ({
  OrbitControls: class {
    autoRotate = false
    listeners: Record<string, () => void> = {}
    constructor(_camera: unknown, dom: HTMLElement) {
      dom.style.touchAction = 'none'
      created.push(this)
    }
    update(seconds: number) {
      deltas.push(seconds)
    }
    addEventListener(type: string, fn: () => void) {
      this.listeners[type] = fn
    }
    dispose() {}
  },
}))

function mockReducedMotion(reduce: boolean) {
  const media = Object.assign(new EventTarget(), { matches: reduce })
  vi.stubGlobal('matchMedia', () => media)
  return (matches: boolean) => {
    media.matches = matches
    media.dispatchEvent(new Event('change'))
  }
}

beforeEach(() => {
  created.length = 0
  renders.count = 0
  renders.scenes = 0
  deltas.length = 0
  inView = true
  globalThis.IntersectionObserver = class {
    constructor(private cb: IntersectionObserverCallback) {}
    observe() {
      intersect = (isIntersecting) =>
        this.cb([{ isIntersecting } as IntersectionObserverEntry], this as never)
      intersect(inView)
    }
    disconnect() {}
  } as unknown as typeof IntersectionObserver
  globalThis.ResizeObserver = class {
    constructor(cb: () => void) {
      resize = cb
    }
    observe() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// Drive a display clock without waiting for real frames or assuming 60 Hz.
function displayClock() {
  let id = 0
  const pending = new Map<number, FrameRequestCallback>()
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    pending.set(++id, callback)
    return id
  })
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((key) => {
    pending.delete(key)
  })
  return (now: number) => {
    const callbacks = [...pending.values()]
    pending.clear()
    callbacks.forEach((callback) => callback(now))
  }
}

async function mountWithClock() {
  const frame = displayClock()
  const onReady = vi.fn()
  render(<BeerCan3D baseUrl="/label.png" onReady={onReady} />)
  await waitFor(() => expect(created).toHaveLength(1))
  expect(onReady).not.toHaveBeenCalled()
  frame(0)
  expect(onReady).toHaveBeenCalledOnce()
  return frame
}

async function renderCan() {
  const onReady = vi.fn()
  const { container } = render(<BeerCan3D baseUrl="/label.png" onReady={onReady} />)
  await waitFor(() => expect(onReady).toHaveBeenCalled(), { timeout: 3000 })
  return container.querySelector('canvas') as HTMLCanvasElement
}

describe('BeerCan3D motion and touch', () => {
  it('auto-rotates when the visitor has no motion preference', async () => {
    mockReducedMotion(false)
    await renderCan()
    expect(created[0].autoRotate).toBe(true)
  })

  it('does not auto-rotate under prefers-reduced-motion: reduce', async () => {
    mockReducedMotion(true)
    await renderCan()
    expect(created[0].autoRotate).toBe(false)
  })

  it.each([30, 60, 90, 120, 144])(
    'advances one second at %i Hz with at most 60 idle draws',
    async (hz) => {
      mockReducedMotion(false)
      const frame = await mountWithClock()
      for (let i = 1; i <= hz; i++) frame((i * 1000) / hz)
      expect(renders.count - 1).toBe(Math.min(hz, 60))
      expect(deltas.reduce((sum, dt) => sum + dt, 0)).toBeCloseTo(1)
    },
  )

  it('uses every refresh while dragging, then resumes the idle cap', async () => {
    mockReducedMotion(false)
    const frame = await mountWithClock()
    created[0].listeners.start()
    for (let i = 1; i <= 12; i++) frame((i * 1000) / 120)
    expect(renders.count).toBe(13)
    created[0].listeners.end()
    for (let i = 13; i <= 24; i++) frame((i * 1000) / 120)
    expect(renders.count).toBe(19)
  })

  it('reacts to live motion changes and redraws a still can on drag or resize', async () => {
    const setReduced = mockReducedMotion(true)
    const frame = await mountWithClock()
    frame(100)
    expect(renders.count).toBe(1)
    created[0].listeners.change()
    frame(200)
    resize()
    frame(300)
    expect(renders.count).toBe(3)
    setReduced(false)
    frame(400)
    frame(420)
    expect(renders.count).toBe(5)
    setReduced(true)
    frame(440)
    frame(460)
    expect(renders.count).toBe(6)
    expect(deltas).toEqual([0, 0.02])
  })

  it('pauses offscreen and in hidden tabs without catching up on resume', async () => {
    mockReducedMotion(false)
    const frame = await mountWithClock()
    intersect(false)
    frame(1000)
    intersect(true)
    frame(2000)
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    frame(3000)
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    frame(4000)
    frame(4020)
    expect(deltas).toEqual([0, 0, 0, 0.02])
    expect(renders.count).toBe(4)
  })

  it('lets vertical swipes over the canvas scroll the page', async () => {
    mockReducedMotion(false)
    const canvas = await renderCan()
    expect(canvas.style.touchAction).toBe('pan-y')
  })
})

describe('BeerCan3D deferral', () => {
  it('waits for the can to enter view before loading assets', async () => {
    mockReducedMotion(false)
    inView = false
    const idle = vi.fn()
    vi.stubGlobal('requestIdleCallback', idle)
    vi.stubGlobal('cancelIdleCallback', vi.fn())
    render(<BeerCan3D baseUrl="/label.png" />)
    idle.mock.calls[0][0]()
    expect(renders.scenes).toBe(0)
    intersect(true)
    await waitFor(() => expect(created).toHaveLength(1))
    intersect(false)
    intersect(true)
    expect(renders.scenes).toBe(1)
  })

  it('does not start building the scene until the window load event', async () => {
    mockReducedMotion(false)
    const readyState = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading')
    const onReady = vi.fn()
    render(<BeerCan3D baseUrl="/label.png" onReady={onReady} />)
    await new Promise((r) => setTimeout(r, 400))
    expect(renders.scenes).toBe(0)

    readyState.mockReturnValue('complete')
    window.dispatchEvent(new Event('load'))
    await waitFor(() => expect(onReady).toHaveBeenCalled(), { timeout: 3000 })
    expect(renders.scenes).toBe(1)
    readyState.mockRestore()
  })

  it('builds the scene in an idle callback when the browser has requestIdleCallback', async () => {
    mockReducedMotion(false)
    const idle: Array<() => void> = []
    const ric = vi.fn((cb: () => void) => idle.push(cb))
    const cic = vi.fn()
    Object.assign(window, { requestIdleCallback: ric, cancelIdleCallback: cic })
    try {
      const onReady = vi.fn()
      render(<BeerCan3D baseUrl="/label.png" onReady={onReady} />)
      expect(ric).toHaveBeenCalledTimes(1)
      await new Promise((r) => setTimeout(r, 300))
      expect(renders.scenes).toBe(0)
      idle[0]()
      await waitFor(() => expect(onReady).toHaveBeenCalled(), { timeout: 3000 })
      expect(renders.scenes).toBe(1)
    } finally {
      cleanup() // unmount while the stub still exists
      delete (window as Partial<Window>).requestIdleCallback
      delete (window as Partial<Window>).cancelIdleCallback
    }
  })

  it('cancels a pending idle callback on unmount', () => {
    mockReducedMotion(false)
    const ric = vi.fn(() => 42)
    const cic = vi.fn()
    Object.assign(window, { requestIdleCallback: ric, cancelIdleCallback: cic })
    try {
      const { unmount } = render(<BeerCan3D baseUrl="/label.png" />)
      unmount()
      expect(cic).toHaveBeenCalledWith(42)
    } finally {
      cleanup() // unmount while the stub still exists
      delete (window as Partial<Window>).requestIdleCallback
      delete (window as Partial<Window>).cancelIdleCallback
    }
  })

  it('never builds the scene when unmounted before the load event', async () => {
    mockReducedMotion(false)
    const readyState = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading')
    const { unmount } = render(<BeerCan3D baseUrl="/label.png" />)
    unmount()
    readyState.mockReturnValue('complete')
    window.dispatchEvent(new Event('load'))
    await new Promise((r) => setTimeout(r, 400))
    expect(renders.scenes).toBe(0)
    readyState.mockRestore()
  })
})
