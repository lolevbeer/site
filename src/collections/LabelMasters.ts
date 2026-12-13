/**
 * Label Lab masters: the `.master` files (zips holding `master.json`, or an old
 * one that is the JSON itself) that beer labels are drawn on. Beer managers
 * upload each once; the beer editor lists them and renders a beer's images
 * with the chosen one. A master over Vercel's request limit can't be uploaded
 * (see `admin.description`). Payload reads are
 * limited to beer managers and admins, and the API hands out Payload's own file
 * URL (access-checked), not the Blob URL (payload.config leaves
 * disablePayloadAccessControl off). The Blob adapter only stores public blobs,
 * so the stored file's URL is public but unguessable (random object folder).
 */
import { APIError } from 'payload'
import type { CollectionConfig } from 'payload'
import { beerManagerAccess } from '@/src/access/roles'
import { NOT_A_MASTER, readMasterFile } from '@/lib/beers/label-file'

/**
 * `name` and `masterId` come only from the uploaded file's master.json. They
 * are not `required` (the admin form validates before the hook has filled
 * them, so a required flag would block every upload) and they are API-uneditable:
 * field access runs before the beforeChange hook, so it strips submitted values
 * and the hook then sets them. A saved doc still always has both: Payload
 * requires a file on create, and the hook fills them from every file or rejects it.
 */
const fromMasterFile = { create: () => false, update: () => false }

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
    // Uploads go through Payload's route, so Vercel refuses a request over
    // 4.5 MB. Turning on the Blob adapter's client uploads would lift that, but
    // it hands the hook below no file bytes for a non-image, so it would need
    // its own way to read master.json.
    description:
      'Label Lab .master files that beer label images are rendered on. A master over about 4 MB is too big to upload here.',
  },
  // Browsers label a .master as application/zip, application/octet-stream or
  // nothing, so the type is not checked; the beforeChange hook reads its JSON.
  // Outside public/: without a Blob token (local dev) files land here, and
  // Next would serve anything under public/ past the read access above.
  upload: { staticDir: 'uploads/label-masters' },
  hooks: {
    beforeChange: [
      ({ data, req }) => {
        const file = req.file
        if (!file) return data
        try {
          const { id, name } = readMasterFile(file.data)
          return { ...data, masterId: id, name }
        } catch {
          throw new APIError(NOT_A_MASTER, 400, undefined, true)
        }
      },
    ],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      access: fromMasterFile,
      admin: { readOnly: true, description: "Read from the master file's name." },
    },
    {
      name: 'masterId',
      label: 'Master ID',
      type: 'text',
      access: fromMasterFile,
      index: true,
      admin: {
        readOnly: true,
        description:
          "Read from the master file; replacing the file takes on the new file's ID. Labels made on this master name it by this ID.",
      },
    },
  ],
  labels: { singular: 'Label Master', plural: 'Label Masters' },
  defaultSort: '-createdAt',
}
