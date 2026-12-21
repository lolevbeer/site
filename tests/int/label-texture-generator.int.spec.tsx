/**
 * LabelTextureGenerator sits in the beer editor's "Label & images" tab, and
 * Payload renders only the active tab, so switching tabs unmounts it mid-run.
 * These tests pin the guarantees that keep that safe: the four generated files
 * are applied to the form together or not at all; a run whose tab was left
 * mid-render stops before uploading anything (a render that already finished
 * still uploads and applies); and if the editor comes back and starts another
 * run while the first is still uploading, only the newer run applies. They
 * also pin the upload order: the sprite sheet, the likeliest to fail, goes
 * first and alone, so its failure leaves no orphaned media. The upload step
 * is shared with LabelFill (generate-label-files), whose own "superseded"
 * guard is pinned at the end.
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import { strToU8, zipSync } from 'fflate'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fixture from './fixtures/amethyst-label.json'

/** The form's slug and name, as the upload step reads them. */
const fieldValues = vi.hoisted(() => ({}) as Record<string, string | undefined>)
const dispatchFields = vi.hoisted(() => vi.fn())
const setters = vi.hoisted(() => ({
  labelBase: vi.fn(),
  labelMetalness: vi.fn(),
  labelVideo: vi.fn(),
  image: vi.fn(),
}))

vi.mock('@payloadcms/ui', () => ({
  Banner: ({ children }: { children: ReactNode }) =>
    createElement('div', { role: 'status' }, children),
  Button: ({
    children,
    onClick,
    disabled,
  }: {
    children: ReactNode
    onClick?: () => void
    disabled?: boolean
  }) => createElement('button', { onClick, disabled, type: 'button' }, children),
  Dropzone: ({ children }: { children: ReactNode }) => createElement('div', null, children),
  FieldDescription: ({ description }: { description: string }) =>
    createElement('p', null, description),
  FieldLabel: ({ label }: { label: string }) => createElement('span', null, label),
  useDocumentInfo: () => ({ hasSavePermission: true }),
  useOperation: () => 'create',
  useForm: () => ({
    dispatchFields,
    getField: (path: string) => ({ value: fieldValues[path] }),
  }),
  useFormModified: () => true,
  SelectInput: () => null,
  useField: ({ path }: { path: string }) => ({
    value: fieldValues[path],
    setValue: setters[path as keyof typeof setters] ?? vi.fn(),
  }),
}))

vi.mock('@/src/components/admin/pdf-label-textures', () => ({
  processLabelPdfs: vi.fn(async () => ({ baseCanvas: {}, metalnessCanvas: {} })),
  canvasToWebpBlob: vi.fn(async () => new Blob(['texture'], { type: 'image/webp' })),
}))

const generateCanRenders = vi.hoisted(() => vi.fn())
vi.mock('@/src/components/admin/record-can-video', () => ({ generateCanRenders }))

vi.mock('@/src/components/admin/label-plate-textures', () => ({
  labelMasterIdOf: async () => 'lolev',
  renderLabelTextures: async () => ({ baseCanvas: {}, metalnessCanvas: {} }),
}))

import { LabelFill } from '@/src/components/admin/LabelFill'
import { LabelTextureGenerator } from '@/src/components/admin/LabelTextureGenerator'
import { useGenerateLabelFiles } from '@/src/components/admin/generate-label-files'

