/**
 * Public job apply: inactive slug is rejected; honeypot does not write; a saved
 * application pings Slack and emails jobs@ in after().
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const afterFns: Array<() => Promise<void>> = []
const create = vi.fn()
const find = vi.fn()
const update = vi.fn()
const sendEmail = vi.fn()
const slackApi = vi.fn()

vi.mock('next/server', () => ({
  after: (fn: () => Promise<void>) => {
    afterFns.push(fn)
  },
}))

vi.mock('next/headers', () => ({
  headers: async () => ({
    get: (name: string) => (name === 'x-forwarded-for' ? '203.0.113.9' : null),
  }),
}))

vi.mock('payload', () => ({
  getPayload: vi.fn(async () => ({
    find,
    create,
    db: { updateOne: update },
    sendEmail,
    findGlobal: async () => ({}),
  })),
}))

vi.mock('@/src/payload.config', () => ({ default: {} }))
vi.mock('@/lib/public-forms/durable-limit', () => ({
  reserveIpHashSlot: vi.fn(async () => async () => {}),
}))

vi.mock('@/src/utils/slack-api', () => ({
  slackApi: (...args: unknown[]) => slackApi(...args),
}))

vi.mock('@/lib/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))

vi.mock('@/lib/config/server-env', () => ({
  readServerEnvironment: () => ({ payloadSecret: 'test-secret' }),
}))

import { submitJobApplication } from '@/src/actions/job-application'
import { emptyJobApplication } from '@/lib/jobs/application'

function valid() {
  return {
    ...emptyJobApplication('bartender'),
    name: 'Alex Rivera',
    email: 'alex@example.com',
    phone: '412-555-0100',
    message: 'I have poured at two taprooms and want to work nights on Butler Street.',
  }
}

describe('submitJobApplication', () => {
  beforeEach(() => {
    afterFns.length = 0
    create.mockReset()
    find.mockReset()
    update.mockReset()
    slackApi.mockReset()
    sendEmail.mockReset()
    sendEmail.mockResolvedValue({ id: 'email-1' })
    create.mockResolvedValue({ id: 'app-1' })
    update.mockResolvedValue({})
    slackApi.mockResolvedValue(true)
  })

  it('does not write when the honeypot is filled', async () => {
    find.mockResolvedValue({
      docs: [{ id: 'job-1', title: 'Bartender', location: { name: 'Lawrenceville' } }],
    })
    const result = await submitJobApplication({ ...valid(), companyUrlHp: 'bot' })
    expect(result).toEqual({ ok: true })
    expect(create).not.toHaveBeenCalled()
  })

  it('reads the opening anonymously and writes with the system override', async () => {
    find.mockImplementation(async (args: { collection: string }) =>
      args.collection === 'jobs'
        ? { docs: [{ id: 'job-1', title: 'Bartender', location: { name: 'Lawrenceville' } }] }
        : { docs: [] },
    )
    const result = await submitJobApplication(valid())
    expect(result).toEqual({ ok: true })
    const jobsRead = find.mock.calls.find(([args]) => args.collection === 'jobs')
    expect(jobsRead?.[0]).toMatchObject({ overrideAccess: false })
    expect(create).toHaveBeenCalledTimes(1)
    expect(create.mock.calls[0][0]).toMatchObject({ overrideAccess: true })
  })

  it('rejects an inactive or missing opening', async () => {
    find.mockResolvedValue({ docs: [] })
    const result = await submitJobApplication(valid())
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/no longer listed/)
    expect(create).not.toHaveBeenCalled()
  })

  it('acknowledges concurrent exact retries but sends only one notification; changed content is distinct', async () => {
    const records = new Map<string, Record<string, unknown>>()
    find.mockImplementation(async ({ collection, where }) => ({
      docs:
        collection === 'jobs'
          ? [{ id: 'job-1', title: 'Bartender', location: { name: 'Lawrenceville' } }]
          : records.has(where.submissionKey.equals)
            ? [records.get(where.submissionKey.equals)]
            : [],
    }))
    create.mockImplementation(async ({ data }) => {
      if (records.has(data.submissionKey)) throw { code: 11000 }
      const doc = { id: `record-${records.size}`, ...data }
      records.set(data.submissionKey, doc)
      return doc
    })
    expect(
      await Promise.all([submitJobApplication(valid()), submitJobApplication(valid())]),
    ).toEqual([{ ok: true }, { ok: true }])
    expect(records.size).toBe(1)
    // One Slack ping and one jobs@ email per saved application.
    expect(afterFns).toHaveLength(2)
    await afterFns[0]()
    expect(slackApi).toHaveBeenCalledTimes(1)
    expect(
      await submitJobApplication({
        ...valid(),
        message: 'A different valid request with additional details.',
      }),
    ).toEqual({ ok: true })
    expect(records.size).toBe(2)
    expect(afterFns).toHaveLength(4)
  })

  it('emails jobs@ the application with Reply-To set to the applicant', async () => {
    find.mockImplementation(async (args: { collection: string }) => ({
      docs:
        args.collection === 'jobs'
          ? [{ id: 'job-1', title: 'Bartender', location: { name: 'Lawrenceville' } }]
          : [],
    }))
    expect(await submitJobApplication(valid())).toEqual({ ok: true })
    await afterFns[1]()
    expect(sendEmail).toHaveBeenCalledTimes(1)
    const message = sendEmail.mock.calls[0][0]
    expect(message).toMatchObject({ to: 'jobs@lolev.beer', replyTo: 'alex@example.com' })
    expect(message.subject).toContain('Bartender')
    for (const detail of ['Alex Rivera', '412-555-0100', 'Butler Street', 'Lawrenceville']) {
      expect(message.text).toContain(detail)
    }
  })
})
