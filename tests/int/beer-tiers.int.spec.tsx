/** The editor reads the live Payload catalog as its signed-in user. */
import { act, cleanup, render, screen, waitFor, type RenderResult } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { normalizeUpc, tierLabel, type Tier } from '@/lib/beers/tiers'
import { UpcTier } from '@/src/components/admin/UpcTier'
import { invalidateTierAutofill, markLabelUpc } from '@/src/components/admin/pricing-tier-lookup'
import { amethystTier } from './fixtures/pricing-tiers'

type TierResponse = { ok: boolean; json: () => Promise<{ docs: Tier[] }> }

const editor = vi.hoisted(() => ({
  values: {} as Record<string, unknown>,
  setters: {} as Record<string, Mock>,
  disabledFields: new Set<string>(),
  missingFields: new Set<string>(),
  modified: false,
  canReadTiers: true,
  operation: 'update' as 'create' | 'update',
  initializing: false,
  disabled: false,
  dispatch: () => {},
  getField: (_path: string): { value: unknown } | undefined => undefined,
  doc: {
    id: 'beer-a' as string | null,
    hasSavePermission: true,
    docPermissions: { fields: {} as Record<string, true | { update?: boolean }> },
  },
}))

vi.mock('@payloadcms/ui', () => ({
  useAuth: () => ({
    permissions: { collections: { 'pricing-tiers': editor.canReadTiers ? { read: true } : {} } },
  }),
  useField: ({ path }: { path: string }) => ({
    value: editor.values[path],
    setValue: editor.setters[path],
    disabled: editor.disabledFields.has(path),
    formInitializing: editor.initializing,
  }),
  useForm: () => ({
    dispatchFields: editor.dispatch,
    getField: editor.getField,
    disabled: editor.disabled,
    initializing: editor.initializing,
  }),
  useFormModified: () => editor.modified,
  useOperation: () => editor.operation,
  useDocumentInfo: () => editor.doc,
}))

