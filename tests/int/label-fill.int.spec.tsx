/**
 * LabelFill, the beer editor's "Fill from label" field: picking a Label Lab
 * `.label` file sets the form's fields (never saves), lists what changed, and
 * reports a file that is not a label without touching the form. Then it renders
 * the label's images on an uploaded master: the master list, its preselection,
 * when the render starts (at once for a matching master, on "Render images"
 * otherwise), its error copy, the stale-run guards, and that a run and the
 * field's status outlive the tab (but not the form), are tested here with the
 * render and the upload step mocked (the pixels are checked by hand in the
 * browser).
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { strToU8, zipSync } from 'fflate'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fixture from './fixtures/amethyst-label.json'
import { amethystTier, masterTier } from './fixtures/pricing-tiers'

const setters = vi.hoisted(() => ({
  name: vi.fn(),
  abv: vi.fn(),
  style: vi.fn(),
  hops: vi.fn(),
  upc: vi.fn(),
  draftPrice: vi.fn(),
  fourPack: vi.fn(),
  glass: vi.fn(),
}))
/** What the form currently holds, by field path; a blank beer by default. */
const formValues = vi.hoisted(() => ({}) as Record<string, unknown>)
/** What `useDocumentInfo` reports; a viewer who can save by default. */
const docInfo = vi.hoisted(() => ({
  hasSavePermission: true as boolean | undefined,
  id: 'beer-a' as string | null,
  operation: 'update' as 'create' | 'update',
  docPermissions: { fields: {} as Record<string, true | { update?: boolean }> },
}))
/** The form the field sits in: Payload keeps one dispatch function per form. */
const form = vi.hoisted(() => ({ dispatch: () => {}, modified: true, disabled: false }))
const disabledFields = vi.hoisted(() => new Set<string>())
/** Payload's toasts, which report a run that ends while the field is unmounted. */
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }))
/** The image step's collaborators: the bundle-backed render and the shared upload step. */
const images = vi.hoisted(() => ({
  labelMasterIdOf: vi.fn(),
  renderLabelTextures: vi.fn(),
  generateLabelFiles: vi.fn(),
}))

vi.mock('@payloadcms/ui', () => ({
  Banner: ({ children, type }: { children: ReactNode; type?: string }) =>
    createElement('div', { role: 'status', 'data-type': type }, children),
  Button: ({ children, onClick }: { children: ReactNode; onClick?: () => void }) =>
    createElement('button', { onClick, type: 'button' }, children),
  Dropzone: ({ children }: { children: ReactNode }) => createElement('div', null, children),
  useAuth: () => ({ permissions: { collections: { 'pricing-tiers': { read: true } } } }),
  useDocumentInfo: () => docInfo,
  useForm: () => ({
    dispatchFields: form.dispatch,
    getField: (path: string) => ({ value: formValues[path] }),
    disabled: form.disabled,
  }),
  useFormModified: () => form.modified,
  useOperation: () => docInfo.operation,
  toast,
  FieldDescription: ({ description }: { description: string }) =>
    createElement('p', null, description),
  FieldLabel: ({ label, htmlFor }: { label: string; htmlFor?: string }) =>
    createElement('label', { htmlFor }, label),
  SelectInput: ({
    options,
    value,
    onChange,
    description,
  }: {
    options: Array<{ label: string; value: string }>
    value?: string
    onChange: (option: { label: string; value: string }) => void
    description?: string
  }) =>
    createElement(
      'div',
      null,
      createElement(
        'select',
        {
          'aria-label': 'Label master',
          value: value ?? '',
          onChange: (e: { target: { value: string } }) =>
            onChange(options.find((o) => o.value === e.target.value)!),
        },
        options.map((o) => createElement('option', { key: o.value, value: o.value }, o.label)),
      ),
      description && createElement('p', null, description),
    ),
  useField: ({ path }: { path: string }) => ({
    value: formValues[path],
    setValue: setters[path as keyof typeof setters],
    disabled: disabledFields.has(path),
  }),
}))

vi.mock('@/src/components/admin/label-plate-textures', () => ({
  labelMasterIdOf: images.labelMasterIdOf,
  renderLabelTextures: images.renderLabelTextures,
}))
vi.mock(import('@/src/components/admin/generate-label-files'), async (importOriginal) => ({
  ...(await importOriginal()),
  useGenerateLabelFiles: () => images.generateLabelFiles,
}))

import { LabelFill } from '@/src/components/admin/LabelFill'
import { UpcTier } from '@/src/components/admin/UpcTier'

/** Newest first, as the masters list is fetched. */
const MASTERS = [
  { id: 'm-anniv', name: 'Anniversary', masterId: 'anniversary', url: '/files/anniv.master' },
  { id: 'm-lolev', name: 'Lolev', masterId: 'lolev', url: '/files/lolev.master' },
]

const label = (bytes: Uint8Array) => {
  const file = new File([bytes as BlobPart], 'amethyst.label')
  Object.defineProperty(file, 'arrayBuffer', {
    value: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  })
  return file
}
/** The Amethyst label renamed `name`. */
const labelNamed = (name: string) =>
  label(
    zipSync({
      'label.json': strToU8(
        JSON.stringify({
          ...fixture,
          values: { ...fixture.values, name: [{ text: name }] },
        }),
      ),
    }),
  )
/** The Amethyst label with its style line replaced. */
const labelWithStyle = (style: string) =>
  label(
    zipSync({
      'label.json': strToU8(
        JSON.stringify({
          ...fixture,
          values: { ...fixture.values, styleLine: [{ text: style }] },
        }),
      ),
    }),
  )