/** Media upload stub: every upload succeeds unless its filename matches `failOn`. */
function stubUploads(failOn?: string) {
  let next = 0
  const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
    const file = (init.body as FormData).get('file') as File
    if (failOn && file.name.includes(failOn)) return { ok: false, status: 413 }
    next += 1
    return { ok: true, json: async () => ({ doc: { id: `media-${next}` } }) }
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function startGeneration() {
  const view = render(createElement(LabelTextureGenerator))
  const [artInput] = view.container.querySelectorAll<HTMLInputElement>('input[type="file"]')
  const art = new File(['%PDF'], 'art.pdf', { type: 'application/pdf' })
  Object.defineProperty(art, 'arrayBuffer', { value: async () => new ArrayBuffer(4) })
  fireEvent.change(artInput, { target: { files: [art] } })
  fireEvent.click(screen.getByRole('button', { name: 'Generate label files' }))
  return view
}

const allSetters = () => Object.values(setters)

beforeEach(() => {
  for (const setter of allSetters()) setter.mockClear()
  fieldValues.slug = 'test-beer'
  fieldValues.name = 'Test Beer'
  generateCanRenders.mockReset()
  generateCanRenders.mockImplementation(async () => ({
    still: new Blob(['still'], { type: 'image/webp' }),
    sprite: new Blob(['sprite'], { type: 'image/webp' }),
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('LabelTextureGenerator', () => {
  it('applies all four generated files once every upload has succeeded', async () => {
    stubUploads()
    startGeneration()

    await waitFor(() => expect(setters.labelVideo).toHaveBeenCalled())
    for (const setter of allSetters()) expect(setter).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status').textContent).toContain('save the beer to keep them')
  })

  it('keeps the newer PDF when an earlier label finishes its master lookup after a tab switch', async () => {
    let answer!: () => void
    const uploads = stubUploads()
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (url.startsWith('/api/styles') || url.startsWith('/api/pricing-tiers')) {
        return { ok: true, json: async () => ({ docs: [] }) }
      }
      if (url.startsWith('/api/label-masters')) {
        await new Promise<void>((resolve) => (answer = resolve))
        const master = { id: 'm1', masterId: 'lolev', url: '/lolev.master' }
        return { ok: true, json: async () => ({ docs: [master] }) }
      }
      if (url === '/lolev.master') return { ok: true, arrayBuffer: async () => new ArrayBuffer(1) }
      return uploads(url, init)
    })
    const details = render(createElement(LabelFill))
    const bytes = zipSync({ 'label.json': strToU8(JSON.stringify(fixture)) })
    const file = { name: 'amethyst.label', arrayBuffer: async () => bytes }
    fireEvent.change(details.container.querySelector('input[type="file"]')!, {
      target: { files: [file] },
    })
    await screen.findByText('Loading label masters…')
    details.unmount()
    const pdf = startGeneration()
    await waitFor(() => expect(setters.labelVideo).toHaveBeenCalledTimes(1))
    pdf.unmount()
    render(createElement(LabelFill))
    await act(async () => answer())

    expect(await screen.findByRole('button', { name: 'Render images' })).toBeTruthy()
    expect(generateCanRenders).toHaveBeenCalledTimes(1)
    expect(uploads).toHaveBeenCalledTimes(4)
    for (const setter of allSetters()) expect(setter).toHaveBeenCalledTimes(1)
  })

  it('applies none of them when a later upload fails', async () => {
    stubUploads('-can.webp')
    startGeneration()

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('413'))
    for (const setter of allSetters()) expect(setter).not.toHaveBeenCalled()
  })

  it('uploads nothing else when the sprite sheet, the likeliest 413, fails', async () => {
    const fetchMock = stubUploads('-can-sprite.webp')
    startGeneration()

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('413'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    for (const setter of allSetters()) expect(setter).not.toHaveBeenCalled()
  })

  it('stops without uploading when the editor leaves the tab mid-render', async () => {
    const fetchMock = stubUploads()
    let finishRender!: () => void
    generateCanRenders.mockImplementation(
      async (
        _base: unknown,
        _metal: unknown,
        onProgress?: (done: number, total: number) => void,
      ) => {
        await new Promise<void>((resolve) => {
          finishRender = resolve
        })
        onProgress?.(1, 72)
        return { still: new Blob(['still']), sprite: new Blob(['sprite']) }
      },
    )
    const view = startGeneration()

    await waitFor(() => expect(generateCanRenders).toHaveBeenCalled())
    view.unmount()
    finishRender()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(fetchMock).not.toHaveBeenCalled()
    for (const setter of allSetters()) expect(setter).not.toHaveBeenCalled()
  })

  it('still uploads and applies a render that finished after the tab was left', async () => {
    const fetchMock = stubUploads()
    let finishRender!: () => void
    // Held after its last frame (while the sprite sheet encodes), so no
    // per-frame progress callback runs once the tab has been left.
    generateCanRenders.mockImplementation(async () => {
      await new Promise<void>((resolve) => {
        finishRender = resolve
      })
      return { still: new Blob(['still']), sprite: new Blob(['sprite']) }
    })
    const view = startGeneration()

    await waitFor(() => expect(generateCanRenders).toHaveBeenCalled())
    view.unmount()
    finishRender()

    await waitFor(() => expect(setters.labelVideo).toHaveBeenCalled())
    expect(fetchMock).toHaveBeenCalledTimes(4)
    for (const setter of allSetters()) expect(setter).toHaveBeenCalledTimes(1)
  })

  it.each(['newer', 'older'])(
    'applies only the newer of two overlapping runs when the %s one finishes first',
    async (firstToFinish) => {
      // Each run's first upload, its sprite sheet, waits to be released, so run A
      // is still uploading when the editor leaves the tab, comes back and runs B.
      const releaseSprite: Array<() => void> = []
      let next = 0
      vi.stubGlobal(
        'fetch',
        vi.fn(async (_url: string, init: RequestInit) => {
          const id = `media-${++next}`
          const file = (init.body as FormData).get('file') as File
          if (file.name.includes('-can-sprite')) {
            await new Promise<void>((resolve) => releaseSprite.push(resolve))
          }
          return { ok: true, json: async () => ({ doc: { id } }) }
        }),
      )

      const runA = startGeneration()
      await waitFor(() => expect(releaseSprite).toHaveLength(1))
      runA.unmount()
      startGeneration()
      await waitFor(() => expect(releaseSprite).toHaveLength(2))
      const [releaseA, releaseB] = releaseSprite
      const finishOrder = firstToFinish === 'newer' ? [releaseB, releaseA] : [releaseA, releaseB]
      for (const release of finishOrder) {
        await act(async () => {
          release()
          await new Promise((resolve) => setTimeout(resolve, 0))
        })
      }

      for (const setter of allSetters()) expect(setter).toHaveBeenCalledTimes(1)
      expect(setters.labelVideo).toHaveBeenCalledWith('media-2') // run B's sprite sheet
    },
  )
})

describe('useGenerateLabelFiles, superseded by a newer LabelFill run', () => {
  const textures = async () => ({
    baseCanvas: {} as HTMLCanvasElement,
    metalnessCanvas: {} as HTMLCanvasElement,
  })
  const generate = () => renderHook(() => useGenerateLabelFiles()).result.current

  it('applies nothing when superseded while uploading', async () => {
    let releaseSprite!: () => void
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        const file = (init.body as FormData).get('file') as File
        if (file.name.includes('-can-sprite')) {
          await new Promise<void>((resolve) => (releaseSprite = resolve))
        }
        return { ok: true, json: async () => ({ doc: { id: 'media' } }) }
      }),
    )
    let newer = false
    const run = generate()(textures, {
      onProgress: () => {},
      tabLeft: () => false,
      superseded: () => newer,
    })
    await waitFor(() => expect(releaseSprite).toBeTypeOf('function'))
    newer = true
    releaseSprite()

    await expect(run).resolves.toBe(false)
    for (const setter of allSetters()) expect(setter).not.toHaveBeenCalled()
  })

  it('stops a run still rendering once another run for the beer has started', async () => {
    // Either tool can start the newer run (the PDF tool here has no say in
    // LabelFill's `superseded`), so the shared latest-run claim stops the older one.
    const fetchMock = stubUploads()
    const run = generate()(
      async () => {
        void generate()(textures, { onProgress: () => {}, tabLeft: () => false })
        return textures()
      },
      { onProgress: () => {}, tabLeft: () => false },
    )

    await expect(run).rejects.toThrow('a newer one started')
    await waitFor(() => expect(setters.labelVideo).toHaveBeenCalledTimes(1))
    expect(fetchMock).toHaveBeenCalledTimes(4) // the newer run's four files only
  })

  it("names the files after the beer's slug, else its name", async () => {
    const names = (fetchMock: ReturnType<typeof stubUploads>) =>
      fetchMock.mock.calls.map(([, init]) => ((init.body as FormData).get('file') as File).name)
    const options = { onProgress: () => {}, tabLeft: () => false }

    let fetchMock = stubUploads()
    await generate()(textures, options)
    expect(names(fetchMock)).toContain('test-beer-can-sprite.webp')

    // A new beer has no slug until it is saved.
    fieldValues.slug = undefined
    fieldValues.name = 'Amethyst Ale'
    fetchMock = stubUploads()
    await generate()(textures, options)
    expect(names(fetchMock)).toEqual(
      expect.arrayContaining(['amethyst-ale-can-sprite.webp', 'amethyst-ale-can.webp']),
    )
  })

  it('names the files after a name filled since the run function was made', async () => {
    // LabelFill fills the name, then starts the run from an earlier render's closure.
    fieldValues.slug = undefined
    fieldValues.name = undefined
    const hook = renderHook(() => useGenerateLabelFiles())
    const earlier = hook.result.current
    fieldValues.name = 'Amethyst'
    hook.rerender()
    const fetchMock = stubUploads()

    await earlier(textures, { onProgress: () => {}, tabLeft: () => false })

    const names = fetchMock.mock.calls.map(
      ([, init]) => ((init.body as FormData).get('file') as File).name,
    )
    expect(names).toContain('amethyst-can-sprite.webp')
  })

  it('stops before rendering or uploading when superseded while the textures are made', async () => {
    const fetchMock = stubUploads()
    generateCanRenders.mockImplementation(
      async (_b: unknown, _m: unknown, onProgress?: (done: number, total: number) => void) => {
        onProgress?.(1, 72)
        return { still: new Blob(['still']), sprite: new Blob(['sprite']) }
      },
    )
    let newer = false
    const run = generate()(
      async () => {
        newer = true // a newer pick arrives while the textures are made
        return textures()
      },
      { onProgress: () => {}, tabLeft: () => false, superseded: () => newer },
    )

    await expect(run).rejects.toThrow('a newer one started')
    expect(fetchMock).not.toHaveBeenCalled()
    for (const setter of allSetters()) expect(setter).not.toHaveBeenCalled()
  })
})
