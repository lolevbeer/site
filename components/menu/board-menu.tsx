'use client'

import { useMemo } from 'react'
import { DraftBeerCard, needsWidePriceColumn } from '@/components/beer/draft-beer-card'
import { Logo } from '@/components/ui/logo'
import { CanCard, EmptyMenu, convertMenuItems, useMenuHour, type MenuItem } from './menu-items'
import {
  useAnimatedList,
  getAnimationClass,
  type AnimatedItem,
} from '@/lib/hooks/use-animated-list'

import { MS_PER_DAY, getDateEST, toESTDate } from '@/lib/utils/date'
import type { Menu } from '@/src/payload-types'
import type { Beer } from '@/lib/types/beer'
import {
  TV_TYPE,
  TV_SAFE_X,
  TV_SAFE_Y,
  TV_COL,
  TV_LOGO_CLASS,
  draftBoardColumns,
} from '@/lib/config/tv-display'
import { OTHER_MENU_CATEGORIES, type OtherMenuCategory } from '@/lib/config/other-menu'
import { LINES_OVERDUE_DAYS } from '@/lib/utils/lines-cleaned'

import { formatPrice, formatPriceText } from '@/lib/utils/formatters'

/**
 * Describe when the draft lines were cleaned ("today", "3 days ago"), counting
 * New York calendar days up to `now`. Returns null without a valid date, when
 * `now` is unknown (server rendering), or once the lines are overdue — a stale
 * date is worse than no date on a customer-facing display.
 *
 * The cleaning's day comes from the instant, not the ISO string's date part:
 * MarkLinesCleanedButton stores the exact time, and an evening cleaning is
 * already the next day in UTC. Counting calendar days, the LINES_OVERDUE_DAYS
 * cutoff can land a day off the admin alert, which counts elapsed days from
 * `Date.now()`.
 */
function formatLinesCleanedDate(
  dateStr: string | null | undefined,
  now: number | null,
): string | null {
  const cleanedAt = dateStr ? Date.parse(dateStr) : NaN
  if (now === null || Number.isNaN(cleanedAt)) return null

  const diffDays = Math.round(
    (toESTDate(getDateEST(now)).getTime() - toESTDate(getDateEST(cleanedAt)).getTime()) /
      MS_PER_DAY,
  )

  if (diffDays >= LINES_OVERDUE_DAYS) return null

  const daysText = diffDays === 0 ? 'today' : `${diffDays} day${diffDays === 1 ? '' : 's'} ago`
  return `Draft lines cleaned ${daysText}`
}

/** Column header for the fullscreen draft grid, with viewport-relative sizing.
 *  Module scope on purpose: declaring it inside render created a new component
 *  type each tick, unmounting/remounting both headers every poll. */
function scaledVh(value: number | `${number}vh`, scale: number): string {
  const numericValue = typeof value === 'number' ? value : Number.parseFloat(value)
  return `${Math.round(numericValue * scale * 100) / 100}vh`
}

function ColumnHeader({
  isOtherMenu,
  displayScale = 1,
  priceColumn,
}: {
  isOtherMenu: boolean
  displayScale?: number
  /** Draft boards only: must match the rows' price columns (see DraftBeerCard). */
  priceColumn?: string
}) {
  return (
    <div
      // Always a dark pill, on light and dark boards alike.
      className="grid items-center bg-[#1d1d1f] text-[#f5f5f7]"
      style={{
        gridTemplateColumns: isOtherMenu
          ? `minmax(0, 1fr) ${scaledVh(TV_COL.price, displayScale)}`
          : draftBoardColumns(priceColumn),
        columnGap: scaledVh(1, displayScale),
        paddingBlock: scaledVh(0.65, displayScale),
        borderRadius: '0.35vh',
      }}
    >
      {!isOtherMenu && <div aria-hidden="true" />}
      <div style={isOtherMenu ? { paddingLeft: scaledVh(1.2, displayScale) } : undefined}>
        {isOtherMenu ? 'Item' : 'Beer'}
      </div>
      {!isOtherMenu && <div className="text-center">ABV</div>}
      {!isOtherMenu && <div className="text-center">Half</div>}
      <div className="text-center">{isOtherMenu ? 'Price' : 'Full'}</div>
    </div>
  )
}

