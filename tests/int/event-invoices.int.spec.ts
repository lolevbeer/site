/**
 * Rental invoices from "Create invoice" to a booked event: who may see and send
 * them, one invoice per press, signed webhooks, duplicates, clashes, partial
 * payments, refunds, and the daily check for a webhook that never came.
 * Square and the database are fakes (tests/helpers).
 */
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'
import { LAWRENCEVILLE, seededRates } from '../helpers/booking-rates'
import { fakePayload, type Row } from '../helpers/fake-payload'
import { fakeSquare, SQUARE_ENV, squareWebhook } from '../helpers/fake-square'

let payload: Payload
const slackApi = vi.fn()
vi.mock('payload', () => ({ getPayload: async () => payload }))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('@/src/payload.config', () => ({ default: {} }))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('@/lib/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))
vi.mock('@/src/utils/slack-api', () => ({ slackApi: (...args: unknown[]) => slackApi(...args) }))

import {
  getInvoicePanel,
  previewInvoice,
  retryEventInvoice,
  sendEventInvoice,
  startInvoice,
} from '@/src/actions/event-invoices'
import { GET as checkInvoices } from '@/src/app/api/cron/sync-invoices/route'
import { POST as receiveWebhook } from '@/src/app/api/square-webhook/route'
import { EventInvoices } from '@/src/collections/EventInvoices'
import type { InvoiceInput } from '@/lib/bookings/invoice-draft'
import { squareConfig } from '@/lib/square/client'

const SOURCE = { collection: 'event-inquiries', id: 'inquiry-1' } as const
const KEY = '00000000-0000-4000-8000-000000000001'
const INPUT: InvoiceInput = {
  recipientName: 'Alex Rivera',
  recipientEmail: 'alex@example.org',
  company: '',
  space: 'Terrazzo Room',
  spillover: false,
  rentalCents: 450_00,
  barMinimumCents: null,
  reason: '',
  outsideFoodApproved: false,
}
const hours = { open: '2000-01-01T16:00:00.000Z', close: '2000-01-02T04:00:00.000Z' } // 11 AM-11 PM

let rows: Record<string, Row[]>
let square: ReturnType<typeof fakeSquare>
let roles: string[]
const sendEmail = vi.fn()

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-02T17:00:00Z') })
  for (const [name, value] of Object.entries(SQUARE_ENV)) vi.stubEnv(name, value)
  vi.stubEnv('VERCEL_ENV', 'production')
  vi.stubEnv('CRON_SECRET', 'cron')
  const rates = await seededRates()
  rates.taprooms!.forEach((limit) => (limit.maxGuests = 150))
  rows = {
    'event-inquiries': [
      {
        id: 'inquiry-1',
        name: 'Alex Rivera',
        email: 'alex@example.org',
        status: 'new',
        preferredDate: '2027-03-06T17:00:00.000Z', // a Saturday
        startTime: '17:00',
        duration: '3h',
        taproom: LAWRENCEVILLE,
        headcount: 60,
        drinks: 'host-tab',
        companyPaid: 'no',
        createdAt: '2027-01-01T17:00:00.000Z',
      },
    ],
    locations: [{ id: LAWRENCEVILLE, name: 'Lolev Lawrenceville', saturday: hours }],
  }
  roles = ['event-manager']
  sendEmail.mockReset()
  slackApi.mockReset()
  slackApi.mockResolvedValue(true)
  payload = fakePayload(
    rows,
    {
      auth: async () => ({ user: { id: 'user-1', roles } }),
      findGlobalVersions: async () => ({ docs: [{ id: 'v1', version: rates }] }),
      sendEmail,
    },
    { 'event-invoices': 'sendKey', events: 'invoiceKey' },
  )
  square = fakeSquare()
  vi.stubGlobal('fetch', square.fetch)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

async function send(change: Partial<InvoiceInput> = {}, options: object = {}) {
  const input = { ...INPUT, ...change }
  const preview = await previewInvoice(SOURCE, input)
  const terms = preview.ok ? preview.value.terms : ''
  const request = { input, terms, previewedTerms: terms, sendKey: KEY, sendAnother: false }
  return sendEventInvoice(SOURCE, { ...request, ...options })
}
const invoice = () => rows['event-invoices'][0]
const inquiry = () => rows['event-inquiries'][0]
const events = () => rows.events ?? []
const hook = (type: string) => receiveWebhook(squareWebhook(type, 'square-1'))
const emails = () => sendEmail.mock.calls.map(([email]) => email.subject as string)
const runCheck = () =>
  checkInvoices(
    new NextRequest('http://localhost/api/cron/sync-invoices', {
      headers: { authorization: 'Bearer cron' },
    }),
  )
const addEvent = (event: object) =>
  (rows.events = [
    {
      id: 'other',
      organizer: 'Other party',
      location: LAWRENCEVILLE,
      visibility: 'private',
      date: '2027-03-06T17:00:00.000Z',
      startTime: '2000-01-01T23:00:00.000Z', // 6 PM
      endTime: '2000-01-02T01:00:00.000Z',
      ...event,
    },
  ])

describe('access', () => {
  const allowed = (operation: 'read' | 'create' | 'update' | 'delete', role?: string) =>
    (EventInvoices.access![operation] as (args: unknown) => unknown)({
      req: { user: role ? { roles: [role] } : null },
    })

  it('lets only admins and event managers read, and nobody write by hand', () => {
    expect(allowed('read', 'admin')).toBe(true)
    expect(allowed('read', 'event-manager')).toBe(true)
    for (const role of ['bartender', 'lead-bartender', 'beer-manager', undefined]) {
      expect(allowed('read', role)).toBe(false)
    }
    for (const operation of ['create', 'update', 'delete'] as const) {
      expect(allowed(operation, 'admin')).toBe(false)
    }
  })

  it('refuses every action to other roles', async () => {
    roles = ['bartender']
    await expect(getInvoicePanel(SOURCE)).rejects.toThrow('Unauthorized')
    await expect(startInvoice(SOURCE)).rejects.toThrow('Unauthorized')
    await expect(send()).rejects.toThrow('Unauthorized')
    await expect(retryEventInvoice('x')).rejects.toThrow('Unauthorized')
    expect(square.fetch).not.toHaveBeenCalled()
  })
})

describe('configuration', () => {
  it.each(Object.keys(SQUARE_ENV))('is off without %s', async (name) => {
    vi.stubEnv(name, '')
    expect((await getInvoicePanel(SOURCE)).environment).toBeNull()
    expect(await send()).toEqual({ ok: false, error: 'Square is not set up here.' })
    expect((await hook('invoice.updated')).status).toBe(503)
  })

  it('uses production credentials only on the production deployment', () => {
    const env = { ...SQUARE_ENV, NODE_ENV: 'test' } as const
    expect(squareConfig({ ...env, VERCEL_ENV: 'preview' })).toBeNull()
    expect(squareConfig({ ...env })).toBeNull()
    expect(squareConfig({ ...env, VERCEL_ENV: 'production' })?.baseUrl).toBe(
      'https://connect.squareup.com',
    )
  })
})

describe('sending', () => {
  it('prefills from the inquiry and its quote', async () => {
    expect(await startInvoice(SOURCE)).toMatchObject({
      ok: true,
      value: {
        recipientEmail: 'alex@example.org',
        taproomName: 'Lawrenceville',
        picked: { quote: { space: 'Terrazzo Room', rentalCents: 450_00 } },
      },
    })
  })

  it('sends one rental line, due in 5 days, by card or Cash App Pay', async () => {
    expect(await send()).toMatchObject({ ok: true, value: { sent: { status: 'UNPAID' } } })
    const bodyOf = (path: string) => square.calls.find((call) => call.path === path)!.body
    expect(bodyOf('orders').order).toMatchObject({
      location_id: 'test-location',
      line_items: [
        {
          name: 'Venue Rental Fee',
          quantity: '1',
          base_price_money: { amount: 450_00, currency: 'USD' },
        },
      ],
    })
    expect(bodyOf('orders').order).not.toHaveProperty('taxes')
    expect(bodyOf('invoices').invoice).toMatchObject({
      title: 'Semi-Private Venue Rental - 03/06/2027',
      description: invoice().terms,
      delivery_method: 'EMAIL',
      payment_requests: [
        {
          request_type: 'BALANCE',
          due_date: '2027-01-07',
          tipping_enabled: false,
          reminders: [
            { relative_scheduled_days: 0 },
            { relative_scheduled_days: 1 },
            { relative_scheduled_days: 3 },
          ],
        },
      ],
      accepted_payment_methods: {
        card: true,
        cash_app_pay: true,
        bank_account: false,
        buy_now_pay_later: false,
        square_gift_card: false,
      },
    })
    expect(invoice()).toMatchObject({
      status: 'UNPAID',
      squareInvoiceId: 'square-1',
      invoiceNumber: '000042',
      sentBy: 'user-1',
      rateVersion: 'v1',
    })
    expect(inquiry().invoiceStatus).toBe('UNPAID')
    expect(emails()).toEqual(['Invoice sent: Semi-Private Venue Rental - 03/06/2027'])
    expect(sendEmail.mock.calls[0][0].to).toBe('events@lolev.beer')
  })

  it('sends one invoice for a double click', async () => {
    await Promise.all([send(), send()])
    await send()
    expect(rows['event-invoices']).toHaveLength(1)
    expect(square.calls.filter(({ path }) => path === 'invoices')).toHaveLength(1)
    expect(square.calls.filter(({ path }) => path.endsWith('/publish'))).toHaveLength(1)
    expect(emails()).toHaveLength(1)
  })

  it('carries on with the same invoice after Square goes quiet', async () => {
    square.failures.set('/publish', () => Promise.reject(new Error('timeout')))
    expect(await send()).toMatchObject({ ok: true, value: { sent: { status: 'SENDING' } } })
    expect(await retryEventInvoice(invoice().id)).toMatchObject({
      ok: true,
      value: { status: 'UNPAID', sendError: null },
    })
    expect(square.calls.filter(({ path }) => path === 'invoices')).toHaveLength(1)
  })

  it('says why when Square refuses it', async () => {
    const answer = { errors: [{ detail: 'Bad email.' }] }
    square.failures.set('invoices', () => Response.json(answer, { status: 400 }))
    expect(await send()).toMatchObject({
      value: { sent: { status: 'SEND_FAILED', sendError: 'Bad email.' } },
    })
  })

  it('warns before a second invoice for the same booking', async () => {
    await send()
    const second = { sendKey: KEY.replace(/1$/, '2') }
    expect(await send({}, second)).toEqual({
      ok: true,
      value: { existing: 'Semi-Private Venue Rental - 03/06/2027 (unpaid, $450)' },
    })
    expect(rows['event-invoices']).toHaveLength(1)
    await send({}, { ...second, sendAnother: true })
    expect(rows['event-invoices']).toHaveLength(2)
  })

  it('needs a reason for a different price, bar minimum or space', async () => {
    const error = (change: Partial<InvoiceInput>) => send(change).then((a) => !a.ok && a.error)
    expect(await error({ rentalCents: 300_00 })).toContain('price or bar minimum')
    expect(await error({ barMinimumCents: 500_00 })).toContain('price or bar minimum')
    expect(await error({ spillover: true })).toContain('space')
    expect(await error({ space: 'Made up' })).toBe('Pick a space.')
    expect(square.fetch).not.toHaveBeenCalled()
    await send({ rentalCents: 300_00, reason: 'Repeat customer' })
    expect(invoice()).toMatchObject({ amountCents: 300_00, overrideReason: 'Repeat customer' })
    expect(invoice().quote).toMatchObject({ rentalCents: 450_00 })
  })

  it('needs a reason for short notice', async () => {
    inquiry().preferredDate = '2027-01-09T17:00:00.000Z'
    expect(await send()).toMatchObject({
      ok: false,
      error: expect.stringContaining("Less than 14 days' notice"),
    })
  })

  it('keeps the edited terms, but not ones with another fee', async () => {
    const preview = await previewInvoice(SOURCE, INPUT)
    const terms = preview.ok ? preview.value.terms : ''
    const changed = await send({}, { terms: terms.replace('$450', '$400') })
    expect(changed).toMatchObject({ ok: false, error: expect.stringContaining('must keep') })
    await send({}, { terms: `${terms}\n\nSet up from 4pm.` })
    expect(invoice().terms).toBe(`${terms}\n\nSet up from 4pm.`)
  })
})

describe('sending the wrong thing', () => {
  it('stops when the booking changed after the preview', async () => {
    const preview = await previewInvoice(SOURCE, INPUT)
    const terms = preview.ok ? preview.value.terms : ''
    inquiry().preferredDate = '2027-03-13T17:00:00.000Z' // the next Saturday, same price
    expect(await send({}, { terms, previewedTerms: terms })).toMatchObject({
      ok: false,
      error: expect.stringContaining('changed after this preview'),
    })
    expect(square.fetch).not.toHaveBeenCalled()
  })

  it('never answers a changed invoice with the one saved before it', async () => {
    square.failures.set('/publish', () => Promise.reject(new Error('timeout')))
    await send()
    expect(await send({ rentalCents: 300_00, reason: 'Regular' })).toMatchObject({
      ok: false,
      error: expect.stringContaining('different details'),
    })
    expect(rows['event-invoices']).toHaveLength(1)
    expect(invoice()).toMatchObject({ status: 'SENDING', amountCents: 450_00 })
  })

  it('warns on the linked event about an invoice sent from its inquiry', async () => {
    await send()
    addEvent({ pointOfContact: 'Alex Rivera', email: 'alex@example.org', attendees: 60 })
    inquiry().event = 'other'
    const source = { collection: 'events', id: 'other' } as const
    expect((await getInvoicePanel(source)).invoices).toHaveLength(1)
    const preview = await previewInvoice(source, INPUT)
    const terms = preview.ok ? preview.value.terms : ''
    const sendKey = KEY.replace(/1$/, '2')
    const request = { input: INPUT, terms, previewedTerms: terms, sendKey, sendAnother: false }
    expect(await sendEventInvoice(source, request)).toMatchObject({
      value: { existing: expect.stringContaining('unpaid') },
    })
    expect(rows['event-invoices']).toHaveLength(1)
  })
})

describe('sandbox invoices in a shared database', () => {
  beforeEach(async () => {
    vi.stubEnv('SQUARE_ENVIRONMENT', 'sandbox')
    vi.stubEnv('VERCEL_ENV', 'preview')
    await send()
    expect(invoice()).toMatchObject({ status: 'UNPAID', environment: 'sandbox' })
    square.fetch.mockClear()
    sendEmail.mockClear()
  })
  const goLive = () => {
    vi.stubEnv('SQUARE_ENVIRONMENT', 'production')
    vi.stubEnv('VERCEL_ENV', 'production')
  }

  it('are left alone by production', async () => {
    goLive()
    expect(await (await runCheck()).json()).toMatchObject({ checked: 0 })
    await hook('invoice.updated')
    expect(await retryEventInvoice(invoice().id)).toMatchObject({
      ok: false,
      error: expect.stringContaining('sandbox'),
    })
    expect(square.fetch).not.toHaveBeenCalled()
    expect(sendEmail).not.toHaveBeenCalled()
    expect(invoice().status).toBe('UNPAID')
  })

  it('never book an event or touch the inquiry when paid', async () => {
    square.pay('square-1', 450_00, 'PAID')
    await hook('invoice.payment_made')
    expect(invoice()).toMatchObject({
      status: 'PAID',
      flag: expect.stringContaining('Test payment'),
    })
    expect(events()).toHaveLength(0)
    expect(inquiry().status).toBe('new')
    expect(inquiry().invoiceStatus).toBeUndefined()
    expect(emails()[0]).toContain('TEST')
  })

  it('do not stop or warn about a real invoice', async () => {
    goLive()
    const sendKey = KEY.replace(/1$/, '2')
    expect(await send({}, { sendKey })).toMatchObject({ value: { sent: { status: 'UNPAID' } } })
    expect(rows['event-invoices'][1]).toMatchObject({ environment: 'production' })
  })
})

describe('payment', () => {
  beforeEach(async () => {
    await send()
    sendEmail.mockClear()
  })

  it('rejects a bad signature without asking Square', async () => {
    square.fetch.mockClear()
    const forged = squareWebhook('invoice.payment_made', 'square-1', 'wrong-key')
    expect((await receiveWebhook(forged)).status).toBe(401)
    const unsigned = new Request('http://localhost', { method: 'POST', body: '{}' })
    expect((await receiveWebhook(unsigned)).status).toBe(401)
    expect(square.fetch).not.toHaveBeenCalled()
  })

  it('ignores invoices it did not send', async () => {
    square.fetch.mockClear()
    const other = squareWebhook('invoice.updated', 'square-99')
    expect((await receiveWebhook(other)).status).toBe(200)
    expect(square.fetch).not.toHaveBeenCalled()
  })

  it('books one private event, however many webhooks arrive', async () => {
    square.pay('square-1', 450_00, 'PAID')
    await Promise.all([hook('invoice.payment_made'), hook('invoice.updated')])
    await hook('invoice.payment_made')
    expect(events()).toHaveLength(1)
    expect(events()[0]).toMatchObject({
      organizer: 'Alex Rivera',
      visibility: 'private',
      location: LAWRENCEVILLE,
      space: 'Terrazzo Room',
      date: '2027-03-06T17:00:00.000Z',
      startTime: '2000-01-01T22:00:00.000Z',
      endTime: '2000-01-02T01:00:00.000Z',
      attendees: 60,
      pointOfContact: 'Alex Rivera',
      email: 'alex@example.org',
      otherInfo: 'Rental paid: $450, invoice 000042. Bar minimum: none.',
    })
    expect(inquiry()).toMatchObject({
      status: 'booked',
      event: events()[0].id,
      invoiceStatus: 'PAID',
    })
    expect(invoice()).toMatchObject({
      status: 'PAID',
      paidAt: '2027-01-05T15:00:00Z',
      event: events()[0].id,
    })
    expect(invoice().flag).toBeFalsy()
    expect(emails()).toEqual(['Paid: Semi-Private Venue Rental - 03/06/2027'])
    expect(slackApi).toHaveBeenCalledTimes(1)
  })

  it('uses the event staff already linked instead of making one', async () => {
    addEvent({})
    inquiry().event = 'other'
    square.pay('square-1', 450_00, 'PAID')
    await hook('invoice.payment_made')
    expect(events()).toHaveLength(1)
    expect(inquiry().status).toBe('booked')
    expect(invoice().event).toBe('other')
    expect(invoice().flag).toBeFalsy()
  })

  it('invoices a private event that never had an inquiry, and adds no second one', async () => {
    rows['event-invoices'] = []
    addEvent({ pointOfContact: 'Alex Rivera', email: 'alex@example.org', attendees: 60 })
    const source = { collection: 'events', id: 'other' } as const
    const started = await startInvoice(source)
    // 6 to 8 PM, in the room that fits 60.
    expect(started).toMatchObject({
      value: { request: { startTime: '18:00', hours: 2 }, picked: { reasons: [] } },
    })
    const preview = await previewInvoice(source, INPUT)
    const terms = preview.ok ? preview.value.terms : ''
    const sendKey = KEY.replace(/1$/, '3')
    await sendEventInvoice(source, {
      input: INPUT,
      terms,
      previewedTerms: terms,
      sendKey,
      sendAnother: false,
    })
    square.pay('square-2', 450_00, 'PAID')
    await receiveWebhook(squareWebhook('invoice.payment_made', 'square-2'))
    expect(events()).toHaveLength(1)
    expect(invoice()).toMatchObject({ status: 'PAID', event: 'other' })
    expect(invoice().bookedAt).toBeTruthy()
    expect(inquiry().status).toBe('new')
  })

  it('adds a new event when the linked one is in the trash or gone', async () => {
    addEvent({ deletedAt: '2027-01-03T00:00:00.000Z' })
    inquiry().event = 'other'
    square.pay('square-1', 450_00, 'PAID')
    await hook('invoice.payment_made')
    expect(events()).toHaveLength(2)
    expect(inquiry()).toMatchObject({ status: 'booked', event: events()[1].id })
    expect(invoice().event).toBe(events()[1].id)
  })

  it('flags a linked event that is on another date', async () => {
    addEvent({ date: '2027-02-27T17:00:00.000Z' })
    inquiry().event = 'other'
    square.pay('square-1', 450_00, 'PAID')
    await hook('invoice.payment_made')
    expect(events()).toHaveLength(1)
    expect(invoice().flag).toContain('February 27')
    expect(sendEmail.mock.calls[0][0].text).toContain('Needs attention')
  })

  it('records the payment but does not double-book a taken slot', async () => {
    addEvent({})
    square.pay('square-1', 450_00, 'PAID')
    await hook('invoice.payment_made')
    await hook('invoice.updated')
    expect(events()).toHaveLength(1)
    expect(inquiry().status).toBe('new')
    expect(invoice()).toMatchObject({
      status: 'PAID',
      paidAt: '2027-01-05T15:00:00Z',
      flag: expect.stringContaining('overlaps the private event "Other party"'),
    })
    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(sendEmail.mock.calls[0][0].text).toContain('Needs attention')

    // Staff move the other party, and the daily check finishes the booking.
    events()[0].date = '2027-03-07T17:00:00.000Z'
    await runCheck()
    expect(events()).toHaveLength(2)
    expect(invoice().flag).toBeNull()
  })

  it('leaves a partly paid invoice unbooked', async () => {
    square.pay('square-1', 200_00, 'PARTIALLY_PAID')
    await hook('invoice.payment_made')
    expect(invoice()).toMatchObject({ status: 'PARTIALLY_PAID', paidCents: 200_00 })
    expect(invoice().paidAt).toBeUndefined()
    expect(events()).toHaveLength(0)
    expect(inquiry().status).toBe('new')
  })

  it('flags a refund and leaves the event and inquiry alone', async () => {
    square.pay('square-1', 450_00, 'PAID')
    await hook('invoice.payment_made')
    square.set('square-1', { status: 'REFUNDED' })
    await hook('invoice.refunded')
    expect(invoice()).toMatchObject({ status: 'REFUNDED', flag: expect.stringContaining('Refund') })
    expect(events()).toHaveLength(1)
    expect(inquiry()).toMatchObject({ status: 'booked', invoiceStatus: 'REFUNDED' })
    expect(emails()).toHaveLength(2)
  })

  it('flags an invoice canceled or deleted in Square', async () => {
    square.set('square-1', { status: 'CANCELED' })
    await hook('invoice.canceled')
    expect(invoice()).toMatchObject({ status: 'CANCELED', flag: expect.any(String) })
    square.remove('square-1')
    await hook('invoice.deleted')
    expect(invoice().status).toBe('DELETED')
  })

  it('ignores an answer older than the one it has', async () => {
    invoice().squareVersion = 9
    invoice().status = 'CANCELED'
    square.pay('square-1', 450_00, 'PAID')
    await hook('invoice.payment_made')
    expect(invoice().status).toBe('CANCELED')
    expect(events()).toHaveLength(0)
  })

  it('catches a missed webhook in the daily check, which needs the cron secret', async () => {
    square.pay('square-1', 450_00, 'PAID')
    const anonymous = new NextRequest('http://localhost/api/cron/sync-invoices')
    expect((await checkInvoices(anonymous)).status).toBe(401)
    expect(events()).toHaveLength(0)
    expect(await (await runCheck()).json()).toEqual({ success: true, checked: 1, failed: 0 })
    expect(events()).toHaveLength(1)
    expect(inquiry().status).toBe('booked')
  })

  it('asks Square to send the webhook again when saving fails', async () => {
    square.failures.set('square-1', () => new Response('', { status: 500 }))
    expect((await hook('invoice.updated')).status).toBe(500)
  })
})