/** The Amethyst label as Label Lab saves one whose barcode was never edited. */
const labelWithoutBarcode = () =>
  label(
    zipSync({
      'label.json': strToU8(
        JSON.stringify({ ...fixture, values: { ...fixture.values, barcode: undefined } }),
      ),
    }),
  )
/** A master file whose barcode layer defaults to Tier 6's UPC. */
const MASTER_FILE = zipSync({
  'master.json': strToU8(
    JSON.stringify({
      id: 'lolev',
      name: 'Lolev',
      layers: [{ id: 'barcode', kind: 'barcode', value: '850051366224' }],
    }),
  ),
})
const amethystFile = () => label(zipSync({ 'label.json': strToU8(JSON.stringify(fixture)) }))

/** Picks `file` in an already rendered field. */
function choose(view: ReturnType<typeof render>, file: File) {
  fireEvent.change(view.container.querySelector('input[type="file"]')!, {
    target: { files: [file] },
  })
}

function pick(file: File) {
  const view = render(createElement(LabelFill))
  choose(view, file)
  return view
}

/** The `type` of the banner holding the text matching `text`. */
const bannerType = (text: RegExp) =>
  screen.getByText(text).closest('[data-type]')?.getAttribute('data-type')

/** `fetch` stub answering the styles lookup with `docs`, the masters list
 *  with `masters` (none by default) and any master file with MASTER_FILE. */
const stubStyles = (
  docs: Array<{ id: string; name: string }>,
  masters: typeof MASTERS = [],
  tiers = [amethystTier, masterTier],
) => {
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    json: async () => {
      if (url.startsWith('/api/pricing-tiers')) {
        const upc = new URL(url, 'http://x').searchParams.get('where[upc][equals]')
        return { docs: tiers.filter((tier) => tier.upc === upc) }
      }
      return { docs: url.startsWith('/api/label-masters') ? masters : docs }
    },
    arrayBuffer: async () =>
      MASTER_FILE.buffer.slice(
        MASTER_FILE.byteOffset,
        MASTER_FILE.byteOffset + MASTER_FILE.byteLength,
      ),
  }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

