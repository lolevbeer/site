/**
 * Square's side of an invoice, for tests: answers the calls lib/square/client.ts
 * makes, repeats an answer for a repeated idempotency key, and refuses a key
 * reused with a different body, as Square does.
 */
import crypto from 'node:crypto'
import { vi } from 'vitest'
import type { SquareInvoice } from '@/lib/square/client'

export const SQUARE_ENV = {
  SQUARE_ACCESS_TOKEN: 'test-token',
  SQUARE_ENVIRONMENT: 'production',
  SQUARE_LOCATION_ID: 'test-location',
  SQUARE_WEBHOOK_SIGNATURE_KEY: 'test-signature-key',
  SQUARE_WEBHOOK_URL: 'https://example.test/api/square-webhook',
}

export interface SquareCall {
  path: string
  body: Record<string, unknown>
}

export function fakeSquare() {
  const invoices = new Map<string, SquareInvoice>()
  const calls: SquareCall[] = []
  const answers = new Map<string, { body: string; answer: object }>()
  /** Set one to make the next call to a path ending in it fail. */
  const failures = new Map<string, () => Response | Promise<Response>>()

  function handle(path: string, body: Record<string, unknown>): object {
    if (path === 'customers/search') return {}
    if (path === 'customers') return { customer: { id: 'customer-1' } }
    if (path === 'orders') return { order: { id: 'order-1' } }
    if (path === 'invoices') {
      const invoice = { id: `square-${invoices.size + 1}`, version: 0, status: 'DRAFT' }
      invoices.set(invoice.id, invoice)
      return { invoice }
    }
    const id = path.split('/')[1]
    if (path.endsWith('/publish')) {
      set(id, { status: 'UNPAID', invoice_number: '000042', public_url: 'https://pay.test/42' })
      return { invoice: invoices.get(id) }
    }
    throw new Error(`Unexpected call to ${path}, ${JSON.stringify(body)}`)
  }

  function set(id: string, change: Partial<SquareInvoice>) {
    const now = invoices.get(id)!
    invoices.set(id, { ...now, version: now.version + 1, ...change })
  }

  const fetchStub = vi.fn(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname.replace('/v2/', '')
    await Promise.resolve()
    for (const [ending, fail] of failures) {
      if (path.endsWith(ending)) {
        failures.delete(ending)
        return fail()
      }
    }
    if (init.method === 'GET') {
      const invoice = invoices.get(path.split('/')[1])
      return invoice ? Response.json({ invoice }) : Response.json({}, { status: 404 })
    }
    const body = JSON.parse(String(init.body)) as Record<string, unknown>
    const key = body.idempotency_key as string | undefined
    const earlier = key ? answers.get(key) : undefined
    if (earlier) {
      return earlier.body === init.body
        ? Response.json(earlier.answer)
        : Response.json({ errors: [{ code: 'IDEMPOTENCY_KEY_REUSED' }] }, { status: 400 })
    }
    calls.push({ path, body })
    const answer = handle(path, body)
    if (key) answers.set(key, { body: String(init.body), answer })
    return Response.json(answer)
  })

  return {
    calls,
    failures,
    fetch: fetchStub,
    set,
    remove: (id: string) => invoices.delete(id),
    /** Pay part of it, or all of it with status PAID. */
    pay: (id: string, cents: number, status: 'PAID' | 'PARTIALLY_PAID') =>
      set(id, {
        status,
        updated_at: '2027-01-05T15:00:00Z',
        payment_requests: [{ total_completed_amount_money: { amount: cents } }],
      }),
  }
}

/** A webhook request as Square signs it. */
export function squareWebhook(type: string, invoiceId: string, key?: string): Request {
  const body = JSON.stringify({ event_id: 'e1', type, data: { type: 'invoice', id: invoiceId } })
  const signature = crypto
    .createHmac('sha256', key ?? SQUARE_ENV.SQUARE_WEBHOOK_SIGNATURE_KEY)
    .update(SQUARE_ENV.SQUARE_WEBHOOK_URL + body)
    .digest('base64')
  return new Request('http://localhost/api/square-webhook', {
    method: 'POST',
    body,
    headers: { 'x-square-hmacsha256-signature': signature },
  })
}
