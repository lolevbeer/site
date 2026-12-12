/**
 * LabelFill, the beer editor's "Fill from label" field: picking a Label Lab
 * `.label` file sets the form's fields (never saves), lists what changed, and
 * reports a file that is not a label without touching the form.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { strToU8, zipSync } from 'fflate'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fixture from './fixtures/amethyst-label.json'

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

vi.mock('@payloadcms/ui', () => ({
  Banner: ({ children }: { children: ReactNode }) =>
    createElement('div', { role: 'status' }, children),
  FieldDescription: ({ description }: { description: string }) =>
    createElement('p', null, description),
  FieldLabel: ({ label, htmlFor }: { label: string; htmlFor?: string }) =>
    createElement('label', { htmlFor }, label),
  useField: ({ path }: { path: string }) => ({
    value: formValues[path],
    setValue: setters[path as keyof typeof setters],
  }),
}))

import { LabelFill } from '@/src/components/admin/LabelFill'

const label = (bytes: Uint8Array) => {
  const file = new File([bytes as BlobPart], 'amethyst.label')
  Object.defineProperty(file, 'arrayBuffer', {
    value: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  })
  return file
}
const amethystFile = () => label(zipSync({ 'label.json': strToU8(JSON.stringify(fixture)) }))

function pick(file: File) {
  const view = render(createElement(LabelFill))
  fireEvent.change(view.container.querySelector('input[type="file"]')!, {
    target: { files: [file] },
  })
  return view
}

/** `fetch` stub for the styles lookup. */
const stubStyles = (docs: Array<{ id: string; name: string }>) => {
  const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ docs }) }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

beforeEach(() => {
  for (const key of Object.keys(formValues)) delete formValues[key]
  for (const setter of Object.values(setters)) setter.mockClear()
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
    expect(screen.getByText(/4-pack/).textContent).toContain('$27')
    expect(screen.getByText(/Not saved yet/)).toBeTruthy()
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('/api/styles')
    expect(url).toContain(encodeURIComponent('Ultra Hopped Ale'))
    expect(init.credentials).toBe('include')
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
    expect(screen.getByText(/style was not changed/)).toBeTruthy()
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
})