function respond(tier: Tier | null = amethystTier) {
  const fetchMock = vi.fn(async (): Promise<TierResponse> => ({
    ok: true,
    json: async () => ({ docs: tier ? [tier] : [] }),
  }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function edit(view: RenderResult, values: Record<string, unknown>) {
  Object.assign(editor.values, values)
  editor.modified = true
  view.rerender(<UpcTier path="upc" />)
}

beforeEach(() => {
  editor.values = {
    upc: '',
    draftPrice: 4,
    fourPack: 13,
    glass: 'pint',
    overrideTierPricing: false,
  }
  editor.setters = Object.fromEntries(
    ['draftPrice', 'fourPack', 'glass'].map((path) => [
      path,
      vi.fn((value: unknown) => {
        editor.values[path] = value
      }),
    ]),
  )
  editor.disabledFields.clear()
  editor.missingFields.clear()
  editor.modified = false
  editor.canReadTiers = true
  editor.operation = 'update'
  editor.initializing = false
  editor.disabled = false
  editor.dispatch = () => {}
  editor.getField = (path) =>
    editor.missingFields.has(path) ? undefined : { value: editor.values[path] }
  editor.doc.id = 'beer-a'
  editor.doc.hasSavePermission = true
  editor.doc.docPermissions.fields = { upc: true, draftPrice: true, fourPack: true, glass: true }
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('tier presentation', () => {
  it('normalizes UPC separators without accepting unrelated punctuation', () => {
    expect(normalizeUpc(' 8-60009 73765-5 ')).toBe('860009737655')
    expect(normalizeUpc('8.60009.73765.5')).toBe('8.60009.73765.5')
    expect(normalizeUpc(undefined)).toBe('')
    expect(normalizeUpc(null)).toBe('')
  })

  it('labels current catalog tiers with their optional series', () => {
    expect(tierLabel(amethystTier)).toBe('Tier 7 · Dart frogs & minerals')
    expect(tierLabel({ ...amethystTier, tier: 15, series: null })).toBe('Tier 15')
  })
})

describe('UpcTier', () => {
  it('does not request or display private tiers for beer readers without catalog access', () => {
    const fetchMock = respond()
    editor.canReadTiers = false
    editor.doc.hasSavePermission = false
    editor.values.upc = amethystTier.upc
    render(<UpcTier path="upc" />)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('shows live prices without changing a saved beer or an already-modified remounted tab', async () => {
    respond({ ...amethystTier, draftPrice: 12, fourPack: 31 })
    editor.values.upc = amethystTier.upc
    const first = render(<UpcTier path="upc" />)
    await screen.findByText(/\$12 draft · \$31 4-pack/)
    for (const setter of Object.values(editor.setters)) expect(setter).not.toHaveBeenCalled()
    first.unmount()
    editor.modified = true
    render(<UpcTier path="upc" />)
    await screen.findByText(/\$12 draft · \$31 4-pack/)
    for (const setter of Object.values(editor.setters)) expect(setter).not.toHaveBeenCalled()
  })

  it.each(['860009737655', '8 60009 73765 5', '8-60009-73765-5'])(
    'fills current catalog prices and glass after the editor enters %s',
    async (upc) => {
      const fetchMock = respond({ ...amethystTier, draftPrice: 10.5, fourPack: 32, glass: 'teku' })
      const view = render(<UpcTier path="upc" />)
      edit(view, { upc })
      await waitFor(() => expect(editor.setters.fourPack).toHaveBeenCalledWith(32))
      expect(editor.setters.draftPrice).toHaveBeenCalledWith(10.5)
      expect(editor.setters.glass).toHaveBeenCalledWith('teku')
      const [url, options] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
      expect(new URL(url, 'http://x').searchParams.get('where[upc][equals]')).toBe('860009737655')
      expect(options).toMatchObject({ credentials: 'include', cache: 'no-store' })
      expect(editor.values.upc).toBe(upc)
    },
  )

  it('matches a newly created custom tier and observes price changes on the next edit', async () => {
    const custom = {
      ...amethystTier,
      id: 'custom',
      tier: 15,
      upc: '111111111111',
      draftPrice: 12,
      fourPack: 36,
    }
    const fetchMock = respond(custom)
    const view = render(<UpcTier path="upc" />)
    edit(view, { upc: custom.upc })
    await waitFor(() => expect(editor.setters.fourPack).toHaveBeenLastCalledWith(36))
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ docs: [{ ...custom, draftPrice: 13, fourPack: 39 }] }),
    })
    edit(view, { upc: '' })
    edit(view, { upc: custom.upc })
    await waitFor(() => expect(editor.setters.fourPack).toHaveBeenLastCalledWith(39))
    expect(editor.setters.draftPrice).toHaveBeenLastCalledWith(13)
    expect(screen.getByRole('status').textContent).toContain('Tier 15')
  })

  it('fills a create form whose document ID is still null', async () => {
    respond()
    editor.doc.id = null
    editor.operation = 'create'
    const view = render(<UpcTier path="upc" />)
    edit(view, { upc: amethystTier.upc })
    await waitFor(() => expect(editor.setters.fourPack).toHaveBeenCalledWith(27))
    expect(editor.setters.draftPrice).toHaveBeenCalledWith(9)
    expect(editor.setters.glass).toHaveBeenCalledWith('uha')
  })

  it('does not request the catalog for incomplete or malformed UPCs', async () => {
    const fetchMock = respond()
    const view = render(<UpcTier path="upc" />)
    for (const upc of ['8', '86000973765', '8.60009.73765.5', '8600097376555']) {
      edit(view, { upc })
      await screen.findByText('No price tier uses this UPC')
    }
    expect(fetchMock).not.toHaveBeenCalled()
    for (const setter of Object.values(editor.setters)) expect(setter).not.toHaveBeenCalled()
  })

  it('lets a pending editor change finish across a tab remount without starting another fill', async () => {
    const { promise, resolve } = Promise.withResolvers<TierResponse>()
    const fetchMock = respond()
    fetchMock.mockImplementationOnce(() => promise)
    const first = render(<UpcTier path="upc" />)
    edit(first, { upc: amethystTier.upc })
    first.unmount()
    render(<UpcTier path="upc" />)
    await screen.findByText(/Tier 7/)
    for (const setter of Object.values(editor.setters)) expect(setter).not.toHaveBeenCalled()

    await act(async () => resolve({ ok: true, json: async () => ({ docs: [amethystTier] }) }))
    expect(editor.setters.draftPrice).toHaveBeenCalledWith(9)
    expect(editor.setters.fourPack).toHaveBeenCalledWith(27)
    expect(editor.setters.glass).toHaveBeenCalledWith('uha')
    expect(editor.setters.fourPack).toHaveBeenCalledTimes(1)
  })

  it('keeps both custom prices while glass follows the changed UPC', async () => {
    respond()
    const view = render(<UpcTier path="upc" />)
    edit(view, { upc: amethystTier.upc, overrideTierPricing: true })
    await waitFor(() => expect(editor.setters.glass).toHaveBeenCalledWith('uha'))
    expect(editor.setters.draftPrice).not.toHaveBeenCalled()
    expect(editor.setters.fourPack).not.toHaveBeenCalled()
  })

  it('keeps individual price and glass edits made while the lookup is pending', async () => {
    const { promise, resolve: finish } = Promise.withResolvers<unknown>()
    vi.stubGlobal(
      'fetch',
      vi.fn(() => promise),
    )
    const view = render(<UpcTier path="upc" />)
    edit(view, { upc: amethystTier.upc })
    edit(view, { draftPrice: 17, glass: 'teku' })
    await act(async () => finish({ ok: true, json: async () => ({ docs: [amethystTier] }) }))
    expect(editor.setters.draftPrice).not.toHaveBeenCalled()
    expect(editor.setters.glass).not.toHaveBeenCalled()
    expect(editor.setters.fourPack).toHaveBeenCalledWith(27)
  })

  it('honors price protection enabled while the lookup is pending', async () => {
    const { promise, resolve: finish } = Promise.withResolvers<unknown>()
    vi.stubGlobal(
      'fetch',
      vi.fn(() => promise),
    )
    const view = render(<UpcTier path="upc" />)
    edit(view, { upc: amethystTier.upc })
    edit(view, { overrideTierPricing: true })
    await act(async () => finish({ ok: true, json: async () => ({ docs: [amethystTier] }) }))
    expect(editor.setters.draftPrice).not.toHaveBeenCalled()
    expect(editor.setters.fourPack).not.toHaveBeenCalled()
    expect(editor.setters.glass).toHaveBeenCalledWith('uha')
  })

  it('ignores a stale response after a different UPC resolves first', async () => {
    const { promise, resolve: finish } = Promise.withResolvers<unknown>()
    const newer = { ...amethystTier, upc: '111111111111', draftPrice: 15, fourPack: 45 }
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockImplementationOnce(() => promise)
        .mockResolvedValue({ ok: true, json: async () => ({ docs: [newer] }) }),
    )
    const view = render(<UpcTier path="upc" />)
    edit(view, { upc: amethystTier.upc })
    edit(view, { upc: newer.upc })
    await waitFor(() => expect(editor.setters.fourPack).toHaveBeenCalledWith(45))
    await act(async () => finish({ ok: true, json: async () => ({ docs: [amethystTier] }) }))
    expect(editor.setters.fourPack).toHaveBeenCalledTimes(1)
    expect(editor.setters.draftPrice).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status').textContent).toContain('$45')
  })

  it('does not apply a pending automatic fill once a label pick owns the form', async () => {
    const { promise, resolve: finish } = Promise.withResolvers<unknown>()
    vi.stubGlobal(
      'fetch',
      vi.fn(() => promise),
    )
    const view = render(<UpcTier path="upc" />)
    edit(view, { upc: amethystTier.upc })
    invalidateTierAutofill(editor.dispatch)
    await act(async () => finish({ ok: true, json: async () => ({ docs: [amethystTier] }) }))
    for (const setter of Object.values(editor.setters)) expect(setter).not.toHaveBeenCalled()
  })

  it('displays a label-filled UPC without running a second automatic fill', async () => {
    respond()
    const view = render(<UpcTier path="upc" />)
    markLabelUpc(editor.dispatch, amethystTier.upc)
    edit(view, { upc: amethystTier.upc })
    await screen.findByText(/Tier 7/)
    for (const setter of Object.values(editor.setters)) expect(setter).not.toHaveBeenCalled()
  })

  it.each(['read-only', 'disabled', 'bulk', 'initializing'])(
    'never fills controls in a %s form',
    async (mode) => {
      respond()
      const view = render(<UpcTier path="upc" />)
      if (mode === 'read-only') editor.doc.hasSavePermission = false
      if (mode === 'disabled') editor.disabled = true
      if (mode === 'bulk') editor.doc.id = null
      if (mode === 'initializing') editor.initializing = true
      edit(view, { upc: amethystTier.upc })
      await screen.findByText(/Tier 7/)
      for (const setter of Object.values(editor.setters)) expect(setter).not.toHaveBeenCalled()
    },
  )

  it('does not write disabled, access-denied, or absent target controls', async () => {
    respond()
    editor.disabledFields.add('draftPrice')
    editor.doc.docPermissions.fields.fourPack = { update: false }
    editor.missingFields.add('glass')
    const view = render(<UpcTier path="upc" />)
    edit(view, { upc: amethystTier.upc })
    await screen.findByText(/Tier 7/)
    for (const setter of Object.values(editor.setters)) expect(setter).not.toHaveBeenCalled()
  })

  it('distinguishes unmatched UPCs, failed lookups, and blank UPCs without modifying controls', async () => {
    const fetchMock = respond(null)
    const view = render(<UpcTier path="upc" />)
    edit(view, { upc: '123' })
    await screen.findByText('No price tier uses this UPC')
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ docs: [] }) })
    edit(view, { upc: amethystTier.upc })
    await screen.findByText(/Couldn't load the price tier/)
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    edit(view, { upc: '111111111111' })
    await screen.findByText(/Couldn't load the price tier/)
    edit(view, { upc: '' })
    expect(view.container.innerHTML).toBe('')
    for (const setter of Object.values(editor.setters)) expect(setter).not.toHaveBeenCalled()
  })
})
