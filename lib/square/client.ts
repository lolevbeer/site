/**
 * The few Square API calls rental invoices need, and the webhook signature
 * check. Plain fetch: Square's SDK would be a large dependency for six calls.
 * https://developer.squareup.com/docs/invoices-api/create-publish-invoices
 */
import crypto from 'node:crypto'

const API_VERSION = '2026-12-16'
const TIMEOUT_MS = 10_000
const BASE_URLS = {
  sandbox: 'https://connect.squareupsandbox.com',
  production: 'https://connect.squareup.com',
}

export type SquareEnvironment = keyof typeof BASE_URLS

export interface SquareConfig {
  accessToken: string
  baseUrl: string
  locationId: string
  webhookSignatureKey: string
  webhookUrl: string
  environment: SquareEnvironment
}

/**
 * Null turns invoicing off: a variable is missing, or this is not the
 * production deployment but was given production credentials.
 */
export function squareConfig(env: NodeJS.ProcessEnv = process.env): SquareConfig | null {
  const accessToken = env.SQUARE_ACCESS_TOKEN?.trim()
  const environment = env.SQUARE_ENVIRONMENT?.trim() as SquareEnvironment
  const locationId = env.SQUARE_LOCATION_ID?.trim()
  const webhookSignatureKey = env.SQUARE_WEBHOOK_SIGNATURE_KEY?.trim()
  const webhookUrl = env.SQUARE_WEBHOOK_URL?.trim()
  const baseUrl = BASE_URLS[environment]
  if (!accessToken || !baseUrl || !locationId || !webhookSignatureKey || !webhookUrl) return null
  if (environment === 'production' && env.VERCEL_ENV !== 'production') return null
  return { accessToken, baseUrl, locationId, webhookSignatureKey, webhookUrl, environment }
}

/** The parts of Square's invoice we read. */
export interface SquareInvoice {
  id: string
  version: number
  status: string
  order_id?: string
  invoice_number?: string
  public_url?: string
  updated_at?: string
  payment_requests?: { total_completed_amount_money?: { amount?: number } }[]
}

export class SquareError extends Error {
  constructor(
    message: string,
    /** Square refused it, so trying the same thing again can't work. Otherwise it may have gone through. */
    readonly refused: boolean,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'SquareError'
  }
}

/** Timeout, conflict with a request still running, and rate limit: worth trying again. */
const RETRYABLE_STATUSES = [408, 409, 429]

async function call<T>(
  config: SquareConfig,
  method: 'GET' | 'POST',
  path: string,
  body?: object,
): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${config.baseUrl}/v2/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        'Content-Type': 'application/json',
        'Square-Version': API_VERSION,
      },
      body: body && JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    throw new SquareError('Square did not answer.', false)
  }
  if (response.ok) return (await response.json()) as T

  const { status } = response
  const { errors } = (await response.json().catch(() => ({}))) as {
    errors?: { code?: string; detail?: string }[]
  }
  const details = errors?.map(({ code, detail }) => detail ?? code).join(' ')
  const refused = status >= 400 && status < 500 && !RETRYABLE_STATUSES.includes(status)
  throw new SquareError(details || `Square answered with error ${status}.`, refused, status)
}

/** The customer with this email, or a new one. An existing profile is left as it is. */
export async function findOrCreateCustomer(
  config: SquareConfig,
  customer: { email: string; name: string; company?: string | null },
  key: string,
): Promise<string> {
  const { customers } = await call<{ customers?: { id: string }[] }>(
    config,
    'POST',
    'customers/search',
    { limit: 1, query: { filter: { email_address: { exact: customer.email } } } },
  )
  if (customers?.[0]) return customers[0].id

  const [givenName, ...familyNames] = customer.name.split(/\s+/)
  const created = await call<{ customer: { id: string } }>(config, 'POST', 'customers', {
    idempotency_key: key,
    email_address: customer.email,
    given_name: givenName,
    family_name: familyNames.join(' ') || undefined,
    company_name: customer.company || undefined,
  })
  return created.customer.id
}

/** An open order with the rental as its only line, and no tax. */
export async function createRentalOrder(
  config: SquareConfig,
  { customerId, amountCents }: { customerId: string; amountCents: number },
  key: string,
): Promise<string> {
  const { order } = await call<{ order: { id: string } }>(config, 'POST', 'orders', {
    idempotency_key: key,
    order: {
      location_id: config.locationId,
      customer_id: customerId,
      pricing_options: { auto_apply_discounts: false, auto_apply_taxes: false },
      line_items: [
        {
          name: 'Venue Rental Fee',
          quantity: '1',
          base_price_money: { amount: amountCents, currency: 'USD' },
        },
      ],
    },
  })
  return order.id
}

/** A draft for the full amount. Square emails it, and the reminders, once published. */
export async function createDraftInvoice(
  config: SquareConfig,
  draft: {
    customerId: string
    orderId: string
    title: string
    description: string
    dueDate: string
  },
  key: string,
): Promise<SquareInvoice> {
  const { invoice } = await call<{ invoice: SquareInvoice }>(config, 'POST', 'invoices', {
    idempotency_key: key,
    invoice: {
      location_id: config.locationId,
      order_id: draft.orderId,
      primary_recipient: { customer_id: draft.customerId },
      delivery_method: 'EMAIL',
      title: draft.title,
      description: draft.description,
      payment_requests: [
        {
          request_type: 'BALANCE',
          due_date: draft.dueDate,
          tipping_enabled: false,
          // Days after the due date; 0 is the day itself.
          reminders: [0, 1, 3].map((days) => ({ relative_scheduled_days: days })),
        },
      ],
      accepted_payment_methods: {
        card: true,
        cash_app_pay: true,
        bank_account: false,
        buy_now_pay_later: false,
        square_gift_card: false,
      },
    },
  })
  return invoice
}

export async function publishInvoice(
  config: SquareConfig,
  { id, version }: SquareInvoice,
  key: string,
): Promise<SquareInvoice> {
  const { invoice } = await call<{ invoice: SquareInvoice }>(
    config,
    'POST',
    `invoices/${encodeURIComponent(id)}/publish`,
    { idempotency_key: key, version },
  )
  return invoice
}

/** The invoice as Square has it now; null when it was deleted. */
export async function getInvoice(config: SquareConfig, id: string): Promise<SquareInvoice | null> {
  try {
    const path = `invoices/${encodeURIComponent(id)}`
    return (await call<{ invoice: SquareInvoice }>(config, 'GET', path)).invoice
  } catch (error) {
    if (error instanceof SquareError && error.status === 404) return null
    throw error
  }
}

/** Square signs the exact notification URL followed by the raw body (HMAC-SHA-256, base64). */
export function isSquareSignature(
  config: SquareConfig,
  rawBody: string,
  signature: string | null,
): boolean {
  if (!signature) return false
  const expected = crypto
    .createHmac('sha256', config.webhookSignatureKey)
    .update(config.webhookUrl + rawBody)
    .digest('base64')
  const [a, b] = [Buffer.from(expected), Buffer.from(signature)]
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
