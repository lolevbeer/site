'use client'

/**
 * Admin field at the top of the beer editor's Details & pricing tab: "Fill from label".
 * The editor picks a Label Lab `.label` file; the field reads it (see
 * lib/beers/label-file), sets the beer form's name, ABV, style, hops, UPC and
 * the UPC's tier prices and glass, and lists what changed and what it could not
 * use. Styles and UPC tiers are matched through Payload's REST API as the
 * signed-in editor. Failed lookups leave their fields alone and still fill
 * the rest; Keep custom prices protects both prices, not glassware. A
 * label that stores no barcode prints its master's, so its UPC is read from
 * that master when it is uploaded.
 *
 * Then it renders the beer's label images from the same file: it lists the
 * uploaded Label Masters (newest first) and preselects the one the label names.
 * When one matches it renders at once: it draws the label on that master
 * (./label-plate-textures) and runs the PDF tool's upload step
 * (./generate-label-files), which uploads the texture, metallic map, beer
 * image and menu sprite sheet to Media and sets the beer's image fields. When
 * none matches it preselects the newest, says so, and waits for "Render
 * images" (nothing is uploaded until then); choosing a master before that only
 * selects it. Once a render has started, choosing another master renders
 * again, and choosing the same one retries a failed render. With no masters
 * the text still fills and the field says to upload one; a failed render or
 * upload shows its error and leaves the filled text in place.
 *
 * Nothing is saved: the editor reviews and saves the beer (the field says so
 * until they do), and while the images render it says to wait before saving
 * (a new beer saved early opens in a fresh form, which the run can no longer
 * reach). A newer pick or master choice supersedes an older one, which then
 * applies nothing.
 *
 * Payload unmounts inactive tabs. Status lives on the form so a run can
 * still set the image fields and show its status when the editor returns. A run
 * that ends while its form's field is off screen also says so in a toast.
 * Another beer's form, or a new one, starts clean. Renders nothing for a viewer who cannot
 * save the beer.
 */
import { useCallback, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import {
  Banner,
  Button,
  FieldDescription,
  SelectInput,
  toast,
  useDocumentInfo,
  useField,
  useForm,
  useFormModified,
  useOperation,
} from '@payloadcms/ui'
import {
  defaultMaster,
  planLabelFill,
  readLabelFile,
  readMasterFile,
  RESAVE_LABEL,
  type FieldChange,
  type FillPath,
} from '@/lib/beers/label-file'
import type { LabelMaster } from '@/src/payload-types'
import { reserveLabelRun, useGenerateLabelFiles } from './generate-label-files'
import { labelMasterIdOf, renderLabelTextures } from './label-plate-textures'
import { LabelFilePicker } from './LabelFilePicker'
import {
  canEditBeerField,
  findPricingTier,
  invalidateTierAutofill,
  markLabelUpc,
} from './pricing-tier-lookup'

type Style = { id: string; name: string }
type Master = Pick<LabelMaster, 'id' | 'name' | 'masterId' | 'url'>

/** What the field shows and holds for one form. */
interface FillState {
  /** Counts picks and master choices; one that is no longer the latest by the
   *  time its awaits finish applies nothing, so overlapping runs never mix. */
  pick: number
  /** The picked label's file name and bytes, so a master change can render it again. */
  fileName: string | null
  bytes: Uint8Array | null
  result: { changes: FieldChange[]; notes: string[] } | null
  error: string | null
  /** The image step: masters (null until loaded for the current label), the
   *  chosen master's doc id, the master the label names, progress, outcome. */
  masters: Master[] | null
  chosen: string | null
  labelMasterId: string | undefined
  progress: { pct: number; label: string } | null
  imageError: string | null
  renderedWith: string | null
  /** Whether a render has started for the current label: until then choosing
   *  a master only selects it. */
  started: boolean
}

const EMPTY: FillState = {
  pick: 0,
  fileName: null,
  bytes: null,
  result: null,
  error: null,
  masters: null,
  chosen: null,
  labelMasterId: undefined,
  progress: null,
  imageError: null,
  renderedWith: null,
  started: false,
}

// One state per form, keyed by the form's field dispatch (React keeps one per
// mounted form), so it survives a tab switch and is dropped with the form.
const states = new WeakMap<object, FillState>()
// Each form's mounted field. A form has none while the editor is on another
// tab, or once the form itself is gone (the first save of a new beer).
const listeners = new WeakMap<object, Set<() => void>>()

const stateOf = (form: object): FillState => states.get(form) ?? EMPTY

function update(form: object, part: Partial<FillState>): void {
  states.set(form, { ...stateOf(form), ...part })
  for (const listener of listeners.get(form) ?? []) listener()
}

function subscribe(form: object, listener: () => void): () => void {
  const mounted = listeners.get(form) ?? new Set()
  listeners.set(form, mounted)
  mounted.add(listener)
  return () => {
    mounted.delete(listener)
  }
}

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err))

