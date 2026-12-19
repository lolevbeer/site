import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCanScene } from '@/components/beer/can-scene'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('createCanScene', () => {
  it('shares pending work, retries after failure and skips GPU setup for abandoned views', async () => {
    const fetchModel = vi.fn((url: string) => new Response(readFileSync(`public${url}`)))
    fetchModel.mockReturnValueOnce(new Response(null, { status: 503 }))
    vi.stubGlobal('fetch', fetchModel)
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    const options = { width: 100, height: 100, base: document.createElement('canvas') }

    const first = createCanScene(options)
    const second = createCanScene(options)
    await expect(first).rejects.toThrow('503')
    await expect(second).rejects.toThrow('503')
    expect(fetchModel).toHaveBeenCalledOnce()

    // The next page can load the real GLB, even if it unmounts mid-decode.
    const controller = new AbortController()
    const pending = createCanScene({ ...options, signal: controller.signal })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchModel).toHaveBeenCalledTimes(2)
    expect(getContext).not.toHaveBeenCalled()
  })
})