beforeEach(() => {
  for (const key of Object.keys(formValues)) delete formValues[key]
  for (const [path, setter] of Object.entries(setters)) {
    setter.mockReset().mockImplementation((value: unknown) => {
      formValues[path] = value
    })
  }
  docInfo.hasSavePermission = true
  docInfo.id = 'beer-a'
  docInfo.operation = 'update'
  docInfo.docPermissions.fields = Object.fromEntries(
    Object.keys(setters).map((path) => [path, true]),
  )
  disabledFields.clear()
  form.disabled = false
  form.dispatch = () => {} // a new form per test
  form.modified = true // a fill changes the form
  toast.error.mockClear()
  toast.success.mockClear()
  images.labelMasterIdOf.mockReset().mockResolvedValue('lolev')
  images.renderLabelTextures.mockReset().mockResolvedValue({ baseCanvas: {}, metalnessCanvas: {} })
  // The upload step makes the textures and reports them applied.
  images.generateLabelFiles.mockReset().mockImplementation(async (make: () => Promise<unknown>) => {
    await make()
    return true
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('LabelFill', () => {
  it('fills the form from a label and lists the changes', async () => {
    const fetchMock = stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }])
    pick(amethystFile())

    await waitFor(() => expect(setters.fourPack).toHaveBeenCalledWith(27))
    expect(setters.style).toHaveBeenCalledWith('style-uha')
    expect(setters.glass).toHaveBeenCalledWith('uha')
    expect(setters.name).toHaveBeenCalledWith('Amethyst')
    expect(setters.upc).toHaveBeenCalledWith('860009737655')
    expect(setters.hops).toHaveBeenCalledWith(expect.stringContaining('Freestyle Riwaka'))
    expect(screen.getByText(/4-pack/).textContent).toContain('$27')
    expect(bannerType(/Not saved yet/)).toBe('success')
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toContain('Not saved yet')
    expect(screen.getByText(/Not saved yet/)).toBeTruthy()
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('/api/styles')
    expect(url).toContain(encodeURIComponent('Ultra Hopped Ale'))
    expect(init.credentials).toBe('include')
  })

  it('keeps edits made while looking up styles and does not apply a stale tier', async () => {
    let finish!: () => void
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.startsWith('/api/styles')) await new Promise<void>((resolve) => (finish = resolve))
      return {
        ok: true,
        json: async () => ({ docs: url.startsWith('/api/pricing-tiers') ? [amethystTier] : [] }),
      }
    })
    formValues.name = 'Amethyst'
    const view = pick(amethystFile())
    await waitFor(() => expect(finish).toBeTypeOf('function'))
    formValues.name = 'My edit'
    formValues.upc = '850051366040'
    formValues.abv = 9
    view.rerender(createElement(LabelFill))
    await act(async () => finish())

    expect(setters.hops).toHaveBeenCalled()
    for (const path of ['name', 'abv', 'upc', 'glass', 'draftPrice', 'fourPack'] as const) {
      expect(setters[path]).not.toHaveBeenCalled()
    }
    expect(screen.getByText(/Name left unchanged/)).toBeTruthy()
    expect(screen.getByText(/You edited the UPC/)).toBeTruthy()
    expect(screen.queryByText(/already matches/)).toBeNull()
  })

  it.each(['collab-left', 'collab-center'])(
    'rejects %s art before filling any fields',
    async (slot) => {
      const fetchMock = stubStyles([], MASTERS)
      const archive = zipSync({
        'label.json': strToU8(JSON.stringify(fixture)),
        [`${slot}/logo.svg`]: strToU8('<svg/>'),
      })
      pick(label(archive))
      expect((await screen.findByRole('alert')).textContent).toContain('Open and save this label')
      for (const setter of Object.values(setters)) expect(setter).not.toHaveBeenCalled()
      expect(fetchMock).not.toHaveBeenCalled()
      expect(images.generateLabelFiles).not.toHaveBeenCalled()
    },
  )

  it('uses edited catalog prices rather than historical defaults in the fill and its change list', async () => {
    const tier = { ...amethystTier, draftPrice: 12.5, fourPack: 35, glass: 'teku' as const }
    const fetchMock = stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], [], [tier])
    pick(amethystFile())

    await waitFor(() => expect(setters.fourPack).toHaveBeenCalledWith(35))
    expect(setters.draftPrice).toHaveBeenCalledWith(12.5)
    expect(setters.glass).toHaveBeenCalledWith('teku')
    expect(screen.getByText(/4-pack price/).textContent).toContain('$35')
    const call = fetchMock.mock.calls.find(([url]) => url.startsWith('/api/pricing-tiers'))
    expect(new URL(call![0], 'http://x').searchParams.get('where[upc][equals]')).toBe(
      amethystTier.upc,
    )
    const [, options] = call as unknown as [string, RequestInit]
    expect(options).toMatchObject({ credentials: 'include', cache: 'no-store' })
  })

  it('looks up a new custom tier using a normalized label UPC and preserves the label barcode', async () => {
    const tier = {
      ...amethystTier,
      id: 'tier-new',
      tier: 19,
      upc: '111111111111',
      draftPrice: 14,
      fourPack: 41,
      glass: 'teku' as const,
    }
    stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], [], [tier])
    pick(
      label(
        zipSync({
          'label.json': strToU8(
            JSON.stringify({
              ...fixture,
              values: { ...fixture.values, barcode: '1-11111 11111-1' },
            }),
          ),
        }),
      ),
    )

    await waitFor(() => expect(setters.fourPack).toHaveBeenCalledWith(41))
    expect(setters.draftPrice).toHaveBeenCalledWith(14)
    expect(setters.glass).toHaveBeenCalledWith('teku')
    expect(setters.upc).toHaveBeenCalledWith('1-11111 11111-1')
  })

  it.each([false, true])(
    'keeps protected prices with inherited barcode %s and still fills glass',
    async (inherit) => {
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], inherit ? MASTERS : [])
      Object.assign(formValues, {
        draftPrice: 5,
        fourPack: 12,
        glass: 'pint',
        overrideTierPricing: true,
      })
      pick(inherit ? labelWithoutBarcode() : amethystFile())

      await waitFor(() => expect(setters.glass).toHaveBeenCalledWith('uha'))
      expect(setters.draftPrice).not.toHaveBeenCalled()
      expect(setters.fourPack).not.toHaveBeenCalled()
      expect(formValues.draftPrice).toBe(5)
      expect(formValues.fourPack).toBe(12)
      expect(screen.getByText(/Keep custom prices is on/)).toBeTruthy()
      expect(screen.queryByText(/Draft price:/)).toBeNull()
      expect(screen.queryByText(/4-pack price:/)).toBeNull()
    },
  )

  it('keeps manual field edits and newly protected prices during the catalog lookup', async () => {
    const { promise, resolve } = Promise.withResolvers<unknown>()
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith('/api/pricing-tiers')) return promise
      return { ok: true, json: async () => ({ docs: [] }) }
    })
    vi.stubGlobal('fetch', fetchMock)
    const view = pick(amethystFile())
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => url.startsWith('/api/pricing-tiers'))).toBe(true),
    )
    Object.assign(formValues, {
      name: 'My name',
      glass: 'teku',
      draftPrice: 5,
      fourPack: 12,
      overrideTierPricing: true,
    })
    view.rerender(createElement(LabelFill))
    await act(async () => resolve({ ok: true, json: async () => ({ docs: [amethystTier] }) }))

    expect(setters.upc).toHaveBeenCalledWith(amethystTier.upc)
    expect(setters.name).not.toHaveBeenCalled()
    expect(setters.glass).not.toHaveBeenCalled()
    expect(setters.draftPrice).not.toHaveBeenCalled()
    expect(setters.fourPack).not.toHaveBeenCalled()
    expect(screen.getByText(/Name left unchanged because you edited/)).toBeTruthy()
    expect(screen.getByText(/Glass left unchanged because you edited/)).toBeTruthy()
    expect(screen.getByText(/Keep custom prices is on/)).toBeTruthy()
    expect(screen.queryByText(/Glass:/)).toBeNull()
  })

  it('does not let the UPC note reapply a price the label fill kept as a manual edit', async () => {
    const { promise, resolve } = Promise.withResolvers<unknown>()
    let firstTier = true
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith('/api/pricing-tiers')) {
        if (firstTier) {
          firstTier = false
          return promise
        }
        return { ok: true, json: async () => ({ docs: [amethystTier] }) }
      }
      return { ok: true, json: async () => ({ docs: [] }) }
    })
    vi.stubGlobal('fetch', fetchMock)
    const editor = () =>
      createElement('div', null, createElement(LabelFill), createElement(UpcTier, { path: 'upc' }))
    const view = render(editor())
    choose(view, amethystFile())
    await waitFor(() => expect(firstTier).toBe(false))
    formValues.draftPrice = 16
    view.rerender(editor())
    await act(async () => resolve({ ok: true, json: async () => ({ docs: [amethystTier] }) }))
    await waitFor(() => expect(setters.upc).toHaveBeenCalledWith(amethystTier.upc))

    view.rerender(editor())
    await screen.findByText(/Tier 7 · Dart frogs/)
    expect(formValues.draftPrice).toBe(16)
    expect(setters.draftPrice).not.toHaveBeenCalled()
    expect(setters.fourPack).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/Draft price left unchanged because you edited/)).toBeTruthy()
  })

  it('drops an older label fill when its catalog request finishes after a newer pick', async () => {
    const { promise, resolve } = Promise.withResolvers<unknown>()
    let tierCalls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/api/pricing-tiers')) {
          if (++tierCalls === 1) return promise
          return { ok: true, json: async () => ({ docs: [{ ...amethystTier, fourPack: 38 }] }) }
        }
        return { ok: true, json: async () => ({ docs: [] }) }
      }),
    )
    const view = pick(labelNamed('Alpha'))
    await waitFor(() => expect(tierCalls).toBe(1))
    choose(view, labelNamed('Bravo'))
    await waitFor(() => expect(setters.fourPack).toHaveBeenCalledWith(38))
    await act(async () => resolve({ ok: true, json: async () => ({ docs: [amethystTier] }) }))

    expect(setters.name).toHaveBeenCalledTimes(1)
    expect(setters.name).toHaveBeenCalledWith('Bravo')
    expect(setters.fourPack).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/4-pack price/).textContent).toContain('$38')
  })

  it('keeps an individually edited price while applying other tier values', async () => {
    const { promise, resolve } = Promise.withResolvers<unknown>()
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/api/pricing-tiers')) return promise
        return { ok: true, json: async () => ({ docs: [] }) }
      }),
    )
    const view = pick(amethystFile())
    await act(async () => {
      await Promise.resolve()
    })
    formValues.draftPrice = 16
    view.rerender(createElement(LabelFill))
    await act(async () => resolve({ ok: true, json: async () => ({ docs: [amethystTier] }) }))

    await waitFor(() => expect(setters.fourPack).toHaveBeenCalledWith(27))
    expect(setters.draftPrice).not.toHaveBeenCalled()
    expect(setters.glass).toHaveBeenCalledWith('uha')
    expect(screen.getByText(/Draft price left unchanged because you edited/)).toBeTruthy()
    expect(screen.queryByText(/Draft price:/)).toBeNull()
  })

  it('keeps prices and glass on a catalog failure while filling the remaining label details', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/api/pricing-tiers')) return { ok: false, status: 503 }
        return { ok: true, json: async () => ({ docs: [] }) }
      }),
    )
    Object.assign(formValues, { draftPrice: 5, fourPack: 12, glass: 'pint' })
    pick(amethystFile())

    await waitFor(() => expect(setters.name).toHaveBeenCalledWith('Amethyst'))
    expect(setters.upc).toHaveBeenCalledWith(amethystTier.upc)
    expect(setters.draftPrice).not.toHaveBeenCalled()
    expect(setters.fourPack).not.toHaveBeenCalled()
    expect(setters.glass).not.toHaveBeenCalled()
    expect(screen.getByText(/Couldn't look up the price tier/)).toBeTruthy()
    expect(screen.queryByText(/matches no price tier/)).toBeNull()
  })

  it('reports an unmatched UPC separately from a failed catalog lookup', async () => {
    stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], [], [])
    pick(amethystFile())

    await waitFor(() => expect(setters.name).toHaveBeenCalledWith('Amethyst'))
    expect(setters.draftPrice).not.toHaveBeenCalled()
    expect(setters.fourPack).not.toHaveBeenCalled()
    expect(setters.glass).not.toHaveBeenCalled()
    expect(screen.getByText(/matches no price tier/)).toBeTruthy()
    expect(screen.queryByText(/Couldn't look up the price tier/)).toBeNull()
  })

  it('keeps dependent fields when the UPC control is not editable', async () => {
    stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }])
    disabledFields.add('upc')
    formValues.upc = '111111111111'
    pick(amethystFile())

    await waitFor(() => expect(setters.name).toHaveBeenCalledWith('Amethyst'))
    expect(setters.upc).not.toHaveBeenCalled()
    expect(setters.draftPrice).not.toHaveBeenCalled()
    expect(setters.fourPack).not.toHaveBeenCalled()
    expect(setters.glass).not.toHaveBeenCalled()
    expect(screen.getByText(/UPC left unchanged because its control is read-only/)).toBeTruthy()
  })

  it('respects target control access while partially filling the label', async () => {
    stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }])
    disabledFields.add('draftPrice')
    docInfo.docPermissions.fields.fourPack = { update: false }
    pick(amethystFile())

    await waitFor(() => expect(setters.glass).toHaveBeenCalledWith('uha'))
    expect(setters.draftPrice).not.toHaveBeenCalled()
    expect(setters.fourPack).not.toHaveBeenCalled()
    expect(
      screen.getByText(/Draft price left unchanged because its control is read-only/),
    ).toBeTruthy()
    expect(
      screen.getByText(/4-pack price left unchanged because its control is read-only/),
    ).toBeTruthy()
  })

  it('drops a fill if save permission is revoked while the catalog lookup is pending', async () => {
    const { promise, resolve } = Promise.withResolvers<unknown>()
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/api/pricing-tiers')) return promise
        return { ok: true, json: async () => ({ docs: [] }) }
      }),
    )
    const view = pick(amethystFile())
    await act(async () => {
      await Promise.resolve()
    })
    docInfo.hasSavePermission = false
    view.rerender(createElement(LabelFill))
    await act(async () => resolve({ ok: true, json: async () => ({ docs: [amethystTier] }) }))

    for (const setter of Object.values(setters)) expect(setter).not.toHaveBeenCalled()
    expect(view.container.innerHTML).toBe('')
  })

  it('fills a new beer before it has a document ID', async () => {
    stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }])
    docInfo.id = null
    docInfo.operation = 'create'
    const view = render(createElement(LabelFill))
    choose(view, amethystFile())
    await waitFor(() => expect(setters.fourPack).toHaveBeenCalledWith(27))
    expect(setters.name).toHaveBeenCalledWith('Amethyst')
    expect(setters.draftPrice).toHaveBeenCalledWith(9)
  })

  it('does not offer label filling in native bulk edit', () => {
    docInfo.id = null
    const view = render(createElement(LabelFill))
    expect(view.container.innerHTML).toBe('')
  })

  it('shows what a changed field was before', async () => {
    stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }])
    formValues.draftPrice = 8
    pick(amethystFile())

    await waitFor(() => expect(setters.draftPrice).toHaveBeenCalledWith(9))
    expect(screen.getByText(/Draft price/).textContent).toContain('$8 → $9')
  })

  it('still fills the rest when the style lookup fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline')
      }),
    )
    pick(amethystFile())

    await waitFor(() => expect(setters.name).toHaveBeenCalledWith('Amethyst'))
    expect(setters.style).not.toHaveBeenCalled()
    expect(screen.getByText(/Couldn't look up the style "Ultra Hopped Ale"/).textContent).toContain(
      'so the style was not changed',
    )
    expect(screen.queryByText(/No style is named/)).toBeNull()
  })

  it('gives the same note when the style lookup answers with an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 500 })),
    )
    pick(amethystFile())

    await waitFor(() => expect(setters.name).toHaveBeenCalledWith('Amethyst'))
    expect(setters.style).not.toHaveBeenCalled()
    expect(screen.getByText(/Couldn't look up the style "Ultra Hopped Ale"/)).toBeTruthy()
    expect(screen.queryByText(/No style is named/)).toBeNull()
  })

  it('keeps the "no such style" note for a lookup that finds nothing', async () => {
    stubStyles([])
    pick(amethystFile())

    await waitFor(() => expect(setters.name).toHaveBeenCalledWith('Amethyst'))
    expect(screen.getByText(/No style is named "Ultra Hopped Ale"/)).toBeTruthy()
    expect(bannerType(/No style is named/)).toBe('default')
  })

  it('uses the info banner when the beer already matches the label', async () => {
    stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }])
    Object.assign(formValues, {
      name: 'Amethyst',
      abv: 9,
      style: 'style-uha',
      hops: 'Freestyle Riwaka, Eggers Nelson Sauvin, Freestyle NZ Cascade, Freestyle Southern Cross, Nectaron SubZero Hop Kief, Riwaka Cold-Pressed Hop Juice',
      upc: '860009737655',
      draftPrice: 9,
      fourPack: 27,
      glass: 'uha',
    })
    pick(amethystFile())

    await waitFor(() => expect(screen.getByText(/already matches/)).toBeTruthy())
    expect(bannerType(/already matches/)).toBe('default')
  })

  it('applies only the latest pick when an earlier one finishes last', async () => {
    let finishA!: () => void
    const styles = {
      ok: true,
      json: async () => ({ docs: [{ id: 'style-uha', name: 'Ultra Hopped Ale' }] }),
    }
    let calls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/api/label-masters'))
          return { ok: true, json: async () => ({ docs: [] }) }
        if (url.startsWith('/api/pricing-tiers'))
          return { ok: true, json: async () => ({ docs: [amethystTier] }) }
        // The first pick's styles lookup stays pending until released; the second answers at once.
        if (++calls === 1) await new Promise<void>((resolve) => (finishA = resolve))
        return styles
      }),
    )
    const view = pick(labelNamed('Alpha'))
    await waitFor(() => expect(finishA).toBeTypeOf('function'))
    choose(view, labelNamed('Bravo'))
    await waitFor(() => expect(setters.name).toHaveBeenCalledWith('Bravo'))

    finishA()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(setters.name).toHaveBeenCalledTimes(1)
    expect(setters.name).not.toHaveBeenCalledWith('Alpha')
    expect(setters.style).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/Name/).textContent).toContain('Bravo')
  })

  it('finds the exact style even when it is not first in the lookup results and differs in case', async () => {
    const fetchMock = stubStyles([
      { id: 'style-hazy', name: 'Hazy IPA' },
      { id: 'style-west', name: 'West Coast IPA' },
      { id: 'style-ipa', name: 'ipa' },
    ])
    pick(labelWithStyle('IPA'))

    await waitFor(() => expect(setters.style).toHaveBeenCalledWith('style-ipa'))
    const [url] = fetchMock.mock.calls[0] as unknown as [string]
    expect(new URL(url, 'http://x').searchParams.get('limit')).toBe('0')
  })

  it('renders nothing for a viewer who cannot save the beer', () => {
    docInfo.hasSavePermission = false
    const view = render(createElement(LabelFill))
    expect(view.container.innerHTML).toBe('')
  })

  it('shows an error and changes nothing for a file that is not a label', async () => {
    const fetchMock = stubStyles([])
    pick(label(strToU8('%PDF-1.7')))

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain("This isn't a Label Lab file"),
    )
    Object.values(setters).forEach((s) => expect(s).not.toHaveBeenCalled())
    expect(fetchMock).not.toHaveBeenCalled()
  })

  describe('label images', () => {
    it('says to upload a master first when there are none, and still fills the text', async () => {
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], [])
      pick(amethystFile())

      await waitFor(() => expect(screen.getByText('Upload a master first')).toBeTruthy())
      expect(setters.name).toHaveBeenCalledWith('Amethyst')
      expect(images.generateLabelFiles).not.toHaveBeenCalled()
      expect(screen.queryByLabelText('Label master')).toBeNull()
    })

    it('preselects the master the label names and renders on it', async () => {
      const fetchMock = stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      pick(amethystFile())

      await waitFor(() =>
        expect(
          screen.getByText(
            'Label texture, metallic map, beer image and menu sprite rendered with master Lolev',
          ),
        ).toBeTruthy(),
      )
      expect((screen.getByLabelText('Label master') as HTMLSelectElement).value).toBe('m-lolev')
      expect(screen.queryByRole('button', { name: 'Render images' })).toBeNull()
      expect(screen.getByText('Matches this label')).toBeTruthy()
      expect(screen.getAllByText(/Not saved yet/)).toHaveLength(1)
      const urls = fetchMock.mock.calls.map(([url]) => url as string)
      expect(urls).toContain('/api/label-masters?sort=-createdAt&depth=0&limit=0')
      expect(fetchMock).toHaveBeenCalledWith('/files/lolev.master', {
        credentials: 'include',
        cache: 'no-store',
      })
      expect(images.renderLabelTextures).toHaveBeenCalledTimes(1)
    })

    it('preselects the newest master when none matches and waits for "Render images"', async () => {
      images.labelMasterIdOf.mockResolvedValue('someone-else')
      const fetchMock = stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      pick(amethystFile())

      const button = await screen.findByRole('button', { name: 'Render images' })
      expect((screen.getByLabelText('Label master') as HTMLSelectElement).value).toBe('m-anniv')
      expect(screen.getByText('No master matches this label')).toBeTruthy()
      // Nothing fetched, rendered or uploaded until the click.
      const urls = () => fetchMock.mock.calls.map(([url]) => url as string)
      expect(urls()).not.toContain('/files/anniv.master')
      expect(images.generateLabelFiles).not.toHaveBeenCalled()

      fireEvent.click(button)

      await waitFor(() => expect(screen.getByText(/rendered with master Anniversary/)).toBeTruthy())
      expect(urls()).toContain('/files/anniv.master')
      expect(images.generateLabelFiles).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('button', { name: 'Render images' })).toBeNull()
    })

    it('only selects a master chosen before any render', async () => {
      images.labelMasterIdOf.mockResolvedValue('someone-else')
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      pick(amethystFile())
      await screen.findByRole('button', { name: 'Render images' })

      fireEvent.change(screen.getByLabelText('Label master'), { target: { value: 'm-lolev' } })

      expect((screen.getByLabelText('Label master') as HTMLSelectElement).value).toBe('m-lolev')
      expect(images.generateLabelFiles).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Render images' }))
      await waitFor(() => expect(screen.getByText(/rendered with master Lolev/)).toBeTruthy())
    })

    it('gives no master hint for a label that names no master', async () => {
      images.labelMasterIdOf.mockResolvedValue(undefined)
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      pick(amethystFile())

      await screen.findByRole('button', { name: 'Render images' })
      expect(screen.queryByText('No master matches this label')).toBeNull()
      expect(screen.queryByText('Matches this label')).toBeNull()
    })

    it('goes on after the tab is left and still applies the images', async () => {
      let release!: () => void
      const outcome: Array<{ tabLeft: boolean; applied: boolean }> = []
      images.generateLabelFiles.mockImplementation(
        async (make: () => Promise<unknown>, opts: { tabLeft: () => boolean }) => {
          await make()
          await new Promise<void>((resolve) => (release = resolve))
          outcome.push({ tabLeft: opts.tabLeft(), applied: true })
          return true
        },
      )
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      const view = pick(amethystFile())
      await waitFor(() => expect(release).toBeTypeOf('function'))

      view.unmount() // Payload unmounts the tab when the editor leaves it

      await act(async () => {
        release()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      expect(outcome).toEqual([{ tabLeft: false, applied: true }])
    })

    it('renders again when another master is chosen', async () => {
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      pick(amethystFile())
      await waitFor(() => expect(screen.getByText(/rendered with master Lolev/)).toBeTruthy())

      fireEvent.change(screen.getByLabelText('Label master'), { target: { value: 'm-anniv' } })

      await waitFor(() => expect(screen.getByText(/rendered with master Anniversary/)).toBeTruthy())
      expect(images.generateLabelFiles).toHaveBeenCalledTimes(2)
      expect(screen.queryByText(/rendered with master Lolev/)).toBeNull()
    })

    it('keeps the filled text when the render fails', async () => {
      images.renderLabelTextures.mockRejectedValue(
        new Error('Open and save this label in Label Lab first'),
      )
      images.generateLabelFiles.mockImplementation(async (make: () => Promise<unknown>) => {
        await make()
        return true
      })
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      pick(amethystFile())

      await waitFor(() =>
        expect(screen.getByRole('alert').textContent).toBe(
          'Open and save this label in Label Lab first',
        ),
      )
      expect(setters.name).toHaveBeenCalledWith('Amethyst')
      expect(screen.getByText(/Name/).textContent).toContain('Amethyst')
      expect(screen.queryByText(/rendered with master/)).toBeNull()
    })

    it('prefixes an unexpected render error', async () => {
      images.renderLabelTextures.mockRejectedValue(new Error('missing image asset "logo"'))
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      pick(amethystFile())

      await waitFor(() =>
        expect(screen.getByRole('alert').textContent).toBe(
          'Couldn\'t render this label: missing image asset "logo"',
        ),
      )
    })

    it('retries the same master after a failed render', async () => {
      images.generateLabelFiles
        .mockRejectedValueOnce(new Error('Media upload failed (413)'))
        .mockImplementation(async (make: () => Promise<unknown>) => {
          await make()
          return true
        })
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      pick(amethystFile())
      await waitFor(() => expect(screen.getByText('Media upload failed (413)')).toBeTruthy())

      fireEvent.change(screen.getByLabelText('Label master'), { target: { value: 'm-lolev' } })

      await waitFor(() => expect(screen.getByText(/rendered with master Lolev/)).toBeTruthy())
      expect(images.generateLabelFiles).toHaveBeenCalledTimes(2)
      expect(screen.queryByText('Media upload failed (413)')).toBeNull()
    })

    it('shows progress while the masters and the renderer load', async () => {
      let answerMasters!: () => void
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          if (url.startsWith('/api/label-masters')) {
            await new Promise<void>((resolve) => (answerMasters = resolve))
          }
          return { ok: true, json: async () => ({ docs: [] }) }
        }),
      )
      pick(amethystFile())

      await waitFor(() => expect(answerMasters).toBeTypeOf('function'))
      expect(screen.getByText('Loading label masters…')).toBeTruthy()
      await act(async () => answerMasters())
      await waitFor(() => expect(screen.getByText('Upload a master first')).toBeTruthy())
      expect(screen.queryByText('Loading label masters…')).toBeNull()
    })

    it('names the label it filled from', async () => {
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }])
      pick(amethystFile())

      await waitFor(() => expect(screen.getByText('Filled from amethyst.label')).toBeTruthy())
    })

    it("fills the UPC, prices and glass from the label's master when the label stores no barcode", async () => {
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      pick(labelWithoutBarcode())

      await waitFor(() => expect(setters.upc).toHaveBeenCalledWith('850051366224'))
      expect(setters.fourPack).toHaveBeenCalledWith(24)
      expect(setters.glass).toHaveBeenCalledWith('uha')
      expect(screen.queryByText('The label has no UPC')).toBeNull()
    })

    it("notes the missing UPC when the label's master is not uploaded", async () => {
      images.labelMasterIdOf.mockResolvedValue('someone-else')
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      pick(labelWithoutBarcode())

      await waitFor(() => expect(screen.getByText('The label has no UPC')).toBeTruthy())
      expect(setters.name).toHaveBeenCalledWith('Amethyst')
      expect(setters.upc).not.toHaveBeenCalled()
      expect(setters.fourPack).not.toHaveBeenCalled()
    })

    it('still fills the text when the master lookup for a missing UPC fails', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          if (url.startsWith('/api/label-masters')) return { ok: false, status: 500 }
          return { ok: true, json: async () => ({ docs: [] }) }
        }),
      )
      pick(labelWithoutBarcode())

      await waitFor(() => expect(setters.name).toHaveBeenCalledWith('Amethyst'))
      expect(screen.getByText('The label has no UPC')).toBeTruthy()
    })

    it('does not apply generated images after the editor loses save permission', async () => {
      const { promise, resolve } = Promise.withResolvers<void>()
      let superseded!: () => boolean
      images.generateLabelFiles.mockImplementation(
        async (make: () => Promise<unknown>, options: { superseded: () => boolean }) => {
          await make()
          superseded = options.superseded
          await promise
          return !superseded()
        },
      )
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      const view = pick(amethystFile())
      await waitFor(() => expect(superseded).toBeTypeOf('function'))
      docInfo.hasSavePermission = false
      view.rerender(createElement(LabelFill))
      expect(superseded()).toBe(true)
      await act(async () => resolve())
      docInfo.hasSavePermission = true
      view.rerender(createElement(LabelFill))

      expect(screen.queryByText(/rendered with master/)).toBeNull()
      expect(screen.getByRole('button', { name: 'Render images' })).toBeTruthy()
    })

    it('says to wait while the images render, and to save once they have', async () => {
      let release!: () => void
      images.generateLabelFiles.mockImplementation(async (make: () => Promise<unknown>) => {
        await make()
        await new Promise<void>((resolve) => (release = resolve))
        return true
      })
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      pick(amethystFile())

      await waitFor(() => expect(release).toBeTypeOf('function'))
      expect(
        screen.getByText('The images are still rendering. Wait for them before you save.'),
      ).toBeTruthy()
      expect(screen.queryByText(/Not saved yet/)).toBeNull()

      await act(async () => release())
      await waitFor(() => expect(screen.getByText(/Not saved yet/)).toBeTruthy())
      expect(screen.queryByText(/still rendering/)).toBeNull()
    })

    it('shows the same status when the editor comes back to the tab', async () => {
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      const view = pick(amethystFile())
      await waitFor(() => expect(screen.getByText(/rendered with master Lolev/)).toBeTruthy())

      view.unmount() // Payload unmounts the tab when the editor leaves it
      render(createElement(LabelFill))

      expect(screen.getByText(/rendered with master Lolev/)).toBeTruthy()
      expect(screen.getByText(/4-pack/).textContent).toContain('$27')
      expect(screen.getByText('Filled from amethyst.label')).toBeTruthy()
      expect((screen.getByLabelText('Label master') as HTMLSelectElement).value).toBe('m-lolev')
      // The label is still held, so another master renders it again.
      fireEvent.change(screen.getByLabelText('Label master'), { target: { value: 'm-anniv' } })
      await waitFor(() => expect(screen.getByText(/rendered with master Anniversary/)).toBeTruthy())
    })

    it('shows progress, then the outcome, of a run that ends while the tab is left', async () => {
      let release!: () => void
      images.generateLabelFiles.mockImplementation(async (make: () => Promise<unknown>) => {
        await make()
        await new Promise<void>((resolve) => (release = resolve))
        return true
      })
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      const view = pick(amethystFile())
      await waitFor(() => expect(release).toBeTypeOf('function'))

      view.unmount()
      await act(async () => {
        release()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })

      expect(toast.success).toHaveBeenCalledWith(
        'Label images rendered. Check them on the Label & images tab, then save.',
      )
      render(createElement(LabelFill))
      expect(screen.getByText(/rendered with master Lolev/)).toBeTruthy()
      expect(screen.queryByText(/still rendering/)).toBeNull()
    })

    it('reports a run that fails while the tab is left, there and back on the tab', async () => {
      let fail!: (err: Error) => void
      images.generateLabelFiles.mockImplementation(
        () => new Promise((_resolve, reject) => (fail = reject)),
      )
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      const view = pick(amethystFile())
      await waitFor(() => expect(fail).toBeTypeOf('function'))

      view.unmount()
      await act(async () => {
        fail(new Error('Media upload failed (413)'))
        await new Promise((resolve) => setTimeout(resolve, 0))
      })

      expect(toast.error).toHaveBeenCalledWith(
        "The label images weren't rendered: Media upload failed (413)",
      )
      render(createElement(LabelFill))
      expect(screen.getByRole('alert').textContent).toBe('Media upload failed (413)')
      expect(screen.queryByText(/rendered with master/)).toBeNull()
    })

    it('does not toast while the field is on screen', async () => {
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      pick(amethystFile())

      await waitFor(() => expect(screen.getByText(/rendered with master Lolev/)).toBeTruthy())
      expect(toast.success).not.toHaveBeenCalled()
      expect(toast.error).not.toHaveBeenCalled()
    })

    it('supersedes a run from before the tab was left when another label is picked', async () => {
      // Run A waits; the editor leaves, comes back and picks a label whose
      // master is not uploaded, so nothing renders for it. Run A must still
      // count as superseded, or its images would land on label B's beer.
      let supersededA!: () => boolean
      images.generateLabelFiles.mockImplementation(
        (_make: unknown, opts: { superseded: () => boolean }) => {
          supersededA = opts.superseded
          return new Promise(() => {})
        },
      )
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      const first = pick(labelNamed('Alpha'))
      await waitFor(() => expect(supersededA).toBeTypeOf('function'))
      expect(supersededA()).toBe(false)

      first.unmount()
      images.labelMasterIdOf.mockResolvedValue('someone-else')
      pick(labelNamed('Bravo'))

      await screen.findByRole('button', { name: 'Render images' })
      expect(supersededA()).toBe(true)
      expect(screen.getByText(/Name/).textContent).toContain('Bravo')
      expect(screen.queryByText(/Rendering/)).toBeNull()
    })

    it('toasts when its own form is gone, as after the first save of a new beer', async () => {
      let release!: () => void
      images.generateLabelFiles.mockImplementation(async (make: () => Promise<unknown>) => {
        await make()
        await new Promise<void>((resolve) => (release = resolve))
        return true
      })
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      const view = pick(amethystFile())
      await waitFor(() => expect(release).toBeTypeOf('function'))

      // The save redirects to the new beer's page: a new form, with its own field on screen.
      view.unmount()
      form.dispatch = () => {}
      render(createElement(LabelFill))
      await act(async () => {
        release()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })

      expect(toast.success).toHaveBeenCalledTimes(1)
      expect(screen.queryByText(/rendered with master/)).toBeNull()
    })

    it('drops the save prompt once the form is saved', async () => {
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      const view = pick(amethystFile())
      await waitFor(() => expect(screen.getByText(/Not saved yet/)).toBeTruthy())

      form.modified = false // the editor saved the beer
      view.rerender(createElement(LabelFill))

      expect(screen.queryByText(/Not saved yet/)).toBeNull()
      expect(screen.getByText(/rendered with master Lolev/)).toBeTruthy()
    })

    it("starts clean in another beer's form", async () => {
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      const view = pick(amethystFile())
      await waitFor(() => expect(screen.getByText(/rendered with master Lolev/)).toBeTruthy())

      view.unmount()
      form.dispatch = () => {} // the editor opened another beer (or a new one)
      render(createElement(LabelFill))

      expect(screen.queryByText(/rendered with master/)).toBeNull()
      expect(screen.queryByText(/Filled from/)).toBeNull()
      expect(screen.queryByLabelText('Label master')).toBeNull()
    })

    it("applies nothing from an earlier pick's render once a newer pick started", async () => {
      // The first render waits to be released; by then a second pick has
      // started, so the first run is superseded and must not report.
      let releaseFirst!: () => void
      const superseded: boolean[] = []
      images.generateLabelFiles.mockImplementation(
        async (make: () => Promise<unknown>, opts: { superseded: () => boolean }) => {
          await make()
          if (images.generateLabelFiles.mock.calls.length === 1) {
            await new Promise<void>((resolve) => (releaseFirst = resolve))
          }
          superseded.push(opts.superseded())
          return !opts.superseded()
        },
      )
      images.labelMasterIdOf.mockResolvedValueOnce('lolev').mockResolvedValue('anniversary')
      stubStyles([{ id: 'style-uha', name: 'Ultra Hopped Ale' }], MASTERS)
      const view = pick(labelNamed('Alpha'))
      await waitFor(() => expect(releaseFirst).toBeTypeOf('function'))
      choose(view, labelNamed('Bravo'))
      await waitFor(() => expect(screen.getByText(/rendered with master Anniversary/)).toBeTruthy())

      await act(async () => {
        releaseFirst()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })

      expect(superseded).toEqual([false, true])
      expect(screen.queryByText(/rendered with master Lolev/)).toBeNull()
      expect(screen.getByText(/rendered with master Anniversary/)).toBeTruthy()
    })
  })
})
