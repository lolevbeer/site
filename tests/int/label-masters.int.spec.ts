/** Label masters: only real Label Lab `.master` zips upload, and their id and name come from `master.json`. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { CollectionBeforeChangeHook } from 'payload'
import type { User } from '@/src/payload-types'
import { LabelMasters } from '@/src/collections/LabelMasters'

const NOT_A_MASTER = "This isn't a Label Lab master"

const lolev = new Uint8Array(readFileSync(join(__dirname, 'fixtures/lolev.master')))

function zipOf(files: Record<string, string>): Uint8Array {
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])))
}

function userWith(roles: User['roles']): User {
  return {
    id: 'user-id',
    collection: 'users',
    email: 'user@example.com',
    roles,
    locations: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

/** Runs the collection's beforeChange hook as an upload of `bytes` (or no file when omitted). */
async function upload(bytes?: Uint8Array, operation: 'create' | 'update' = 'create') {
  const hook = LabelMasters.hooks?.beforeChange?.[0] as CollectionBeforeChangeHook
  const file = bytes && { name: 'x.master', mimetype: 'application/zip', data: bytes, size: 0 }
  return hook({ data: {}, req: { file }, operation } as never) as Promise<Record<string, unknown>>
}

describe('label master upload', () => {
  it('stores the id and name from master.json', async () => {
    expect(await upload(lolev)).toMatchObject({ masterId: 'lolev', name: 'Lolev' })
  })

  it('takes whatever id master.json carries', async () => {
    const bytes = zipOf({
      'master.json': JSON.stringify({ id: 'master-5cacac0b', name: 'Anniversary' }),
    })
    expect(await upload(bytes)).toMatchObject({ masterId: 'master-5cacac0b', name: 'Anniversary' })
  })

  it.each([
    ['a zip without master.json', zipOf({ 'label.json': '{}' })],
    ['something that is not a zip', new Uint8Array([1, 2, 3])],
    ['a master.json that is not JSON', zipOf({ 'master.json': 'nope' })],
    ['a master.json with no id', zipOf({ 'master.json': JSON.stringify({ name: 'Lolev' }) })],
    ['a master.json with no name', zipOf({ 'master.json': JSON.stringify({ id: 'lolev' }) })],
  ])('rejects %s', async (_label, bytes) => {
    await expect(upload(bytes)).rejects.toThrow(NOT_A_MASTER)
  })

  it('reads a master saved as plain JSON, as old Label Lab wrote them', async () => {
    const json = JSON.stringify({ id: 'master-old', name: 'Old Lolev' })
    expect(await upload(strToU8(json))).toMatchObject({ masterId: 'master-old', name: 'Old Lolev' })
    // An editor may have added a byte-order mark and leading whitespace on save.
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...strToU8(`\n  ${json}`)])
    expect(await upload(withBom)).toMatchObject({ masterId: 'master-old', name: 'Old Lolev' })
  })

  it.each([
    ['plain JSON with no id', strToU8(JSON.stringify({ name: 'Lolev' }))],
    ['plain JSON that does not parse', strToU8('{ nope')],
    ['a JSON array', strToU8('[{"id":"a","name":"b"}]')],
  ])('rejects %s', async (_label, bytes) => {
    await expect(upload(bytes)).rejects.toThrow(NOT_A_MASTER)
  })

  it('rejects with a client error, not a server error', async () => {
    await expect(upload(new Uint8Array([1]))).rejects.toMatchObject({ status: 400 })
  })

  it('leaves a save with no new file alone', async () => {
    expect(await upload(undefined, 'update')).toEqual({})
  })
})

describe('label master access', () => {
  const run = (access: unknown, user: User | null) =>
    (access as (args: unknown) => unknown)({ req: { user } })

  it.each(['read', 'create', 'update', 'delete'] as const)(
    'lets admins and beer managers %s, and no one else',
    (operation) => {
      const access = LabelMasters.access?.[operation]
      expect(run(access, userWith(['admin']))).toBe(true)
      expect(run(access, userWith(['beer-manager']))).toBe(true)
      for (const roles of [
        ['bartender'],
        ['lead-bartender'],
        ['event-manager'],
        ['food-manager'],
      ]) {
        expect(run(access, userWith(roles as User['roles']))).toBe(false)
      }
      expect(run(access, null)).toBe(false)
    },
  )
})

describe('label master admin', () => {
  const field = (name: string) =>
    LabelMasters.fields.find((f) => 'name' in f && f.name === name) as unknown as {
      required?: boolean
      access?: Record<string, () => boolean>
      admin?: { readOnly?: boolean }
    }

  it('sits with Beers and is titled by name', () => {
    expect(LabelMasters.slug).toBe('label-masters')
    expect(LabelMasters.admin?.group).toBe('Beer Catalog')
    expect(LabelMasters.admin?.useAsTitle).toBe('name')
  })

  it('registers the hook that fills id and name', () => {
    expect(LabelMasters.hooks?.beforeChange).toHaveLength(1)
  })

  // The admin form validates before the hook runs, so these must not be `required`.
  // Field access runs before collection beforeChange hooks (Payload's beforeValidate
  // step), so denying it strips API-submitted values and the hook then sets them.
  it.each(['name', 'masterId'])('%s is read-only, not required, and API-uneditable', (name) => {
    const f = field(name)
    expect(f.required).toBeFalsy()
    expect(f.admin?.readOnly).toBe(true)
    expect(f.access?.create()).toBe(false)
    expect(f.access?.update()).toBe(false)
  })

  it('overwrites any id or name the request carried', async () => {
    const hook = LabelMasters.hooks?.beforeChange?.[0] as CollectionBeforeChangeHook
    const file = { name: 'x.master', mimetype: 'application/zip', data: lolev, size: 0 }
    const data = { masterId: 'other', name: 'Other' }
    expect(await hook({ data, req: { file }, operation: 'update' } as never)).toMatchObject({
      masterId: 'lolev',
      name: 'Lolev',
    })
  })
})
