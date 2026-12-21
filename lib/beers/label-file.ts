/**
 * Reads Label Lab files: a `.label` (a zip holding `label.json`) planning which
 * beer form fields filling from it would change, and a `.master` (a zip holding
 * `master.json`, or an old one that is the JSON itself) naming the master a
 * label is drawn on and the barcode it prints by default, and picks which
 * uploaded master to render a label on. Pure logic: the beer editor shows the
 * plan and applies the confirmed changes.
 */
import { strFromU8, unzipSync } from 'fflate'
import { capitalizeName, formatPrice } from '@/lib/utils/formatters'
import type { Glass, Tier } from './tiers'

export interface LabelValues {
  /** As typed when mixed case; in Title Case when typed all caps or all lowercase. */
  name?: string
  abv?: number
  /** The style's name, as the label prints it. */
  style?: string
  hops?: string
  upc?: string
  /** An omitted barcode inherits the master; a deliberately empty one does not. */
  inheritsBarcode?: boolean
  /** Things the reader could not use, for the editor to show. */
  notes: string[]
}

/** The beer form fields a label fill can set. */
export type FillPath =
  'name' | 'abv' | 'style' | 'hops' | 'upc' | 'draftPrice' | 'fourPack' | 'glass'

export interface FieldChange {
  path: FillPath
  label: string
  /** The current value as shown to the editor; empty when blank. */
  from: string
  /** The new value as shown to the editor. */
  to: string
  /** The value to put in the form field. */
  value: string | number
}

const NOT_A_LABEL = "This isn't a Label Lab file"
/** Also the render bundle's message for a label it can't draw (vendor/label-render). */
export const RESAVE_LABEL = 'Open and save this label in Label Lab first'
export const NOT_A_MASTER = "This isn't a Label Lab master"

const GLASS_LABELS: Record<Glass, string> = {
  pint: 'Pint',
  stein: 'Stein',
  teku: 'Teku',
  uha: 'UHA',
}

interface Run {
  text?: unknown
  header?: unknown
}

/** Largest JSON entry read from a Label Lab zip, so a crafted zip can't inflate into memory. */
const MAX_JSON_BYTES = 1_000_000

/** Whether `value` is a JSON object (not null, not an array). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

// Match Label Lab's legacy image slots, not directory entries or OS metadata.
const LEGACY_COLLAB = /^collab-(?:left|center)\/([^/]+)$/

/** Check the archive directory before a fill, even when there is no master to render on. */
function readZipJson(bytes: Uint8Array, entry: string): Record<string, unknown> | undefined {
  let hasLegacyArt = false
  let json: unknown
  try {
    const files = unzipSync(bytes, {
      filter: (f) => {
        if (entry === 'label.json') {
          const asset = LEGACY_COLLAB.exec(f.name)?.[1]
          if (asset && !/^(\.{1,2}|\.DS_Store|\._.*|thumbs\.db|desktop\.ini)$/i.test(asset)) {
            hasLegacyArt = true
          }
        }
        return f.name === entry && f.originalSize < MAX_JSON_BYTES
      },
    })
    json = JSON.parse(strFromU8(files[entry]))
  } catch {
    return undefined
  }
  if (hasLegacyArt) throw new Error(RESAVE_LABEL)
  return isRecord(json) ? json : undefined
}

/**
 * `label.json`'s `values` object. Throws the re-save error for a label older
 * than formatVersion 3 (v1 is a `config.json`, or a `label.json` with no
 * formatVersion or 1; v2 is formatVersion 2), whose values only Label Lab
 * converts, and the not-a-label error for anything else it can't read.
 */
function readValues(bytes: Uint8Array): Record<string, unknown> {
  const label = readZipJson(bytes, 'label.json')
  const preV3 = label
    ? [undefined, 1, 2].includes(label.formatVersion as number | undefined)
    : readZipJson(bytes, 'config.json') !== undefined
  if (preV3) throw new Error(RESAVE_LABEL)
  const values = label?.values
  if (isRecord(values)) return values
  throw new Error(NOT_A_LABEL)
}

/**
 * The JSON object in a master saved as plain JSON, as Label Lab wrote them
 * before it zipped them (it still opens these), or undefined for anything
 * else. Like Label Lab, skips a byte-order mark and leading whitespace an
 * editor may have added.
 */