/**
 * The style named `name` (case-insensitive), null when none matches, or
 * 'lookup-failed'. `like` matches substrings, so short names can have many
 * hits; `limit=0` (no limit) keeps the exact match from falling off the page.
 */
async function findStyle(name: string): Promise<Style | null | 'lookup-failed'> {
  try {
    const query = `where[name][like]=${encodeURIComponent(name)}&depth=0&limit=0`
    const res = await fetch(`/api/styles?${query}`, { credentials: 'include' })
    if (!res.ok) return 'lookup-failed'
    const { docs } = (await res.json()) as { docs: Style[] }
    return docs.find((s) => s.name.toLowerCase() === name.toLowerCase()) ?? null
  } catch {
    return 'lookup-failed'
  }
}

/** Every uploaded master, newest first, as the signed-in editor (`limit=0`:
 *  all of them, so the one a label names is never off the first page). */
async function fetchMasters(): Promise<Master[]> {
  const res = await fetch('/api/label-masters?sort=-createdAt&depth=0&limit=0', {
    credentials: 'include',
  })
  if (!res.ok) throw new Error(`Couldn't load the label masters (${res.status})`)
  return ((await res.json()) as { docs: Master[] }).docs
}

/** A master's `.master` file bytes, from Payload's access-checked file URL. */
async function fetchMasterFile(master: Master): Promise<Uint8Array> {
  const res = master.url
    ? await fetch(master.url, { credentials: 'include', cache: 'no-store' })
    : null
  if (!res?.ok) throw new Error(`Couldn't load the master ${masterName(master)}`)
  return new Uint8Array(await res.arrayBuffer())
}

const masterName = (m: Master) => m.name || m.masterId || m.id

interface MasterLookup {
  masters: Master[]
  named: string | undefined
  master: Master | null
  matched: Master | null
  file?: Promise<Uint8Array>
}

/** The default UPC and the artwork must come from the same master revision.
 * Share downloads within a pick, never between picks or manual retries. */
async function loadMasters(bytes: Uint8Array, inheritBarcode: boolean): Promise<MasterLookup> {
  const masters = await fetchMasters()
  const named = masters.length > 0 ? await labelMasterIdOf(bytes) : undefined
  const master = defaultMaster(masters, named)
  const matched = named && master?.masterId === named ? master : null
  const file = inheritBarcode && matched ? fetchMasterFile(matched) : undefined
  return { masters, named, master, matched, file }
}

/** The label's textures on `master`. A render error other than the re-save
 *  one is the bundle's developer message, so it gets a plain prefix. */
async function renderOn(bytes: Uint8Array, master: Master, file?: Promise<Uint8Array>) {
  const masterBytes = await (file ?? fetchMasterFile(master))
  try {
    return await renderLabelTextures(bytes, masterBytes)
  } catch (err) {
    const message = messageOf(err)
    throw new Error(message === RESAVE_LABEL ? message : `Couldn't render this label: ${message}`)
  }
}

