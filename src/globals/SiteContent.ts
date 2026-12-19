import { validateDistributorImportUrl } from '@/lib/distributors/import-source'
import type { Field, GlobalConfig, RichTextField } from 'payload'
import { adminAccess, adminFieldAccess } from '@/src/access/roles'
import { isSlackChannel } from '@/lib/slack/mrkdwn'
import { simpleEditor, syncPlainCopy, validateHeadingOrder } from '@/src/fields/rich-text'
import {
  DEFAULT_HERO_DESCRIPTION,
  DEFAULT_ABOUT_PHILOSOPHY,
  DEFAULT_ABOUT_LOCATIONS,
} from '@/lib/constants/site-content-defaults'

/**
 * A rich text field and the hidden plain-text copy it replaced. Staff edit the
 * rich field; `syncPlainCopy` (in `hooks` below) fills the copy, which builds
 * from before rich text still render. `overrides` replaces the rich field's
 * editor, validation or admin settings.
 */
function richCopy(
  name: string,
  label: string,
  defaultText: string,
  overrides: Pick<RichTextField, 'editor' | 'validate' | 'admin'> = {},
): Field[] {
  return [
    {
      name: `${name}Rich`,
      type: 'richText',
      label,
      editor: simpleEditor(),
      // No default here: Payload would fill a rich field the migration has not
      // reached with it, hiding the saved plain text. syncPlainCopy builds the
      // rich value from the plain default on a first save.
      ...overrides,
    },
    { name, type: 'textarea', defaultValue: defaultText, admin: { hidden: true } },
  ]
}

const RICH_COPY_FIELDS = ['heroDescription', 'aboutPhilosophy', 'aboutLocations']

export const SiteContent: GlobalConfig = {
  slug: 'site-content',
  label: 'Content',
  admin: {
    group: 'Website',
  },
  access: {
    read: () => true,
    update: adminAccess,
  },
  hooks: {
    beforeValidate: RICH_COPY_FIELDS.map((name) => syncPlainCopy(`${name}Rich`, name)),
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Website copy',
          fields: [
            {
              type: 'row',
              admin: { className: 'content-pair' },
              fields: [
                ...richCopy('heroDescription', 'Homepage introduction', DEFAULT_HERO_DESCRIPTION, {
                  editor: simpleEditor(['h2', 'h3'], { align: true }),
                  validate: validateHeadingOrder(2),
                  admin: {
                    className: 'rich-text-centred',
                    description: 'Centered by default. Start sections with Heading 2.',
                  },
                }),
                {
                  name: 'heroImage',
                  type: 'upload',
                  relationTo: 'media',
                  label: 'Homepage background',
                  admin: { description: 'Use an image at least 1920 × 1080 px.' },
                },
              ],
            },
            {
              type: 'row',
              admin: { className: 'content-pair' },
              fields: [
                ...richCopy('aboutPhilosophy', 'About: Our Philosophy', DEFAULT_ABOUT_PHILOSOPHY),
                ...richCopy('aboutLocations', 'About: Our Locations', DEFAULT_ABOUT_LOCATIONS),
              ],
            },
            {
              type: 'collapsible',
              label: 'Daily headings & error message',
              admin: { initCollapsed: true },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'todaysEventsTitle',
                      type: 'text',
                      label: "Today's events heading",
                      defaultValue: "Today's Event",
                    },
                    {
                      name: 'todaysFoodTitle',
                      type: 'text',
                      label: "Today's food heading",
                      defaultValue: "Today's Food",
                    },
                  ],
                },
                {
                  name: 'errorMessage',
                  type: 'text',
                  label: 'Error message',
                  defaultValue:
                    "We encountered an unexpected error. Don't worry, your data is safe.",
                },
              ],
            },
          ],
        },
        {
          label: 'Slack Channels',
          description:
            'Invite the Lolev Beer bot, then test before saving. Blank uses the default channel. Keep private-event inquiries in a restricted channel.',
          fields: [
            {
              name: 'slackChannels',
              type: 'group',
              label: false,
              access: { read: adminFieldAccess },
              // One row whose four half-width fields wrap two to a line.
              fields: [
                {
                  type: 'row',
                  fields: (
                    [
                      ['donations', 'Donation requests'],
                      ['jobs', 'Job applications'],
                      ['eventInquiries', 'Private-event inquiries'],
                      ['hours', 'Hours that differ from Google'],
                    ] as const
                  ).map(([name, label]) => ({
                    name,
                    label,
                    type: 'text' as const,
                    admin: {
                      width: '50%',
                      className: 'slack-channel',
                      placeholder: '#channel or channel ID',
                      components: {
                        afterInput: [
                          '@/src/components/admin/SlackChannelTestButton#SlackChannelTestButton',
                        ],
                      },
                    },
                    validate: (value: string | null | undefined) =>
                      !value?.trim() ||
                      isSlackChannel(value) ||
                      'Use #channel-name or a channel ID like C0123456789.',
                  })),
                },
              ],
            },
          ],
        },
        {
          label: 'Distributor Import',
          description: 'Paste each distributor’s Encompass8 QuickLink JSON URL.',
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'distributorPaUrl',
                  validate: validateDistributorImportUrl,
                  type: 'text',
                  label: 'Pennsylvania · Sarene',
                  access: { read: adminFieldAccess },
                },
                {
                  name: 'distributorOhUrl',
                  validate: validateDistributorImportUrl,
                  type: 'text',
                  label: 'Ohio · Sixth City',
                  access: { read: adminFieldAccess },
                },
              ],
            },
          ],
        },
      ],
    },
  ],
}
