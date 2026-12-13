/**
 * LabelFill, the beer editor's "Fill from label" field: picking a Label Lab
 * `.label` file sets the form's fields (never saves), lists what changed, and
 * reports a file that is not a label without touching the form. Then it renders
 * the label's images on an uploaded master: the master list, its preselection,
 * when the render starts (at once for a matching master, on "Render images"
 * otherwise), its error copy, the stale-run guards, and that a run outlives
 * the tab, are tested here with the render and the upload step mocked (the
 * pixels are checked by hand in the browser).
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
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
/** What `useDocumentInfo` reports; a viewer who can save by default. */
const docInfo = vi.hoisted(() => ({ hasSavePermission: true as boolean | undefined }))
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
  useDocumentInfo: () => docInfo,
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
  }),
}))

vi.mock('@/src/components/admin/label-plate-textures', () => ({
  labelMasterIdOf: images.labelMasterIdOf,
  renderLabelTextures: images.renderLabelTextures,
}))
vi.mock('@/src/components/admin/generate-label-files', () => ({
  useGenerateLabelFiles: () => images.generateLabelFiles,
}))

import { LabelFill } from '@/src/components/admin/LabelFill'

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
 *  with `masters` (none by default) and any master file with a few bytes. */
const stubStyles = (docs: Array<{ id: string; name: string }>, masters: typeof MASTERS = []) => {
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    json: async () => ({ docs: url.startsWith('/api/label-masters') ? masters : docs }),
    arrayBuffer: async () => new ArrayBuffer(2),
  }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

beforeEach(() => {
  for (const key of Object.keys(formValues)) delete formValues[key]
  for (const setter of Object.values(setters)) setter.mockClear()
  docInfo.hasSavePermission = true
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
      expect(urls).toContain('/files/lolev.master')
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

      view.unmount() // Payload unmounts the Details tab when the editor leaves it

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
