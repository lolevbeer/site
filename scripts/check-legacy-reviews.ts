/** Read-only: pnpm payload run scripts/check-legacy-reviews.ts */
import { getPayload } from 'payload'
import config from '@/src/payload.config'
import { missingReviewUrls } from '@/src/migrations/recovery/legacy-reviews'

const payload = await getPayload({ config })
const missing = await missingReviewUrls(payload)
console.log(`Beers missing normalized review URLs: ${missing.size}`)
for (const [id, urls] of missing) console.log(`${id}: ${[...urls].join(', ')}`)
process.exit(missing.size ? 1 : 0)
