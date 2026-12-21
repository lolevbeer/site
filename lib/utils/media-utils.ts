/**
 * Media utility functions
 * Consolidated image/media URL extraction for Payload CMS
 */

import type { CSSProperties } from 'react'
import { normalizeUrl } from './url-utils'

/**
 * Container MIME type for generated can-label sweep videos. Single source of
 * truth shared by the admin recorder (Blob type) and the Media collection's
 * upload allowlist — they must match or uploads 400 after a full recording.
 */
export const LABEL_VIDEO_MIME = 'video/webm'

/**
 * One half of the sine sweep, from leftmost to rightmost, inclusive.
 * Each row runs opposite to the last and shares its endpoint with the next
 * row. 37 renders fill 39 cells, all below the TV's 4096px texture limit.
 */
export const CAN_SPRITE = {
  cols: 13,
  rows: 3,
  frameWidth: 256,
  frameHeight: 320,
  loopMs: 7200,
} as const

/** Identify the layout by the original upload, not a mutable filename or
 * thumbnail. Old 12×6 sheets remain playable without regenerating labels. */
export function canSpriteAnimation(
  media: MediaObject | string | null | undefined,
): CSSProperties | undefined {
  if (!media || typeof media === 'string') return undefined
  const url = getMediaUrl(media)
  if (!url || !/\.(png|webp)($|\?)/i.test(url)) return undefined

  const { frameWidth, frameHeight, loopMs } = CAN_SPRITE
  const compact =
    media.width === CAN_SPRITE.cols * frameWidth && media.height === CAN_SPRITE.rows * frameHeight
  const { cols, rows } = compact ? CAN_SPRITE : { cols: 12, rows: 6 }
  const style = {
    backgroundImage: `url(${url})`,
    backgroundRepeat: 'no-repeat',
    backgroundSize: `${cols * 100}% ${rows * 100}%`,
    aspectRatio: `${frameWidth} / ${frameHeight}`,
  }
  if (compact) {
    // Start facing forward, one quarter-cycle past the leftmost angle.
    const timing = `-${loopMs / 4}ms infinite`
    return {
      ...style,
      animation: `can-sweep-x ${loopMs / rows}ms steps(${cols - 1}) ${timing}, can-sweep-y ${loopMs}ms step-end ${timing}`,
    }
  }

  return {
    ...style,
    animation: `can-sprite-x ${loopMs / rows}ms steps(${cols}) infinite, can-sprite-y ${loopMs}ms steps(${rows}) infinite`,
    ['--can-sprite-x-end' as string]: `${(100 * cols) / (cols - 1)}%`,
    ['--can-sprite-y-end' as string]: `${(100 * rows) / (rows - 1)}%`,
  } as CSSProperties
}

/**
 * Type for Payload Media objects
 * Matches the essential fields from Payload's Media collection
 */
export type MediaSize = 'thumbnail' | 'card' | 'detail'

interface MediaSizeObject {
  url?: string | null
}

interface MediaObject {
  width?: number | null
  height?: number | null
  url?: string | null
  thumbnailURL?: string | null
  variants?: Partial<Record<MediaSize, MediaSizeObject>>
}

/**
 * Get URL from a Payload Media relation field
 * Handles the various states a media field can be in:
 * - null/undefined: returns undefined
 * - string (just an ID, not populated): returns undefined
 * - Media object with url: returns normalized URL
 *
 * Absolute Blob CDN hosts are preserved; other absolute hosts collapse to
 * pathname for environment-agnostic delivery (see normalizeUrl).
 *
 * @param media - The media field value (string ID, Media object, null, or undefined)
 * @param size - Optional Payload image size (thumbnail | card | detail)
 * @returns The normalized URL string, or undefined if not available
 */
export function getMediaUrl(media: unknown, size?: MediaSize): string | undefined {
  if (!media) return undefined

  // Just an ID reference, not a populated Media object
  if (typeof media === 'string') return undefined

  // Check if it's a Media object with a url property
  if (typeof media === 'object' && media !== null && 'url' in media) {
    const obj = media as MediaObject

    // Try the requested size first
    if (size) {
      const sizedUrl = obj.variants?.[size]?.url
      if (sizedUrl) return normalizeUrl(sizedUrl)
    }

    const url = obj.url
    if (!url) return undefined
    return normalizeUrl(url)
  }

  return undefined
}

/**
 * Route a 3D-can texture through Next's image optimizer: the stored label
 * PNGs are ~7 MB (Media keeps the main file as uploaded), while /_next/image at 1920w
 * q75 serves a ~0.7 MB AVIF/WebP. Same-origin, so three.js's TextureLoader
 * (a plain <img>) needs no CORS. 1920 must stay in next.config `images.deviceSizes` (unlisted widths 400) and 75 is in
 * next.config `images.qualities`; Blob hosts are in `remotePatterns`.
 *
 * ponytail: relies on the runtime optimizer (first view per region converts
 * the 7 MB PNG, counted in Vercel image-optimization usage). Ceiling: add an
 * uncropped 1920w WebP 'texture' variant to mediaSharp (Media.ts) + MediaSize and
 * prefer getMediaUrl(media, 'texture'), once existing labels are regenerated.
 * The black/white metalness mask shares q75; if foil edges look soft or ring
 * next to the PNG original, give it a higher listed quality.
 */
export function textureImageUrl(url: string | undefined): string | undefined {
  if (!url) return undefined
  return `/_next/image?url=${encodeURIComponent(url)}&w=1920&q=75`
}

/**
 * Get image URL for a beer, handling various image field formats
 *
 * Supports:
 * - undefined/null/false: returns null (no image)
 * - string: returns normalized URL
 * - true (boolean): returns path to local PNG based on slug/variant
 * - Media object: extracts sized URL when requested, else original
 *
 * @param image - The beer's image field value
 * @param slugOrVariant - Optional slug or variant for local image path fallback
 * @param size - Optional Payload image size (thumbnail | card | detail)
 * @returns The image URL string, or null if not available
 */
export function getBeerImageUrl(
  image: unknown,
  slugOrVariant?: string,
  size?: MediaSize,
): string | null {
  if (!image) return null

  // Already a URL string (from payload-adapter conversion or direct URL)
  if (typeof image === 'string') return normalizeUrl(image)

  // Boolean true means use local PNG file (no Payload size derivatives)
  if (image === true) {
    if (slugOrVariant) return `/images/beer/${slugOrVariant}.png`
    return null
  }

  // Payload Media object: prefer the requested size, fall back to original
  if (typeof image === 'object' && image !== null && 'url' in image) {
    return getMediaUrl(image, size) ?? null
  }

  return null
}

/**
 * Get image URL for a location card image
 * Similar to getMediaUrl but returns null instead of undefined
 *
 * Landscape location photos should omit size (keep original) so square
 * Payload crops do not change composition. Use size only for square UI.
 *
 * @param image - The image field value
 * @param size - Optional Payload image size (thumbnail | card | detail)
 * @returns The normalized URL string, or null if not available
 */
export function getLocationImageUrl(image: unknown, size?: MediaSize): string | null {
  if (!image) return null
  // Legacy callers may pass a bare URL string
  if (typeof image === 'string') return normalizeUrl(image)
  return getMediaUrl(image, size) ?? null
}
