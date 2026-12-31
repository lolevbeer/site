import type { PayloadHandler } from 'payload'
import { createSSEResponse } from '@/src/utils/sse-response'
import { isAdmin } from '@/src/access/roles'

export const recalculateBeerPrices: PayloadHandler = async (req) => {
  const { payload, user } = req

  if (!user) {
    return Response.json({ error: 'Authentication required' }, { status: 401 })
  }

  if (!isAdmin(user)) {
    return Response.json({ error: 'Admin access required' }, { status: 403 })
  }

  const url = new URL(req.url || '', 'http://localhost')
  const dryRun = url.searchParams.get('dryRun') === 'true'

  return createSSEResponse(async (send) => {
    const results = { updated: 0, skipped: 0, errors: 0 }

    try {
      send('status', { message: 'Fetching all beers for recalculation...' })

      const beersResult = await payload.find({
        collection: 'beers',
        limit: 1000,
        depth: 0,
        overrideAccess: false,
        user,
      })

      const action = dryRun ? 'Previewing prices' : 'Recalculating prices'
      send('status', { message: `${action} for ${beersResult.docs.length} beers...` })

      for (const beer of beersResult.docs) {
        try {
          // Half-pour-only beers use manual pricing.
          if (beer.halfPourOnly) {
            send('status', { message: `Skipping ${beer.name} (half pour only)` })
            results.skipped++
            continue
          }

          if (!dryRun) {
            // The beforeChange hook recalculates the derived price fields.
            await payload.update({
              collection: 'beers',
              id: beer.id,
              data: {
                draftPrice: beer.draftPrice,
                fourPack: beer.fourPack,
              },
              overrideAccess: false,
              user,
            })
          }
          results.updated++
          send('status', {
            message: `${dryRun ? 'Would recalculate' : 'Recalculated'}: ${beer.name}`,
          })
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : 'Unknown error'
          send('error', { message: `Error recalculating ${beer.name}: ${message}` })
          results.errors++
        }
      }

      const summary = dryRun
        ? `Preview: ${results.updated} to update`
        : `Complete: ${results.updated} updated`
      send('status', {
        message: `${summary}, ${results.skipped} skipped, ${results.errors} errors`,
      })
      send('complete', { success: true, results, dryRun })
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unknown error'
      send('error', { message })
      send('complete', { success: false, error: message })
    }
  })
}