const OTHER_CATEGORY_LABELS = new Map<string, string>(
  OTHER_MENU_CATEGORIES.map(({ value, label }) => [value, label]),
)
const OTHER_CATEGORY_ORDER: string[] = OTHER_MENU_CATEGORIES.map(({ value }) => value)
const UNCATEGORIZED = 'uncategorized'
const SOLD_OUT_OPTION = /^sold\s+(?:out|aht)!?$/i
const TV_COLUMN_GAP = '2.5vw'

interface OtherMenuEntry extends AnimatedItem<MenuItem> {
  accentColor?: string
}

interface OtherMenuGroup {
  key: string
  label?: string
  entries: OtherMenuEntry[]
}

/**
 * Preserve the menu's authored order inside each category. Categories are
 * optional: a wholly uncategorized board stays a single clean list, while a
 * partially categorized board gathers the remainder under "Other".
 */
function groupOtherMenuItems(entries: OtherMenuEntry[]): OtherMenuGroup[] {
  if (!entries.some(({ item }) => item.otherCategory)) {
    return [{ key: 'all', entries }]
  }

  const grouped = new Map<string, OtherMenuEntry[]>()
  for (const entry of entries) {
    const key = entry.item.otherCategory || UNCATEGORIZED
    const group = grouped.get(key)
    if (group) group.push(entry)
    else grouped.set(key, [entry])
  }

  const unknownCategories = Array.from(grouped.keys()).filter(
    (key) => key !== UNCATEGORIZED && !OTHER_CATEGORY_LABELS.has(key),
  )
  const keys = [
    ...OTHER_CATEGORY_ORDER.filter((key) => grouped.has(key)),
    ...unknownCategories,
    ...(grouped.has(UNCATEGORIZED) ? [UNCATEGORIZED] : []),
  ]

  return keys.map((key) => ({
    key,
    label:
      key === UNCATEGORIZED ? 'Other' : OTHER_CATEGORY_LABELS.get(key) || key.replaceAll('-', ' '),
    entries: grouped.get(key) || [],
  }))
}

/** Keep category blocks intact while balancing their item counts across the TV. */
function distributeOtherGroups(groups: OtherMenuGroup[]): OtherMenuGroup[][] {
  if (groups.length === 1) {
    const [group] = groups
    const midpoint = Math.ceil(group.entries.length / 2)
    const leftGroup = { ...group, entries: group.entries.slice(0, midpoint) }
    const rightEntries = group.entries.slice(midpoint)
    return rightEntries.length > 0
      ? [[leftGroup], [{ ...group, entries: rightEntries }]]
      : [[leftGroup]]
  }

  const columns: OtherMenuGroup[][] = [[], []]
  const columnSizes = [0, 0]
  for (const group of groups) {
    const columnIndex = columnSizes[0] <= columnSizes[1] ? 0 : 1
    columns[columnIndex].push(group)
    columnSizes[columnIndex] += group.entries.length
  }
  return columns
}

