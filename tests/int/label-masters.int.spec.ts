/** Label masters: only real Label Lab `.master` files upload (through Payload or straight to storage), and their id and name come from `master.json`. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it, vi } from 'vitest'
import type { CollectionBeforeChangeHook } from 'payload'
import type { User } from '@/src/payload-types'
import { LabelMasters, labelMasterClientUploads } from '@/src/collections/LabelMasters'
import { findPayloadField } from '../helpers/payload-fields'

const NOT_A_MASTER = "This isn't a Label Lab master"

const lolev = new Uint8Array(readFileSync(join(__dirname, 'fixtures/lolev.master')))
const master = JSON.parse(strFromU8(unzipSync(lolev)['master.json']))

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
      'master.json': JSON.stringify({ ...master, id: 'master-5cacac0b', name: 'Anniversary' }),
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
    const json = JSON.stringify({ ...master, id: 'master-old', name: 'Old Lolev' })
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

  it.each([
    ['metadata alone', { id: 'lolev', name: 'Lolev' }],
    ['wrong format', { ...master, formatVersion: 2 }],
    ['missing dimensions', { ...master, physical: {} }],
    ['missing guides', { ...master, guides: null }],
    ['malformed layer', { ...master, layers: [{ kind: 'invalid' }] }],
    ['missing variants', { ...master, variants: undefined }],
  ])('rejects a named but unrenderable master: %s', async (_reason, invalid) => {
    const json = JSON.stringify(invalid)
    await expect(upload(strToU8(json))).rejects.toThrow(NOT_A_MASTER)
    await expect(upload(zipOf({ 'master.json': json }), 'update')).rejects.toThrow(NOT_A_MASTER)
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
    findPayloadField(LabelMasters.fields, name) as {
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

// A master can be bigger than the 4.5 MB Vercel lets through a function, so the
// admin sends it from the browser straight to Blob. Payload then hands the hook
// no bytes, only a reference to the stored file and the handler that reads it.
describe('label master sent straight to storage', () => {
  const reference = { prefix: 'abc', signedReceipt: 'signed' }

  async function uploadStored(
    stored: () => Response | undefined,
    { size = lolev.length, context = {} } = {},
  ) {
    const hook = LabelMasters.hooks?.beforeChange?.[0] as CollectionBeforeChangeHook
    const handler = vi.fn(async (..._args: unknown[]) => stored())
    const file = {
      name: 'big.master',
      mimetype: '',
      data: Buffer.alloc(0),
      size,
      uploadReference: reference,
    }
    const collection = { slug: 'label-masters', upload: { handlers: [handler] } }
    const req = { file, context }
    const result = hook({ data: {}, req, collection, operation: 'create' } as never)
    return { handler, result: result as Promise<Record<string, unknown>> }
  }

  it('reads the stored file for the id and name', async () => {
    const { handler, result } = await uploadStored(() => new Response(Buffer.from(lolev)))
    expect(await result).toMatchObject({ masterId: 'lolev', name: 'Lolev' })
    expect(handler.mock.calls[0]?.[1]).toEqual({
      doc: null,
      params: { collection: 'label-masters', filename: 'big.master', uploadReference: reference },
    })
  })

  // Payload notes the name the file was stored under; the request's file can be renamed.
  it('reads the file by the name it was stored under', async () => {
    const context = { _payloadVerifiedProviderOriginal: { filename: 'stored.master' } }
    const { handler, result } = await uploadStored(() => new Response(Buffer.from(lolev)), {
      context,
    })
    await result
    expect(handler.mock.calls[0]?.[1]).toMatchObject({ params: { filename: 'stored.master' } })
  })

  it('rejects a stored file that is not a master', async () => {
    const { result } = await uploadStored(() => new Response(Buffer.from([1, 2, 3])), { size: 3 })
    await expect(result).rejects.toThrow(NOT_A_MASTER)
  })

  it.each([
    ['storage has no such file', () => new Response(null, { status: 404 })],
    // What the Blob handler answers when its own fetch of the file fails.
    ['storage answers with an empty 204', () => new Response(null, { status: 204 })],
    ['storage answers with part of the file', () => new Response(Buffer.from(lolev.slice(0, 9)))],
    ['no handler answers', () => undefined],
  ])('says the upload could not be read back when %s', async (_label, stored) => {
    const { result } = await uploadStored(stored)
    await expect(result).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining("couldn't be read back"),
    })
  })

  it('refuses a master over 50 MB without reading it', async () => {
    const { handler, result } = await uploadStored(() => new Response(null), {
      size: 50 * 1024 * 1024 + 1,
    })
    await expect(result).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining('50 MB'),
    })
    expect(handler).not.toHaveBeenCalled()
  })
})

describe('label master upload settings', () => {
  const upload = LabelMasters.upload as {
    allowRestrictedFileTypes?: boolean
    modifyResponseHeaders?: (args: { headers: Headers }) => Headers | void
  }

  // A browser gives a .master no type, and Payload refuses a typeless
  // straight-to-storage upload unless the collection allows it.
  it('accepts a file the browser gave no type', () => {
    expect(upload.allowRestrictedFileTypes).toBe(true)
  })

  it('always serves a master as a download, whatever type it was uploaded with', () => {
    const headers = new Headers({
      'Content-Type': 'text/html',
      'Content-Disposition': 'inline; filename="x.master"',
      'Cache-Control': 'public, max-age=31536000',
    })
    const served = upload.modifyResponseHeaders?.({ headers }) ?? headers
    expect(served.get('Content-Type')).toBe('application/octet-stream')
    expect(served.get('Content-Disposition')).toMatch(/^attachment/)
    expect(served.get('Cache-Control')).toBe('private, no-store')
  })

  it('lets only admins and beer managers send a master straight to storage', () => {
    const allowed = (user: User | null) =>
      labelMasterClientUploads.access({ req: { user } } as never)
    expect(allowed(userWith(['admin']))).toBe(true)
    expect(allowed(userWith(['beer-manager']))).toBe(true)
    expect(allowed(userWith(['bartender']))).toBe(false)
    expect(allowed(null)).toBe(false)
  })
})

// The whole config, built as on Vercel (a Blob token set), so the adapter wiring is checked.
describe('label master storage wiring', () => {
  it('sends masters, and only masters, from the browser straight to Blob', async () => {
    vi.stubEnv('DATABASE_URI', 'mongodb://127.0.0.1/test')
    vi.stubEnv('PAYLOAD_SECRET', 'test-secret')
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_rw_store1_secret1')
    vi.resetModules()
    const config = await (await import('@/src/payload.config')).default
    const upload = (slug: string) => config.collections.find((c) => c.slug === slug)?.upload
    expect(upload('label-masters')?.uploadInstructions?.useInAdmin).toBe(true)
    expect(upload('label-masters')?.handlers).toHaveLength(1)
    expect(upload('media')?.uploadInstructions).toBeUndefined()
    vi.unstubAllEnvs()
  }, 60_000)
})
