/**
 * Staff inbox for job applications. Creates only through the public apply action.
 */
import type { CollectionConfig } from 'payload'
import { adminAccess } from '@/src/access/roles'
import { JOB_APPLICATION_MAX_TEXT } from '@/lib/jobs/application'
import { slackDiagnosticsField } from './utils/slackDiagnosticsField'

export const JobApplications: CollectionConfig = {
  slug: 'job-applications',
  // Saved filters, columns and sort for this list, private or shared (#374).
  enableQueryPresets: true,
  // Admin deletes go to the trash and can be restored (#368).
  trash: true,
  access: {
    read: adminAccess,
    create: () => false,
    update: adminAccess,
    delete: adminAccess,
  },
  admin: {
    group: 'Hiring',
    useAsTitle: 'name',
    // The list's search box; without this it matches the title field only.
    listSearchableFields: ['name', 'email', 'phone'],
    defaultColumns: ['name', 'job', 'status', 'createdAt', 'email'],
    description: 'Applications from /jobs/[slug]. Completing the form is not a hire.',
  },
  fields: [
    { name: 'submissionKey', type: 'text', unique: true, admin: { hidden: true } },
    {
      // New submissions start as `new`; applications saved before this field were backfilled to `reviewed`.
      name: 'status',
      type: 'select',
      defaultValue: 'new',
      label: 'Review status',
      options: [
        { label: 'New', value: 'new' },
        { label: 'Reviewed', value: 'reviewed' },
      ],
      admin: { position: 'sidebar' },
    },
    {
      type: 'row',
      fields: [
        { name: 'name', type: 'text', required: true, maxLength: 200, label: 'Applicant name' },
        {
          name: 'job',
          type: 'relationship',
          relationTo: 'jobs',
          required: true,
          index: true,
          label: 'Applied-for opening',
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'email', type: 'email', required: true },
        { name: 'phone', type: 'text', required: true, maxLength: 32 },
      ],
    },
    {
      name: 'message',
      type: 'textarea',
      required: true,
      maxLength: JOB_APPLICATION_MAX_TEXT,
      label: 'Application message',
    },
    slackDiagnosticsField,
    {
      name: 'ipHash',
      type: 'text',
      index: true,
      admin: { hidden: true },
    },
  ],
  defaultSort: '-createdAt',
}
