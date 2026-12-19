'use client'

import { useEffect, useRef, useState } from 'react'
import { useField, Button, Banner, FieldDescription } from '@payloadcms/ui'
import { logger } from '@/lib/utils/logger'
import type { UntappdSearchResult as SearchResult } from '@/src/app/api/untappd/route'

export function UntappdFetcher() {
  const { value: beerName } = useField<string>({ path: 'name' })
  const { value: untappdUrl, setValue: setUntappdUrl } = useField<string>({ path: 'untappd' })
  const { setValue: setUntappdRating } = useField<number>({ path: 'untappdRating' })
  const { setValue: setUntappdRatingCount } = useField<number>({ path: 'untappdRatingCount' })
  const { value: existingReviews, setValue: setPositiveReviews } = useField<
    Array<{ url?: string }>
  >({ path: 'positiveReviews' })

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searchResults, setSearchResults] = useState<SearchResult[] | null>(null)

  // The URL in the form right now, or null once the form is gone. A rating only
  // applies if this still matches the URL it was fetched for.
  const currentUrl = useRef<string | null | undefined>(untappdUrl)
  useEffect(() => {
    currentUrl.current = untappdUrl
    return () => {
      currentUrl.current = null
    }
  }, [untappdUrl])

  const handleSearch = async () => {
    if (!beerName) {
      setError('Beer name is required to search Untappd')
      return
    }

    setLoading(true)
    setError(null)
    setSearchResults(null)

    try {
      const response = await fetch(`/api/untappd?action=search&q=${encodeURIComponent(beerName)}`)
      const data = await response.json()

      if (!response.ok) {
        setError(data.error || 'Failed to search Untappd')
        return
      }

      if (data.results.length === 0) {
        setError('No results found on Untappd for "lolev ' + beerName + '"')
        return
      }

      if (data.results.length === 1) {
        // Auto-select single result
        const result = data.results[0]
        setUntappdUrl(result.url)
        setSearchResults(null)
        // Fetch rating for the selected URL
        await fetchRating(result.url)
      } else {
        // Show multiple results for selection
        setSearchResults(data.results)
      }
    } catch (err) {
      setError('Failed to connect to Untappd')
      logger.error('Error occurred', err)
    } finally {
      setLoading(false)
    }
  }

  const handleSelectResult = async (result: SearchResult) => {
    setUntappdUrl(result.url)
    setSearchResults(null)
    await fetchRating(result.url)
  }

  const fetchRating = async (url?: string) => {
    const targetUrl = url || untappdUrl
    if (!targetUrl) {
      setError('No Untappd URL set')
      return
    }
    // A URL just picked from search reaches the field only on the next render.
    currentUrl.current = targetUrl

    setLoading(true)
    setError(null)

    try {
      const response = await fetch(
        `/api/untappd?action=rating&url=${encodeURIComponent(targetUrl)}`,
      )
      const data = await response.json()
      if (currentUrl.current !== targetUrl) return

      if (!response.ok) {
        setError(data.error || 'Failed to fetch rating')
        return
      }

      if (data.rating !== null) {
        setUntappdRating(data.rating)
        if (data.ratingCount !== null) {
          setUntappdRatingCount(data.ratingCount)
        }
        if (data.positiveReviews && data.positiveReviews.length > 0) {
          // Merge with existing reviews, using URL as unique key
          const existing = existingReviews || []
          const existingUrls = new Set(existing.map((r: { url?: string }) => r.url).filter(Boolean))
          const newReviews = data.positiveReviews.filter(
            (r: { url?: string }) => r.url && !existingUrls.has(r.url),
          )
          const merged = [...existing, ...newReviews]
          setPositiveReviews(merged)
        }
      } else {
        setError('Could not find rating on page')
      }
    } catch (err) {
      logger.error('Error occurred', err)
      if (currentUrl.current !== targetUrl) return
      setError('Failed to fetch rating')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="field-type">
      {error && (
        <div style={{ marginBottom: '10px' }}>
          <Banner type="danger">{error}</Banner>
        </div>
      )}

      {searchResults && searchResults.length > 1 && (
        <div
          style={{
            marginBottom: '10px',
            padding: '10px',
            background: 'var(--color-bg-secondary)',
            borderRadius: '4px',
          }}
        >
          <p style={{ marginBottom: '8px', fontWeight: 'bold' }}>
            Multiple results found. Select one:
          </p>
          {searchResults.map((result, index) => (
            <span
              key={index}
              style={{ marginRight: '8px', marginBottom: '8px', display: 'inline-block' }}
            >
              <Button buttonStyle="secondary" onClick={() => handleSelectResult(result)}>
                {result.name}
              </Button>
            </span>
          ))}
        </div>
      )}

      <div className="beer-field-actions">
        <Button buttonStyle="secondary" onClick={handleSearch} disabled={loading || !beerName}>
          {loading ? 'Searching...' : 'Search Untappd'}
        </Button>
        {!beerName && (
          <FieldDescription
            path="untappdFetcher"
            description="Enter a beer name on Details & pricing to search."
          />
        )}

        {untappdUrl && (
          <>
            <Button buttonStyle="secondary" onClick={() => fetchRating()} disabled={loading}>
              {loading ? 'Fetching...' : 'Refresh Rating'}
            </Button>

            <Button
              buttonStyle="secondary"
              onClick={() => window.open(`https://untappd.com${untappdUrl}`, '_blank')}
            >
              View on Untappd
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
