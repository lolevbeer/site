import type { CollectionConfig } from 'payload'
import { adminAccess } from '@/src/access/roles'
import { simpleEditor, syncPlainCopy } from '@/src/fields/rich-text'

export const FAQs: CollectionConfig = {
  slug: 'faqs',
  // Admin deletes go to the trash and can be restored (#368).
  trash: true,
  access: {
    read: () => true, // Public can read FAQs
    create: adminAccess,
    update: adminAccess,
    delete: adminAccess,
  },
  admin: {
    group: 'Website',
    useAsTitle: 'question',
    defaultColumns: ['question', 'order', 'active'],
    pagination: {
      defaultLimit: 50,
    },
    description: 'Additional FAQs that will be appended to the default FAQs on the FAQ page.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          type: 'row',
          admin: { className: 'inline-checkbox' },
          fields: [
            { name: 'question', type: 'text', required: true },
            { name: 'active', type: 'checkbox', defaultValue: true, label: 'Show on website' },
          ],
        },
        {
          name: 'order',
          type: 'number',
          defaultValue: 100,
          label: 'Display order',
          admin: {
            width: '30%',
            description: 'Lower numbers first. Use 100+ to follow built-in FAQs.',
          },
        },
      ],
    },
    {
      name: 'answerRich',
      type: 'richText',
      label: 'Answer',
      required: true,
      // Under the question, which the accordion renders as an h3.
      editor: simpleEditor(['h4']),
    },
    {
      // Plain-text copy of answerRich, filled by syncPlainCopy. Read by the FAQ
      // structured data, llms-full.txt and builds from before rich text (#375).
      name: 'answer',
      type: 'textarea',
      required: true,
      admin: { hidden: true },
    },
  ],
  hooks: { beforeValidate: [syncPlainCopy('answerRich', 'answer')] },
  defaultSort: 'order',
  labels: { singular: 'FAQ', plural: 'FAQs' },
}
