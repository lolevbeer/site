/**
 * Label Lab masters: the `.master` files (zips holding `master.json`, or an old
 * one that is the JSON itself) that beer labels are drawn on. Beer managers
 * upload each once; the beer editor lists them and renders a beer's images
 * with the chosen one. The admin sends a master from the browser straight to
 * Blob (`labelMasterClientUploads`), because one can be bigger than the 4.5 MB
 * Vercel lets through a function. Payload reads are
 * limited to beer managers and admins, and the API hands out Payload's own file
 * URL (access-checked), not the Blob URL (payload.config leaves
 * disablePayloadAccessControl off). The Blob adapter only stores public blobs,
 * so the stored file's URL is public but unguessable (random object folder).
 */
import { APIError } from 'payload'
import type { CollectionConfig, PayloadRequest, SanitizedCollectionConfig } from 'payload'
import { beerManagerAccess } from '@/src/access/roles'
import { afterFirstSave } from './utils/afterFirstSave'
import { NOT_A_MASTER, readMasterFile } from '@/lib/beers/label-file'
import { unpackMaster } from '@/vendor/label-render/label-render'

/**
 * `name` and `masterId` come only from the uploaded file's master.json. They
 * are not `required` (the admin form validates before the hook has filled
 * them, so a required flag would block every upload) and they are API-uneditable:
 * field access runs before the beforeChange hook, so it strips submitted values
 * and the hook then sets them. A saved doc still always has both: Payload
 * requires a file on create, and the hook fills them from every file or rejects it.
 */
const fromMasterFile = { create: () => false, update: () => false }

const MAX_MASTER_MB = 50

/**
 * The Blob adapter's client-upload setting for this collection (payload.config).
 * Without `access`, any signed-in user could put files in the store.
 */
export const labelMasterClientUploads = {
  access: ({ req }: { req: PayloadRequest }): boolean =>
    beerManagerAccess({ req, slug: 'label-masters' }) === true,
}

/**
 * The uploaded master's bytes. One the browser sent straight to Blob reaches
 * the hook with none, only a reference to the stored file, so it is read back
 * through the collection's file handlers, the way Payload itself reads it.
 */
async function masterBytes(
  req: PayloadRequest,
  collection: SanitizedCollectionConfig,
): Promise<Uint8Array> {
  const file = req.file!
  if (file.data.length > 0 || !file.uploadReference) return file.data
  // Payload reads by the name the file was stored under, which it keeps here
  // in case something renamed the request's file since.
  const stored = req.context?._payloadVerifiedProviderOriginal as { filename?: string } | undefined
  const params = {
    collection: collection.slug,
    filename: stored?.filename ?? file.name,
    uploadReference: file.uploadReference,
  }
  for (const handler of collection.upload.handlers ?? []) {
    // No document yet: Payload passes null here too.
    const response = await handler(req, { doc: null as never, params })
    if (!response?.ok) continue
    const bytes = new Uint8Array(await response.arrayBuffer())
    // The Blob handler answers a failed read with an empty 204, so the size is the check.
    if (bytes.length === file.size) return bytes
  }
  throw new APIError("The uploaded master couldn't be read back. Try again.", 400, undefined, true)
}

export const LabelMasters: CollectionConfig = {
  slug: 'label-masters',
  access: {
    read: beerManagerAccess,
    create: beerManagerAccess,
    update: beerManagerAccess,
    delete: beerManagerAccess,
  },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'masterId', 'createdAt'],
    group: 'Beer Catalog',
    description: `Upload a Label Lab .master file (up to ${MAX_MASTER_MB} MB). Its name and ID are read on save.`,
  },
  // Browsers label a .master as application/zip, application/octet-stream or
  // nothing, so the type is not checked; the beforeChange hook reads its JSON.
  // Outside public/: without a Blob token (local dev) files land here, and
  // Next would serve anything under public/ past the read access above.
  upload: {
    staticDir: 'uploads/label-masters',
    // Payload refuses a straight-to-Blob upload with no type unless this is on,
    // and a browser gives a .master none. The hook below is the real check.
    allowRestrictedFileTypes: true,
    // With that check off a file could claim to be a web page. A master is
    // only ever read by code, so it is always served as a plain download.
    modifyResponseHeaders: ({ headers }) => {
      headers.set('Content-Type', 'application/octet-stream')
      headers.set('Content-Disposition', 'attachment')
      // Payload's filename-only URL can be reused on replacement, even across users.
      headers.set('Cache-Control', 'private, no-store')
    },
  },
  hooks: {
    beforeChange: [
      async ({ collection, data, req }) => {
        const file = req.file
        if (!file) return data
        if (file.size > MAX_MASTER_MB * 1024 * 1024) {
          const message = `A master can be at most ${MAX_MASTER_MB} MB.`
          throw new APIError(message, 400, undefined, true)
        }
        const bytes = await masterBytes(req, collection)
        try {
          // Reject oversized JSON before the renderer inflates the rest of the archive.
          readMasterFile(bytes)
          const { master } = unpackMaster(bytes)
          return { ...data, masterId: master.id, name: master.name }
        } catch {
          throw new APIError(NOT_A_MASTER, 400, undefined, true)
        }
      },
    ],
  },
  fields: [
    {
      type: 'row',
      admin: { condition: afterFirstSave },
      fields: [
        {
          name: 'name',
          type: 'text',
          access: fromMasterFile,
          admin: { readOnly: true },
        },
        {
          name: 'masterId',
          label: 'Master ID',
          type: 'text',
          access: fromMasterFile,
          index: true,
          admin: {
            readOnly: true,
            description: 'Labels match this ID. Replacing the file also replaces its ID.',
          },
        },
      ],
    },
  ],
  labels: { singular: 'Label Master', plural: 'Label Masters' },
  defaultSort: '-createdAt',
}
