/**
 * An in-memory Payload for tests that follow rows across several steps: find,
 * create, update and the database adapter's conditional `updateOne`, with unique
 * keys. Access rules and hooks do not run.
 */
import type { Payload, Where } from 'payload'

export type Row = Record<string, unknown> & { id: string }

const COMPARE: Record<string, (stored: never, wanted: never) => boolean> = {
  equals: (stored, wanted) => stored === wanted,
  not_equals: (stored, wanted) => stored !== wanted,
  exists: (stored, wanted) => (stored != null) === wanted,
  in: (stored, wanted: unknown[]) => wanted.includes(stored),
  contains: (stored: unknown[], wanted) => stored.includes(wanted),
  less_than: (stored, wanted) => stored < wanted,
  less_than_equal: (stored, wanted) => stored <= wanted,
  greater_than_equal: (stored, wanted) => stored >= wanted,
}

function matches(row: Row, where: Where = {}): boolean {
  return Object.entries(where).every(([path, rule]) => {
    if (path === 'and') return (rule as Where[]).every((part) => matches(row, part))
    if (path === 'or') return (rule as Where[]).some((part) => matches(row, part))
    const stored = path.split('.').reduce<unknown>((value, key) => (value as Row)?.[key], row)
    return Object.entries(rule as object).every(([operator, wanted]) => {
      if (!COMPARE[operator]) throw new Error(`The fake has no "${operator}"`)
      return COMPARE[operator](stored as never, wanted as never)
    })
  })
}

export function fakePayload(
  rows: Record<string, Row[]>,
  extra: object = {},
  unique: Record<string, string> = {},
) {
  let created = 0
  const table = (collection: string) => (rows[collection] ??= [])
  const findOne = (collection: string, where: Where) =>
    table(collection).find((row) => matches(row, where))
  const byId = (collection: string, id: string) => {
    const row = findOne(collection, { id: { equals: id } })
    if (!row) throw new Error(`Not found: ${collection} ${id}`)
    return row
  }
  type Args = {
    collection: string
    id: string
    where: Where
    data: Row
    limit?: number
    trash?: boolean
  }

  const payload = {
    // Every answer waits a tick and is a copy, as from a real database.
    find: async ({ collection, where, limit, trash }: Args) => {
      await Promise.resolve()
      // Newest first is the only order these collections are read in.
      const docs = table(collection)
        .filter((row) => matches(row, where) && (trash || !row.deletedAt))
        .reverse()
      return { docs: structuredClone(limit ? docs.slice(0, limit) : docs) }
    },
    findByID: async ({ collection, id }: Args) => structuredClone(byId(collection, id)),
    create: async ({ collection, data }: Args) => {
      await Promise.resolve()
      const key = unique[collection]
      if (key && findOne(collection, { [key]: { equals: data[key] } })) {
        throw new Error(`Value must be unique: ${key}`)
      }
      const row = { ...structuredClone(data), id: `${collection}-${++created}` }
      table(collection).push(row)
      return structuredClone(row)
    },
    update: async ({ collection, id, data }: Args) =>
      structuredClone(Object.assign(byId(collection, id), structuredClone(data))),
    db: {
      updateOne: async ({ collection, id, where, data }: Args) => {
        const row = findOne(collection, id ? { id: { equals: id } } : where)
        return row ? structuredClone(Object.assign(row, structuredClone(data))) : null
      },
    },
    findGlobal: async () => ({}),
    ...extra,
  }
  return payload as unknown as Payload
}