function OtherThingRow({
  entry,
  animated,
  displayScale,
}: {
  entry: OtherMenuEntry
  animated: boolean
  displayScale: number
}) {
  const { item, state, accentColor } = entry
  const options = item.options?.filter((option) => !SOLD_OUT_OPTION.test(option))
  const soldOut = options?.length !== item.options?.length
  const itemColor = soldOut ? undefined : accentColor

  return (
    <div
      className={`grid min-w-0 items-baseline ${animated ? getAnimationClass(state) : ''}`}
      style={{
        gridTemplateColumns: `minmax(0, 1fr) ${scaledVh(TV_COL.price, displayScale)}`,
        columnGap: scaledVh(1, displayScale),
        paddingInline: scaledVh(1.2, displayScale),
      }}
      role="listitem"
    >
      <div className="min-w-0">
        <div
          className="flex min-w-0 flex-wrap items-baseline"
          style={{ columnGap: scaledVh(1, displayScale) }}
        >
          <h4
            className={`break-words font-bold leading-tight transition-colors duration-500 ${soldOut ? 'text-foreground-muted' : ''}`}
            style={{ fontSize: scaledVh(2.8, displayScale), color: itemColor }}
          >
            {item.name}
          </h4>
          {soldOut && (
            <span
              className="font-bold uppercase tracking-[0.12em] text-foreground-muted"
              style={{ fontSize: scaledVh(1.15, displayScale) }}
            >
              Sold aht
            </span>
          )}
        </div>
        {options && options.length > 0 && (
          <p
            className="break-words text-foreground-muted"
            style={{ fontSize: scaledVh(TV_TYPE.body, displayScale), lineHeight: 1.35 }}
          >
            {options.join(' · ')}
          </p>
        )}
      </div>
      <div
        className={`text-right font-bold tabular-nums transition-colors duration-500 ${soldOut ? 'text-foreground-muted line-through' : ''}`}
        style={{ fontSize: scaledVh(3.4, displayScale), color: itemColor }}
      >
        {formatPriceText(item.pricing.draftPriceText) || formatPrice(item.pricing.draftPrice)}
      </div>
    </div>
  )
}

