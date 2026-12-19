/**
 * Shared event fields keep public listing content (name, summary, link, tags, image)
 * separate from access-controlled staff notes and booking contacts.
 */
import type { Field, RowField } from 'payload'
import {
  authenticatedFieldAccess,
  EVENT_MANAGER_ROLES,
  eventManagerFieldAccess,
  hasRole,
} from '@/src/access/roles'

const visibilityField: Field = {
  name: 'visibility',
  label: 'Event visibility',
  type: 'select',
  required: true,
  defaultValue: 'public',
  options: [
    { label: 'Public', value: 'public' },
    { label: 'Private', value: 'private' },
  ],
  index: true,
  admin: {
    description: 'Private events stay in staff scheduling, off the website.',
  },
}

const organizerField: Field = {
  name: 'organizer',
  label: 'Event name',
  type: 'text',
  required: true,
  index: true,
}

/** Keep the two short time inputs together, including on phones. */
export const timeRowField: RowField = {
  type: 'row',
  admin: { className: 'compact-pair' },
  fields: [
    {
      name: 'startTime',
      label: 'Start time',
      type: 'date',
      admin: { date: { pickerAppearance: 'timeOnly', displayFormat: 'h:mm a' } },
    },
    {
      name: 'endTime',
      label: 'End time',
      type: 'date',
      admin: { date: { pickerAppearance: 'timeOnly', displayFormat: 'h:mm a' } },
    },
  ],
}

export const locationField: Field = {
  name: 'location',
  label: 'Taproom',
  type: 'relationship',
  relationTo: 'locations',
  required: true,
  hasMany: false,
  index: true,
}

/** Keep visibility beside event setup instead of in the save sidebar. */
export const nameRowField: Field = { type: 'row', fields: [organizerField, visibilityField] }

/** Event tag choices; values are icon names, labels are what staff see. */
export const eventTagOptions = [
  { label: 'Music', value: 'music' },
  { label: 'Food', value: 'utensils' },
  { label: 'Games', value: 'puzzle' },
  { label: 'Sports', value: 'sports' },
  { label: 'Beer Release', value: 'beer-release' },
  { label: 'Karaoke', value: 'mic-vocal' },
] as const

/** Unnamed disclosures preserve root-level stored paths in both event collections. */
export const eventDetailFields: Field[] = [
  {
    name: 'summary',
    label: 'Public summary',
    type: 'textarea',
    maxLength: 300,
    // Publicly readable on purpose: this is the website copy, unlike staff-only `description`.
    admin: {
      rows: 3,
      description: 'One or two sentences for the event page and search results.',
      condition: (data) => data?.visibility !== 'private',
    },
  },
  {
    type: 'collapsible',
    label: 'Website listing',
    admin: { initCollapsed: true },
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'site',
            label: 'Website or ticket URL',
            type: 'text',
            admin: {
              condition: (data) => data?.visibility !== 'private',
            },
          },
          {
            name: 'tags',
            label: 'Event tags',
            type: 'select',
            hasMany: true,
            options: [...eventTagOptions],
          },
        ],
      },
      {
        name: 'image',
        label: 'Event image',
        type: 'upload',
        relationTo: 'media',
        admin: {
          description: 'Optional image for search results; falls back to the site social image.',
          condition: (data) => data?.visibility !== 'private',
        },
      },
    ],
  },
  {
    name: 'description',
    label: 'Staff notes',
    type: 'textarea',
    access: { read: authenticatedFieldAccess },
    admin: {
      rows: 3,
      description: 'Internal notes for signed-in staff; never shown on the website.',
    },
  },
  {
    type: 'collapsible',
    label: 'Booking & contact',
    admin: {
      initCollapsed: true,
      // All fields in this section use eventManagerFieldAccess.
      condition: (_data, _siblings, { user }) => hasRole(user, EVENT_MANAGER_ROLES),
    },
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'attendees',
            label: 'Expected attendees',
            type: 'number',
            access: { read: eventManagerFieldAccess },
          },
          {
            name: 'pointOfContact',
            label: 'Contact name',
            type: 'text',
            access: { read: eventManagerFieldAccess },
          },
        ],
      },
      {
        type: 'row',
        fields: [
          {
            name: 'email',
            label: 'Contact email',
            type: 'email',
            access: { read: eventManagerFieldAccess },
          },
          {
            name: 'phone',
            label: 'Contact phone',
            type: 'text',
            access: { read: eventManagerFieldAccess },
            admin: { condition: (data) => data?.visibility === 'private' },
          },
        ],
      },
      {
        name: 'otherInfo',
        label: 'Booking notes',
        type: 'textarea',
        access: { read: eventManagerFieldAccess },
        admin: {
          rows: 3,
          description: 'Admins and event managers only. Never shown on the website.',
        },
      },
    ],
  },
]
