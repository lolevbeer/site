/**
 * Staff inbox for completed public donation requests.
 * Creates only happen through the /donate server action (overrideAccess);
 * the REST API is not a public drop-box. Staff cannot create rows in admin —
 * the public form is the only writer.
 */
import type { CollectionConfig } from 'payload'
import { adminAccess, adminFieldAccess, eventManagerAccess } from '@/src/access/roles'
import { DONATION_MAX_ATTENDEES, DONATION_MAX_TEXT } from '@/lib/donate/donation-request'
import { slackDiagnosticsField } from './utils/slackDiagnosticsField'

const text = (overrides: Record<string, unknown> = {}) => ({
  type: 'text' as const,
  required: true,
  maxLength: 200,
  ...overrides,
})

const longText = (overrides: Record<string, unknown> = {}) => ({
  type: 'textarea' as const,
  required: true,
  maxLength: DONATION_MAX_TEXT,
  admin: { rows: 3 },
  ...overrides,
})

export const DonationRequests: CollectionConfig = {
  slug: 'donation-requests',
  // Saved filters, columns and sort for this list, private or shared (#374).
  enableQueryPresets: true,
  // Admin deletes go to the trash and can be restored (#368).
  trash: true,
  access: {
    read: eventManagerAccess,
    create: () => false,
    update: eventManagerAccess,
    delete: adminAccess,
  },
  admin: {
    group: 'Food & Events',
    useAsTitle: 'organizationName',
    // The list's search box; without this it matches the title field only.
    listSearchableFields: ['organizationName', 'contactName', 'email', 'phone', 'eventName'],
    defaultColumns: ['organizationName', 'status', 'eventDate', 'askType', 'createdAt'],
    description:
      'Public donation asks from /donate. Completing the form is not a yes. Rows are created only by the public form.',
  },
  fields: [
    { name: 'submissionKey', type: 'text', unique: true, admin: { hidden: true } },
    {
      type: 'row',
      fields: [
        { name: 'organizationName', ...text() },
        {
          name: 'status',
          type: 'select',
          defaultValue: 'new',
          options: [
            { label: 'New', value: 'new' },
            { label: 'Approved', value: 'approved' },
            { label: 'Declined', value: 'declined' },
          ],
          admin: {
            description: 'Decision only; no reply is sent. Use Email requester to write one.',
          },
          label: 'Decision status',
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'contactName', ...text() },
        { name: 'email', type: 'email', required: true, label: 'Contact email' },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'phone', ...text({ maxLength: 32 }) },
        {
          name: 'pickupName',
          ...text({
            required: false,
            admin: {
              condition: (_: unknown, sibling: { askType?: string }) =>
                sibling?.askType === 'product',
            },
          }),
        },
      ],
    },
    {
      name: 'emailRequester',
      type: 'ui',
      admin: {
        position: 'sidebar',
        components: { Field: '@/src/components/admin/DonationReplyButton#DonationReplyButton' },
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'askType',
          type: 'select',
          required: true,
          options: [
            { label: 'Product pickup', value: 'product' },
            { label: 'Taproom fundraiser night', value: 'taproom-night' },
          ],
          label: 'Request type',
        },
        {
          name: 'taproom',
          type: 'text',
          maxLength: 80,
          admin: {
            description: 'Location slug for a taproom fundraiser night.',
            condition: (_: unknown, sibling: { askType?: string }) =>
              sibling?.askType === 'taproom-night',
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'eventName', ...text() },
        { name: 'venue', ...text({ maxLength: 400 }) },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'eventDate',
          type: 'date',
          required: true,
          admin: { date: { pickerAppearance: 'dayOnly', displayFormat: 'MMM d, yyyy' } },
        },
        {
          name: 'attendees',
          type: 'number',
          required: true,
          min: 1,
          max: DONATION_MAX_ATTENDEES,
          label: 'Estimated attendance',
        },
      ],
    },
    { name: 'requestDetails', ...longText() },
    {
      name: 'howServed',
      ...longText({
        required: false,
        admin: {
          rows: 3,
          condition: (_: unknown, sibling: { askType?: string }) => sibling?.askType === 'product',
        },
      }),
    },
    {
      type: 'collapsible',
      label: 'Organization & background',
      admin: { initCollapsed: true },
      fields: [
        { name: 'mission', ...longText() },
        {
          name: 'previousDonation',
          type: 'select',
          required: true,
          options: [
            { label: 'Yes', value: 'yes' },
            { label: 'No', value: 'no' },
          ],
          label: 'Received a donation before?',
        },
        { name: 'recognition', ...longText() },
        { name: 'whyLolev', ...longText() },
        { name: 'howHeard', ...longText() },
      ],
    },
    slackDiagnosticsField,
    {
      name: 'ipHash',
      type: 'text',
      index: true,
      // Admin-only, as on EventInquiries: event managers read this inbox, and
      // the public action's rate-limit query runs with overrideAccess.
      access: { read: adminFieldAccess },
      admin: { hidden: true },
    },
  ],
  defaultSort: '-createdAt',
  labels: { singular: 'Donation', plural: 'Donations' },
}