function OtherThingsBoard({
  items,
  animated,
  itemColors,
}: {
  items: AnimatedItem<MenuItem>[]
  animated: boolean
  itemColors?: string[]
}) {
  const entries = items.map((entry, index) => ({
    ...entry,
    accentColor: itemColors?.[index],
  }))
  const columns = distributeOtherGroups(groupOtherMenuItems(entries))
  const rowsPerColumn = Math.max(
    ...columns.map((groups) => groups.reduce((total, group) => total + group.entries.length, 0)),
  )
  // Six rows per column is the full-board baseline. Sparse boards grow in
  // direct proportion to the missing rows, capped so a one-item board remains
  // balanced and long option lines still have room to wrap.
  const displayScale = Math.min(2.25, Math.max(1, 6 / rowsPerColumn))
  const columnClass = columns.length === 1 ? 'grid-cols-1' : 'grid-cols-2'

  return (
    <div className="flex h-full min-w-0 max-w-none flex-col" data-other-things-board>
      <div
        className={`grid flex-shrink-0 ${columnClass} font-bold uppercase tracking-wider`}
        style={{
          columnGap: TV_COLUMN_GAP,
          marginBottom: scaledVh(1.4, displayScale),
          fontSize: scaledVh(TV_TYPE.label, displayScale),
        }}
      >
        {columns.map((_, columnIndex) => (
          <ColumnHeader key={columnIndex} isOtherMenu displayScale={displayScale} />
        ))}
      </div>

      <div
        className={`grid min-h-0 min-w-0 flex-1 ${columnClass}`}
        style={{ columnGap: TV_COLUMN_GAP }}
      >
        {columns.map((groups, columnIndex) => (
          <div
            key={columnIndex}
            className="flex min-h-0 min-w-0 flex-col"
            style={{ gap: scaledVh(2.2, displayScale) }}
            role="list"
          >
            {groups.map((group) => (
              <section
                key={group.key}
                className="flex min-w-0 flex-col"
                style={{
                  flexGrow: group.entries.length,
                  gap: scaledVh(1, displayScale),
                }}
                data-other-category={group.key}
              >
                {group.label && (
                  <h3
                    className="border-b border-border font-bold uppercase tracking-[0.14em] text-foreground-muted"
                    style={{
                      paddingBottom: scaledVh(0.6, displayScale),
                      fontSize: scaledVh(1.35, displayScale),
                    }}
                  >
                    {group.label}
                  </h3>
                )}
                <div
                  className="flex min-w-0 flex-1 flex-col justify-evenly"
                  style={{ gap: scaledVh(1.35, displayScale) }}
                >
                  {group.entries.map((entry) => (
                    <OtherThingRow
                      key={entry.key}
                      entry={entry}
                      animated={animated}
                      displayScale={displayScale}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

interface BoardMenuProps {
  menu: Menu
  /** Enable enter/exit animations for live updates */
  animated?: boolean
  /** Random colors to apply to items (dark mode only; the display re-seeds them every 30s) */
  itemColors?: string[]
  /** Hide header when embedding in another component */
  hideHeader?: boolean
  /** Animate the generated can-rotation sprite sheet on can cards. Only enabled
   *  on /m/ menu displays (captive hardware, cached); public pages keep the
   *  flat image to spare mobile visitors the larger sprite-sheet download. */
  labelVideos?: boolean
}

/** Stable key extractor for useAnimatedList — module-level so the hook's memos can skip work */
const getMenuItemKey = (item: MenuItem) => item.variant

export function BoardMenu({
  menu,
  animated = false,
  itemColors,
  hideHeader = false,
  labelVideos = false,
}: BoardMenuProps) {
  const menuType = menu.type === 'cans' ? 'cans' : 'draft'
  const title = menuType === 'draft' ? 'Draft' : 'Cans'
  const now = useMenuHour()
  const displayItems = useMemo(() => convertMenuItems(menu, labelVideos), [menu, labelVideos])
  // Memoized: the display re-renders when stream data changes (Ably invalidate
  // and/or usePolling: 10s warm / 30s idle, or 120s safety net while Ably is
  // connected), but this text changes once a day at most. It follows the hourly
  // clock `now`, so a display left running rolls over at midnight; `now` is
  // null while server rendering, so the note is left out of server HTML and
  // hydration always matches.
  const menuLocation = typeof menu.location === 'object' ? menu.location : null
  const linesCleanedText = useMemo(
    () =>
      menu.type === 'draft' ? formatLinesCleanedDate(menuLocation?.linesLastCleaned, now) : null,
    [menu.type, menuLocation?.linesLastCleaned, now],
  )

  // Animated items for live updates (only when animated prop is true)
  const animatedItems = useAnimatedList(displayItems, {
    getKey: getMenuItemKey,
    exitDuration: 500,
  })

  const itemsToRender = animated
    ? animatedItems
    : displayItems.map((item) => ({ item, state: 'stable' as const, key: item.variant }))

  return (
    <section className="h-full flex flex-col bg-background overflow-hidden">
      {/* Header row with Lolev Beer, menu title, and logo aligned */}
      {!hideHeader && (
        <div
          className="flex items-center flex-shrink-0"
          style={{ padding: `${TV_SAFE_Y} ${TV_SAFE_X}`, marginBottom: '0.5vh' }}
        >
          <div className="flex-1">
            <span className="font-bold text-foreground-muted" style={{ fontSize: TV_TYPE.title }}>
              Lolev Beer
            </span>
          </div>
          <div className="flex-1 text-center">
            <h2 className="font-bold" style={{ fontSize: TV_TYPE.title }}>
              {menu.name || title}
            </h2>
            {linesCleanedText && (
              <p
                className="text-foreground-muted"
                style={{ fontSize: TV_TYPE.badge, marginTop: '0.5vh' }}
              >
                {linesCleanedText}
              </p>
            )}
          </div>
          <div className="flex-1 flex justify-end">
            <Logo className={TV_LOGO_CLASS} />
          </div>
        </div>
      )}
      {/* Bottom inset matches the header's top inset, so the last row of prices
            doesn't sit flush against the bottom bezel — and, with TV_SAFE_X on
            the sides, keeps the whole board inside a 3% overscan crop. The 1fr
            grid rows absorb it by shrinking the cans slightly. */}
      <div className="w-full flex-1 flex flex-col" style={{ padding: `0 0 ${TV_SAFE_Y} 0` }}>
        <div className="flex-1 overflow-y-auto" style={{ padding: `0 ${TV_SAFE_X}` }}>
          {itemsToRender.length > 0 ? (
            menu.type === 'other' ? (
              <OtherThingsBoard items={itemsToRender} animated={animated} itemColors={itemColors} />
            ) : menuType === 'draft' ? (
              // Split items into two columns: 1-6 left, 7-12 right (column-first ordering)
              (() => {
                const midpoint = Math.ceil(itemsToRender.length / 2)
                const columns = [itemsToRender.slice(0, midpoint), itemsToRender.slice(midpoint)]
                // One width for every row, so the price columns stay aligned.
                const priceColumn = itemsToRender.some(({ item }) =>
                  needsWidePriceColumn(item.pricing),
                )
                  ? TV_COL.priceWide
                  : TV_COL.price

                return (
                  <div className="flex h-full min-w-0 max-w-none flex-col" suppressHydrationWarning>
                    <div
                      className="grid flex-shrink-0 grid-cols-2 font-bold uppercase tracking-wider"
                      style={{
                        columnGap: TV_COLUMN_GAP,
                        marginBottom: '0.8vh',
                        fontSize: TV_TYPE.label,
                      }}
                    >
                      {columns.map((_, columnIndex) => (
                        <ColumnHeader
                          key={columnIndex}
                          isOtherMenu={false}
                          priceColumn={priceColumn}
                        />
                      ))}
                    </div>
                    {/* Always two columns: boards are 16:9 TVs (see tv-display.ts). */}
                    <div
                      className="grid min-h-0 min-w-0 flex-1 grid-cols-2"
                      style={{ gap: TV_COLUMN_GAP }}
                    >
                      {columns.map((items, columnIndex) => (
                        <div
                          key={columnIndex}
                          className="flex min-h-0 min-w-0 flex-col justify-between"
                          role="list"
                        >
                          {items.map(({ item, state, key }, idx) => (
                            <div
                              key={key}
                              className={`min-w-0 flex-none ${animated ? getAnimationClass(state) : ''}`}
                              role="listitem"
                            >
                              <DraftBeerCard
                                beer={item as unknown as Beer}
                                now={now}
                                showTapAndPrice
                                showRating
                                accentColor={itemColors?.[columnIndex * midpoint + idx]}
                                priceColumn={priceColumn}
                              />
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })()
            ) : (
              /* Two equal 1fr rows that split the available height, rather than
                   a fixed per-tile vh budget. Tiles used to be sized 28vh image +
                   vh-scaled text; once the column count grew past ~12 cans the
                   names wrapped to two lines, each tile outgrew its fixed track,
                   and the extra height was silently clipped by the section's
                   overflow-hidden (the scroll container never saw it). Rows of
                   minmax(0,1fr) plus a flex-1 can image mean wrapping costs
                   image height instead of overflowing, at any item count. */
              <div
                className="grid gap-x-4 max-w-none h-full"
                style={{
                  gridTemplateColumns: `repeat(${Math.ceil(itemsToRender.length / 2)}, 1fr)`,
                  gridTemplateRows: 'repeat(2, minmax(0, 1fr))',
                  rowGap: '2vh',
                }}
                suppressHydrationWarning
              >
                {itemsToRender.map(({ item, state, key }, idx) => (
                  <div key={key} className={`min-h-0 ${animated ? getAnimationClass(state) : ''}`}>
                    <CanCard item={item} now={now} fullscreen accentColor={itemColors?.[idx]} />
                  </div>
                ))}
              </div>
            )
          ) : (
            <EmptyMenu menuType={menuType} />
          )}
        </div>
      </div>
    </section>
  )
}