function readPlainJson(bytes: Uint8Array): Record<string, unknown> | undefined {
  if (bytes.length >= MAX_JSON_BYTES) return undefined
  const text = strFromU8(bytes)
    .replace(/^\uFEFF/, '')
    .trimStart()
  if (!text.startsWith('{')) return undefined
  try {
    const json: unknown = JSON.parse(text)
    return isRecord(json) ? json : undefined
  } catch {
    return undefined
  }
}

/**
 * The id and name in a Label Lab `.master` file (a zip holding `master.json`,
 * or an old one that is the JSON itself), or throws the not-a-master error.
 * Labels name their master by this id. `upc` is the master's default barcode,
 * which a label that stores no barcode of its own prints.
 */
export function readMasterFile(bytes: Uint8Array): { id: string; name: string; upc?: string } {
  const master = readZipJson(bytes, 'master.json') ?? readPlainJson(bytes)
  const { id, name, layers } = master ?? {}
  if (typeof id !== 'string' || !id || typeof name !== 'string' || !name) {
    throw new Error(NOT_A_MASTER)
  }
  // ponytail: the base layer only. A master variant that changes the barcode is
  // not followed; resolve through the render bundle if a master ever has one.
  const barcode = (Array.isArray(layers) ? (layers as unknown[]) : []).find(
    (l): l is { value?: unknown; enabled?: unknown } =>
      isRecord(l) && l.id === 'barcode' && l.kind === 'barcode',
  )
  const upc =
    barcode?.enabled !== false && typeof barcode?.value === 'string'
      ? barcode.value.trim()
      : undefined
  return upc ? { id, name, upc } : { id, name }
}

/**
 * The master to render a label on: the one whose `masterId` the label names,
 * else the first (the list comes newest first), or null when there is none.
 */
export function defaultMaster<M extends { masterId?: string | null }>(
  masters: M[],
  labelMasterId: string | undefined,
): M | null {
  return masters.find((m) => labelMasterId && m.masterId === labelMasterId) ?? masters[0] ?? null
}

/**
 * `text` without Label Lab's inline markers, `**bold**` and `_white ink_`, by
 * the rule Label Lab prints with (its `parseRuns`): a marker with no closing
 * partner is literal, so `A_B` stays as typed.
 */
function withoutMarkers(text: string): string {
  const open = { '**': false, _: false }
  let out = ''
  for (let i = 0; i < text.length;) {
    const mark = (['**', '_'] as const).find((m) => text.startsWith(m, i))
    // A marker opens only if a partner follows; a closing one always counts.
    if (mark && (open[mark] || text.includes(mark, i + mark.length))) {
      open[mark] = !open[mark]
      i += mark.length
    } else {
      out += text[i++]
    }
  }
  return out
}

/** One run's text as the label prints it: markers dropped, trimmed; '' when it has none. */
function runText(run: Run | null | undefined): string {
  return typeof run?.text === 'string' ? withoutMarkers(run.text).trim() : ''
}

/** Label Lab treats a plain string in a text layer as a single run. */
function textOf(value: unknown): string | undefined {
  if (typeof value === 'string') return withoutMarkers(value).trim() || undefined
  if (!Array.isArray(value)) return undefined
  return (value as Run[]).map(runText).filter(Boolean).join(' ') || undefined
}

/**
 * A name typed all caps or all lowercase, in Title Case; a mixed-case name as
 * typed. The label prints the name in capitals whatever was typed, so only a
 * mixed-case name shows how its author wanted it written.
 */
function nameCase(name: string): string {
  // ponytail: capitalizeName splits on spaces only, so "DOUBLE-DRY IPA" becomes
  // "Double-dry Ipa". The editor sees the name in the change list and can fix it.
  const oneCase = name === name.toUpperCase() || name === name.toLowerCase()
  return oneCase ? capitalizeName(name) : name
}

/** The runs under the "HOPS" heading, up to the next heading, joined with commas. */
function readHops(description: unknown): string | undefined {
  if (!Array.isArray(description)) return undefined
  const runs = description as Run[]
  const start = runs.findIndex((r) => r?.header === true && runText(r).toUpperCase() === 'HOPS')
  if (start < 0) return undefined
  const hops: string[] = []
  for (const r of runs.slice(start + 1)) {
    if (r?.header === true) break
    const hop = runText(r)
    if (hop) hops.push(hop)
  }
  return hops.length ? hops.join(', ') : undefined
}

/**
 * Reads the values a beer cares about from a `.label` file's bytes. Label Lab
 * stores only the values edited on a label, so one that keeps its master's
 * barcode stores none: `masterUpc` (see `readMasterFile`) is the UPC it prints.
 */
