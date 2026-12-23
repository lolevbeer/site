/**
 * Shared Untappd rating display component.
 * Renders the Untappd icon + formatted rating, or nothing when there is no rating.
 */

import { UntappdIcon } from '@/components/icons'
import { formatRating } from '@/lib/utils/formatters'
import { cn } from '@/lib/utils'

interface UntappdRatingProps {
  rating: number | null | undefined
  className?: string
  /** Style overrides (e.g. vh-based sizing for TV displays) */
  style?: React.CSSProperties
  /** Icon style overrides for TV displays */
  iconStyle?: React.CSSProperties
}

export function UntappdRating({
  rating,
  className,
  style,
  iconStyle,
}: UntappdRatingProps) {
  // No "/5" — the Untappd icon already states the scale, and on a TV board
  // those two glyphs cost width on every row.
  if (!rating || rating <= 0) return null

  // Normal inline flow, not flex. As a flex container with `items-end` this
  // aligned the icon by its box edge, because an SVG has no baseline for flex
  // to fall back on — so the icon ended up both taller than the digits beside
  // it and optically higher (measured on the draft board: icon ink 211.3→225.4
  // against digits ~215.4→226.8, centres 2.75px apart). Inline flow lets the
  // browser baseline the icon like a glyph: `1em` ties its size to the
  // surrounding text at any font size, and the small negative `vertical-align`
  // seats it so its optical centre matches the digits'.
  return (
    <span
      className={cn('text-highlight text-sm whitespace-nowrap', className)}
      style={style}
    >
      <UntappdIcon
        className="inline-block h-[1em] w-[1em] mr-[0.25em] align-[-0.14em]"
        style={iconStyle}
      />
      <span className="font-bold">{formatRating(rating)}</span>
    </span>
  )
}