export function LabelFill({ readOnly = false }: { readOnly?: boolean }) {
  const { hasSavePermission, id, docPermissions } = useDocumentInfo()
  const fields = {
    name: useField<string>({ path: 'name' }),
    abv: useField<number>({ path: 'abv' }),
    style: useField<string>({ path: 'style' }),
    hops: useField<string>({ path: 'hops' }),
    upc: useField<string>({ path: 'upc' }),
    draftPrice: useField<number>({ path: 'draftPrice' }),
    fourPack: useField<number>({ path: 'fourPack' }),
    glass: useField<string>({ path: 'glass' }),
  } satisfies Record<FillPath, unknown>
  const override = useField<boolean>({ path: 'overrideTierPricing' })
  const generateLabelFiles = useGenerateLabelFiles()
  // The form this field sits in. Runs keep the one they started in.
  const { dispatchFields: form, getField, disabled } = useForm()
  const operation = useOperation()
  const bulkEdit = id === null && operation === 'update'
  const locked = Boolean(readOnly || disabled || hasSavePermission === false || bulkEdit)
  const editor = { form, locked, fields, docPermissions, id, override: override.value }
  const latest = useRef(editor)
  useLayoutEffect(() => {
    latest.current = editor
  })
  const subscribeToForm = useCallback((listener: () => void) => subscribe(form, listener), [form])
  const state = useSyncExternalStore(
    subscribeToForm,
    () => stateOf(form),
    () => EMPTY,
  )
  // False once the beer is saved, when the fill is no longer waiting on a Save.
  const modified = useFormModified()
  const set = (part: Partial<FillState>) => update(form, part)
  const isLatest = (pick: number) => latest.current.form === form && stateOf(form).pick === pick
  /** Claims the next pick number, superseding whatever is still running. */
  const nextPick = (reset: Partial<FillState> = {}) => {
    const pick = stateOf(form).pick + 1
    set({ ...reset, pick })
    return pick
  }

  /** Renders `bytes` on `master` and applies the four image files, unless superseded. */
  const renderImages = async (
    pick: number,
    bytes: Uint8Array,
    master: Master,
    superseded = reserveLabelRun(form),
    masterFile?: Promise<Uint8Array>,
  ) => {
    const current = () => isLatest(pick) && !superseded() && !latest.current.locked
    // With this form's field off screen (another tab, or the form is gone),
    // a toast says how the run ended.
    const away = () => !listeners.get(form)?.size
    set({
      started: true,
      imageError: null,
      renderedWith: null,
      progress: { pct: 0, label: 'Rendering label…' },
    })
    try {
      const applied = await generateLabelFiles(() => renderOn(bytes, master, masterFile), {
        onProgress: (progress) => current() && set({ progress }),
        // Never: the run goes on, and applies, after the tab is left.
        tabLeft: () => false,
        superseded: () => !current(),
      })
      if (!applied || !current()) return
      set({ renderedWith: masterName(master) })
      if (away()) {
        toast.success('Label images rendered. Check them on the Label & images tab, then save.')
      }
    } catch (err) {
      if (!current()) return
      set({ imageError: messageOf(err) })
      if (away()) toast.error(`The label images weren't rendered: ${messageOf(err)}`)
    } finally {
      if (isLatest(pick)) set({ progress: null, started: !superseded() && !latest.current.locked })
    }
  }

  /** Loads the masters for a freshly filled label, preselects one, and
   *  renders on it if it is the master the label names. */
  const renderFromLabel = async (
    pick: number,
    bytes: Uint8Array,
    superseded: () => boolean,
    lookup: Promise<MasterLookup>,
  ) => {
    set({ progress: { pct: 0, label: 'Loading label masters…' } })
    try {
      const { masters, named, master, matched, file } = await lookup
      if (!isLatest(pick)) return
      set({ masters, labelMasterId: named, chosen: master?.id ?? null })
      if (superseded() || latest.current.locked || !matched) {
        set({ progress: null })
        return
      }
      await renderImages(pick, bytes, matched, superseded, file)
    } catch (err) {
      if (isLatest(pick)) set({ imageError: messageOf(err), progress: null })
    }
  }

  const onPick = async (file: File) => {
    if (latest.current.locked) return
    const before = Object.fromEntries(
      Object.keys(fields).map((path) => [path, getField(path)?.value]),
    )
    invalidateTierAutofill(form)
    const pick = nextPick({ ...EMPTY, fileName: file.name })
    const superseded = reserveLabelRun(form)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      let label = readLabelFile(bytes)
      // Only an omitted barcode needs the master before filling. A lookup error
      // belongs to the image step; it must not prevent the other fields filling.
      const lookup = label.inheritsBarcode ? loadMasters(bytes, true) : undefined
      const [style, upc, labelTier] = await Promise.all([
        label.style ? findStyle(label.style) : null,
        lookup
          ?.then(async ({ file }) => file && readMasterFile(await file).upc)
          .catch(() => undefined),
        findPricingTier(label.upc),
      ])
      if (upc) label = readLabelFile(bytes, upc)
      if (!isLatest(pick) || latest.current.locked) return
      const tier = upc ? await findPricingTier(upc) : labelTier
      if (!isLatest(pick) || latest.current.locked) return
      // Read again after every lookup: editors may keep typing or toggle
      // Keep custom prices while a request is in flight.
      const current = Object.fromEntries(
        Object.keys(fields).map((path) => [path, getField(path)?.value]),
      )
      const result = planLabelFill(
        label,
        current,
        style,
        tier,
        getField('overrideTierPricing')?.value === true || latest.current.override,
      )
      const changedUpc = current.upc !== before.upc && current.upc !== label.upc
      const canWriteUpc = canEditBeerField(
        latest.current.docPermissions,
        'upc',
        Boolean(latest.current.id),
      )
      const upcField = getField('upc')
      const blockedUpc =
        label.upc !== undefined &&
        current.upc !== label.upc &&
        (latest.current.fields.upc.disabled ||
          !canWriteUpc ||
          !upcField ||
          upcField.passesCondition === false)
      if (changedUpc) {
        result.notes.push(
          'You edited the UPC during the fill, so the UPC, prices and glassware were kept',
        )
      } else if (blockedUpc) {
        result.notes.push(
          'UPC left unchanged because its control is read-only; prices and glassware were kept',
        )
      }
      result.changes = result.changes.filter(({ path, label }) => {
        if ((changedUpc || blockedUpc) && ['upc', 'draftPrice', 'fourPack', 'glass'].includes(path))
          return false
        const canWrite = canEditBeerField(
          latest.current.docPermissions,
          path,
          Boolean(latest.current.id),
        )
        const field = getField(path)
        if (
          latest.current.fields[path].disabled ||
          !canWrite ||
          !field ||
          field.passesCondition === false
        ) {
          result.notes.push(`${label} left unchanged because its control is read-only`)
          return false
        }
        if (current[path] === before[path]) return true
        result.notes.push(`${label} left unchanged because you edited it during the fill`)
        return false
      })
      if (result.notes.length > 1) {
        result.notes = result.notes.filter((note) => note !== 'The beer already matches this label')
      }
      for (const change of result.changes) {
        if (change.path === 'upc') markLabelUpc(form, String(change.value))
        latest.current.fields[change.path].setValue(change.value)
      }
      set({ result, bytes })
      // Not awaited: the image step reports in the field on its own.
      void renderFromLabel(pick, bytes, superseded, lookup ?? loadMasters(bytes, false))
    } catch (err) {
      if (isLatest(pick)) set({ error: messageOf(err) })
    }
  }

  const onChooseMaster = (option: unknown) => {
    if (latest.current.locked) return
    const value = (Array.isArray(option) ? option[0] : option) as { value?: unknown } | null
    const master = state.masters?.find((m) => m.id === value?.value)
    if (!master || !state.bytes) return
    // Before any render, choosing only selects; "Render images" renders.
    if (!state.started) {
      set({ chosen: master.id })
      return
    }
    // The chosen master again only retries a render that failed.
    if (master.id === state.chosen && !state.imageError) return
    void renderImages(nextPick({ chosen: master.id }), state.bytes, master)
  }

  const onRender = () => {
    if (latest.current.locked) return
    const master = state.masters?.find((m) => m.id === state.chosen)
    if (master && state.bytes) void renderImages(nextPick(), state.bytes, master)
  }

  if (locked) return null

  const { result, masters, labelMasterId, progress } = state
  const chosenMaster = masters?.find((m) => m.id === state.chosen)
  // No hint for a label that names no master (v1/v2, which can't render anyway).
  let hint: string | undefined
  if (labelMasterId && chosenMaster?.masterId === labelMasterId) hint = 'Matches this label'
  else if (labelMasterId && !masters?.some((m) => m.masterId === labelMasterId)) {
    hint = 'No master matches this label'
  }
  const changed = (result?.changes.length ?? 0) > 0 || state.renderedWith !== null

  return (
    <div className="field-type beer-label-fill">
      {/* One line: the picker, the master and Render images (custom.scss). */}
      <div className="beer-label-fill__line">
        <LabelFilePicker
          label="Fill from label"
          accept=".label"
          buttonText="Select a .label file"
          onSelect={onPick}
        >
          <FieldDescription
            path="labelFill"
            description={
              result && state.fileName
                ? `Filled from ${state.fileName}`
                : 'Fills details and pricing. Images upload before you save.'
            }
          />
        </LabelFilePicker>
        {masters && masters.length > 0 && (
          <>
            <SelectInput
              path="labelFillMaster"
              name="labelFillMaster"
              label="Label master"
              options={masters.map((m) => ({ label: masterName(m), value: m.id }))}
              value={state.chosen ?? undefined}
              onChange={onChooseMaster}
              isClearable={false}
              description={hint}
            />
            {chosenMaster && !state.started && !progress && (
              <Button buttonStyle="secondary" size="large" onClick={onRender}>
                Render images
              </Button>
            )}
          </>
        )}
      </div>
      {state.error && (
        <div role="alert">
          <Banner type="danger">{state.error}</Banner>
        </div>
      )}
      {masters?.length === 0 && <Banner type="default">Upload a master first</Banner>}
      {progress && (
        <div>
          <progress value={progress.pct} max={100} style={{ width: '100%', display: 'block' }} />
          <small>{progress.label}</small>
        </div>
      )}
      {state.imageError && (
        <div role="alert">
          <Banner type="danger">{state.imageError}</Banner>
        </div>
      )}
      <div aria-live="polite">
        {result && (
          <Banner icon={false} type={changed && result.notes.length === 0 ? 'success' : 'default'}>
            <ul className="beer-label-fill__changes">
              {result.changes.map((c) => (
                <li key={c.path}>
                  {c.from ? `${c.label}: ${c.from} → ${c.to}` : `${c.label}: ${c.to}`}
                </li>
              ))}
              {state.renderedWith && (
                <li>
                  Label texture, metallic map, beer image and menu sprite rendered with master{' '}
                  {state.renderedWith}
                </li>
              )}
              {result.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
            {progress && <p>The images are still rendering. Wait for them before you save.</p>}
            {!progress && changed && modified && <p>Not saved yet: review, then Save.</p>}
          </Banner>
        )}
      </div>
    </div>
  )
}