export function readLabelFile(bytes: Uint8Array, masterUpc?: string): LabelValues {
  const values = readValues(bytes)
  const notes: string[] = []
  const result: LabelValues = { notes }

  const name = textOf(values.name)
  if (name) result.name = nameCase(name)
  else notes.push('The label has no name')

  const abvText = textOf(values.abv)
  if (!abvText) {
    notes.push('The label has no ABV')
  } else {
    const match = /^(?:ABV\s*:?\s*)?(\d+(?:\.\d+)?|\.\d+)\s*%?(?:\s*ABV)?$/i.exec(abvText)
    const abv = Number(match?.[1])
    if (!match) notes.push(`The label's ABV "${abvText}" is not a number`)
    else if (abv > 20) notes.push(`The label's ABV "${abvText}" exceeds 20%`)
    else result.abv = abv
  }

  result.style = textOf(values.styleLine)
  if (!result.style) notes.push('The label has no style')

  if (Object.hasOwn(values, 'barcode')) {
    if (typeof values.barcode === 'string') result.upc = values.barcode.trim() || undefined
  } else {
    result.upc = masterUpc
    if (!masterUpc) result.inheritsBarcode = true
  }
  if (!result.upc) notes.push('The label has no UPC')

  result.hops = readHops(values.description)
  if (!result.hops) notes.push('The label has no hops list')

  return result
}

/**
 * The form fields a fill from `label` would change on a beer whose current
 * values are `current`. Equal values are skipped. `style` is the style the
 * label's style line names (null when none does, 'lookup-failed' when the
 * lookup itself could not run). `tier` is the editor's live catalog lookup,
 * not a baked-in price table. Protected prices stay put; glass still follows
 * the matched UPC. Says the beer already matches only when the label gave a
 * value and nothing it gave was left unapplied.
 */
export function planLabelFill(
  label: LabelValues,
  current: Partial<Record<FillPath, unknown>>,
  style: { id: string; name: string } | null | 'lookup-failed',
  tier: Tier | null | 'lookup-failed',
  overrideTierPricing = false,
): { changes: FieldChange[]; notes: string[] } {
  const changes: FieldChange[] = []
  const notes = [...label.notes]
  // Set when a value the label gave could not be applied, which has its own note.
  let skipped = false

  const plan = (
    path: FillPath,
    fieldLabel: string,
    value: string | number | undefined,
    show: (v: string | number) => string = String,
  ) => {
    if (value === undefined) return
    const now = current[path]
    if (now != null && String(now) === String(value)) return
    changes.push({
      path,
      label: fieldLabel,
      from: now == null || now === '' ? '' : show(now as string | number),
      to: show(value),
      value,
    })
  }

  plan('name', 'Name', label.name)
  plan('abv', 'ABV', label.abv)

  if (label.style) {
    if (style && style !== 'lookup-failed') {
      if (current.style !== style.id) {
        changes.push({ path: 'style', label: 'Style', from: '', to: style.name, value: style.id })
      }
    } else {
      skipped = true
      notes.push(
        style === 'lookup-failed'
          ? `Couldn't look up the style "${label.style}", so the style was not changed`
          : `No style is named "${label.style}", so the style was not changed`,
      )
    }
  }

  plan('hops', 'Hops', label.hops)
  plan('upc', 'UPC', label.upc)

  if (label.upc) {
    if (tier && tier !== 'lookup-failed') {
      if (overrideTierPricing) {
        skipped = true
        notes.push('Keep custom prices is on, so draft and 4-pack prices were not changed')
      } else {
        const money = (v: string | number) => formatPrice(Number(v))
        plan('draftPrice', 'Draft price', tier.draftPrice, money)
        plan('fourPack', '4-pack price', tier.fourPack, money)
      }
      plan('glass', 'Glass', tier.glass, (v) => GLASS_LABELS[v as Glass] ?? String(v))
    } else {
      skipped = true
      notes.push(
        tier === 'lookup-failed'
          ? `Couldn't look up the price tier for UPC ${label.upc}, so prices and glassware were not changed`
          : `UPC ${label.upc} matches no price tier, so prices and glassware were not changed`,
      )
    }
  }

  const gaveValue = [label.name, label.abv, label.style, label.hops, label.upc].some(
    (v) => v !== undefined,
  )
  if (gaveValue && !skipped && !changes.length) notes.push('The beer already matches this label')
  return { changes, notes }
}
