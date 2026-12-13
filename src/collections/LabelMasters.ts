/**
 * Label Lab masters: the `.master` files (zips holding `master.json`) that beer
 * labels are drawn on. Beer managers upload each once; the beer editor lists
 * them and renders a beer's images with the chosen one. Files are not public:
 * reads go through Payload access (no Blob CDN shortcut in payload.config).
 */
import { APIError } from 'payload'
import type { CollectionConfig } from 'payload'
import { beerManagerAccess } from '@/src/access/roles'
import { NOT_A_MASTER, readMasterFile } from '@/lib/beers/label-file'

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
    description: 'Label Lab .master files that beer label images are rendered on.',
  },
  // Browsers label a .master as application/zip, application/octet-stream or
  // nothing, so the type is not checked; the beforeChange hook reads master.json.
  upload: { staticDir: 'public/uploads/label-masters' },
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
      required: true,
      admin: { readOnly: true, description: "Read from the master file's name." },
    },
    {
      name: 'masterId',
      label: 'Master ID',
      type: 'text',
      required: true,
      index: true,
      admin: {
        readOnly: true,
        description: 'Read from the master file. Labels made on this master name it by this ID.',
      },
    },
  ],
  labels: { singular: 'Label Master', plural: 'Label Masters' },
  defaultSort: '-createdAt',
}
