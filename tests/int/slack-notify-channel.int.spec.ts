/**
 * Public-form Slack pings post to the channel set in Admin → Content →
 * Slack Channels when one is set, else the env/default channel the caller
 * passes. An invalid or unreadable setting must not redirect private inquiries.
 */
import { findPayloadField } from '../helpers/payload-fields'
import type { Payload } from 'payload'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const slackApi = vi.fn()
vi.mock('@/src/utils/slack-api', () => ({
  slackApi: (...args: unknown[]) => slackApi(...args),
}))

import { notifyCollectionOnSlack } from '@/lib/slack/notify'
import { SiteContent } from '@/src/globals/SiteContent'

function fakePayload(slackChannels: Record<string, string | null> | undefined) {
  return {
    findGlobal: vi.fn().mockResolvedValue({ slackChannels }),
    db: { updateOne: vi.fn().mockResolvedValue({}) },
  } as unknown as Payload & { findGlobal: ReturnType<typeof vi.fn> }
}

const message = { text: 't', blocks: [] }

async function postedChannel(
  collection: 'donation-requests' | 'job-applications' | 'event-inquiries',
  slackChannels: Record<string, string | null> | undefined,
) {
  await notifyCollectionOnSlack(fakePayload(slackChannels), {
    collection,
    id: '1',
    channel: '#env-channel',
    message,
    failLog: 'x',
  })
  return slackApi.mock.calls[0][1].channel
}

beforeEach(() => {
  slackApi.mockReset()
  slackApi.mockResolvedValue({ ok: true })
})

describe('notifyCollectionOnSlack channel', () => {
  it('uses the Admin channel for each form', async () => {
    const set = { donations: '#donations', jobs: '#hiring', eventInquiries: 'C0123456789' }
    expect(await postedChannel('donation-requests', set)).toBe('#donations')
    slackApi.mockClear()
    expect(await postedChannel('job-applications', set)).toBe('#hiring')
    slackApi.mockClear()
    expect(await postedChannel('event-inquiries', set)).toBe('C0123456789')
  })

  it('uses the fallback for blank settings and invalid non-inquiry channels', async () => {
    expect(await postedChannel('donation-requests', undefined)).toBe('#env-channel')
    slackApi.mockClear()
    expect(await postedChannel('job-applications', { jobs: '' })).toBe('#env-channel')
    slackApi.mockClear()
    expect(await postedChannel('event-inquiries', { eventInquiries: '  ' })).toBe('#env-channel')
    slackApi.mockClear()
    // A DM conversation id is not a channel.
    expect(await postedChannel('donation-requests', { donations: 'D0123456789' })).toBe(
      '#env-channel',
    )
  })

  it.each(['invalid', 'unreadable'])(
    'does not reroute guest details when Admin is %s',
    async (problem) => {
      const payload = fakePayload({ eventInquiries: 'U0123456789' })
      if (problem === 'unreadable') payload.findGlobal.mockRejectedValueOnce(new Error('db down'))
      await notifyCollectionOnSlack(payload, {
        collection: 'event-inquiries',
        id: '1',
        channel: '#env-channel',
        message,
        failLog: 'Inquiry notification failed',
      })
      expect(slackApi).not.toHaveBeenCalled()
      expect(payload.db.updateOne).toHaveBeenCalledWith(
        expect.objectContaining({
          collection: 'event-inquiries',
          id: '1',
          data: { slackError: expect.stringMatching(/channel/i) },
        }),
      )
    },
  )

  it('sets only its own fields on the inbox row, and names the channel when the ping fails', async () => {
    slackApi.mockResolvedValue(false)
    const payload = fakePayload({ jobs: '#hiring' })
    await notifyCollectionOnSlack(payload, {
      collection: 'job-applications',
      id: '1',
      channel: '#env-channel',
      message,
      failLog: 'x',
    })
    expect(payload.db.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ data: { slackError: 'Slack ping to #hiring failed' } }),
    )
  })

  it('still pings the passed channel if the settings read fails', async () => {
    const payload = fakePayload(undefined)
    payload.findGlobal.mockRejectedValueOnce(new Error('db down'))
    await notifyCollectionOnSlack(payload, {
      collection: 'donation-requests',
      id: '1',
      channel: '#env-channel',
      message,
      failLog: 'x',
    })
    expect(slackApi.mock.calls[0][1].channel).toBe('#env-channel')
  })
})

describe('Site Content Slack channel fields', () => {
  it('accept blank, #name, or a channel id and reject anything else', () => {
    // The four fields share one row inside the group, two to a line.
    const group = (
      findPayloadField(SiteContent.fields, 'slackChannels') as unknown as {
        fields: [{ fields: Array<{ name: string; validate: (v: string) => unknown }> }]
      }
    ).fields[0]
    expect(group.fields.map((f) => f.name)).toEqual([
      'donations',
      'jobs',
      'eventInquiries',
      'hours',
    ])
    const validate = group.fields[0].validate
    for (const ok of ['', '  ', '#events', 'C0123456789', 'G0123456789']) {
      expect(validate(ok)).toBe(true)
    }
    for (const bad of ['events', 'U0123456789', 'D0123456789', '#bad name']) {
      expect(typeof validate(bad)).toBe('string')
    }
    // Each field gets a Send test message button; it reads the form from the name.
    for (const f of group.fields as Array<{ admin?: { components?: { afterInput?: string[] } } }>) {
      expect(f.admin?.components?.afterInput).toEqual([
        '@/src/components/admin/SlackChannelTestButton#SlackChannelTestButton',
      ])
    }
  })
})
