'use client'

import { useEffect, useMemo, useRef } from 'react'
import Image from 'next/image'
import { useEventsStream } from '@/lib/hooks/use-events-stream'
import { isLiveDisplayReady } from '@/lib/hooks/use-polling'
import { useClockBucket } from '@/lib/hooks/use-clock-bucket'
import { useTodayEST } from '@/lib/hooks/use-today-est'
import { Logo } from '@/components/ui/logo'
import { TapListBanner } from '@/components/ui/tap-list-banner'
import { BoardMenu } from '@/components/menu/board-menu'
import type { BreweryEvent } from '@/lib/types/event'
import type { FoodItem } from '@/src/app/(kiosk)/e/[location]/page'
import type { PayloadMenu } from '@/lib/utils/payload-api'
import { seededLightColors } from '@/lib/utils/seeded-colors'
import { getThemeVars } from '@/lib/utils/display-theme'
import { getTodayEST, toESTDate } from '@/lib/utils/date'
import { formatTime } from '@/lib/utils/formatters'
import { splitRegulars, type RegularCadence, type RegularEvent } from '@/lib/utils/event-regulars'
import {
  TV_TYPE,
  TV_SAFE_X,
  TV_SAFE_Y,
  TV_LOGO_CLASS,
  TV_BADGE_STYLE,
} from '@/lib/config/tv-display'

interface LiveEventsProps {
  /** The resolved location's current slug (never an alias): the events stream polls with it and the taproom link uses it. */
  location: string
  initialEvents: BreweryEvent[]
  initialFood?: FoodItem[]
  cansMenu?: PayloadMenu | null
  initialLocationName: string
}

const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' })
const monthDay = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  month: 'short',
  day: 'numeric',
})

/** Weekday and date for the agenda's day rail, e.g. "Fri" over "Aug 28".
 *
 *  `isToday` is passed in rather than derived here: the caller already knows
 *  which day is today from a single comparison, and deriving it per label
 *  meant recomputing "today" for every group on every poll.
 *
 *  Dates arrive from Payload as `YYYY-MM-DD`, so comparing them against
 *  `getTodayEST()` as plain strings orders and matches them correctly without
 *  building any Date — which is why callers compare directly rather than going
 *  through a helper. The EST anchor matters: these boards are in Pittsburgh but
 *  the server renders in UTC, so using the browser's `new Date()` let the two
 *  sides disagree about the calendar day for five hours every evening, breaking
 *  hydration and mismarking "Today". */
function formatDayLabel(dateStr: string, isToday: boolean): { weekday: string; day: string } {
  const date = toESTDate(dateStr)
  return {
    weekday: isToday ? 'Today' : weekday.format(date),
    day: monthDay.format(date),
  }
}

interface AgendaEntry {
  key: string
  /** Raw `HH:MM` / ISO time, kept only for ordering within a day. */
  sortTime: string
  /** Display time, or "Kitchen" / "All day" when there is no clock time. */
  time: string
  name: string
  kind: 'Food' | 'Event'
  logoUrl?: string
  /** Position in the combined list, which is what indexes the poll's colours. */
  colorIndex: number
}

function AgendaRow({
  time,
  name,
  kind,
  logoUrl,
  accentColor,
}: {
  time: string
  name: string
  kind: 'Food' | 'Event'
  logoUrl?: string
  accentColor?: string
}) {
  return (
    <div className="flex items-baseline w-full" style={{ gap: '2vh' }}>
      {/* Fixed width, right-aligned: times line up as a column whatever their
          length, and "Kitchen" sits where a clock time would. */}
      <span
        className="flex-shrink-0 text-right font-semibold text-foreground-muted tabular-nums"
        style={{ width: '14vh', fontSize: TV_TYPE.eventTime }}
      >
        {time}
      </span>
      <div className="flex items-baseline min-w-0 flex-grow" style={{ gap: '1.5vh' }}>
        {/* One fixed-width slot for a vendor photo, or nothing. Reserving the
            width unconditionally is what gives every name the same left edge
            whether or not the row has a logo. */}
        <span
          className="flex-shrink-0 self-center flex items-center justify-center"
          style={{ width: '4vh', height: '4vh' }}
          aria-hidden
        >
          {logoUrl && (
            <span className="relative rounded-full overflow-hidden bg-muted w-full h-full">
              <Image src={logoUrl} alt="" fill className="object-cover" sizes="48px" />
            </span>
          )}
        </span>
        <h3
          className="font-bold leading-tight truncate transition-colors duration-500"
          style={{ fontSize: TV_TYPE.eventName, color: accentColor }}
        >
          {name}
        </h3>
        {/* A word, not a second icon language. Food used to be a photo
            thumbnail and events a line icon, which made the same vendor look
            like two unrelated things on adjacent rows. */}
        <span
          className="flex-shrink-0 uppercase tracking-wider font-bold text-foreground-muted border border-border rounded"
          style={{ fontSize: TV_TYPE.label, ...TV_BADGE_STYLE, borderRadius: '0.5vh' }}
        >
          {kind}
        </span>
      </div>
    </div>
  )
}

/** Repeating events under the agenda: "Every Tue 5pm · Taco Tuesday". */
const CADENCE_PREFIX: Record<RegularCadence, string> = {
  weekly: 'Every',
  biweekly: 'Every other',
  monthly: 'Monthly',
  // First-and-third Monday and the like: the weekday alone ("Mon 7pm").
  recurring: '',
}

function RegularsStrip({ regulars }: { regulars: RegularEvent[] }) {
  return (
    <section
      aria-label="Regulars"
      className="flex flex-shrink-0 items-baseline w-full border-t border-border"
      style={{ gap: '2vh', paddingTop: '1.2vh' }}
    >
      <h2
        className="flex-shrink-0 uppercase tracking-wider font-bold text-foreground-muted leading-tight"
        style={{ width: '16vh', fontSize: TV_TYPE.eventDay }}
      >
        Regulars
      </h2>
      <ul className="flex flex-wrap min-w-0" style={{ columnGap: '3vh', rowGap: '0.6vh' }}>
        {regulars.map(({ next, cadence }) => (
          <li key={next.id} className="flex items-baseline" style={{ gap: '1vh' }}>
            <span
              className="uppercase tracking-wider font-bold text-foreground-muted tabular-nums"
              style={{ fontSize: TV_TYPE.label }}
            >
              {[CADENCE_PREFIX[cadence], weekday.format(toESTDate(next.date))]
                .filter(Boolean)
                .join(' ')}
              {next.time ? ` ${formatTime(next.time)}` : ''}
            </span>
            <span className="font-bold" style={{ fontSize: TV_TYPE.eventTime }}>
              {next.title}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Retry delay while the page is not ready to reload into. */
const RELOAD_RETRY_MS = 60_000

/**
 * Food rows come only from the page render (the events stream carries
 * events), so a board left running would run out of trucks. Reload once the
 * day changes, after the page checks out (isLiveDisplayReady).
 */
function useReloadOnNewDay(today: string): void {
  const loadedOn = useRef(today)
  useEffect(() => {
    if (today === loadedOn.current) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let cancelled = false
    const attempt = async () => {
      const ready = await isLiveDisplayReady().catch(() => false)
      if (cancelled) return
      if (ready) window.location.reload()
      else timer = setTimeout(attempt, RELOAD_RETRY_MS)
    }
    void attempt()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [today])
}

/**
 * Live-updating events display component for large displays
 */
export function LiveEvents({
  location,
  initialEvents,
  initialFood = [],
  cansMenu,
  initialLocationName,
}: LiveEventsProps) {
  const { events, locationName, theme } = useEventsStream(
    location,
    initialEvents,
    initialLocationName,
  )
  // This board runs for days, so today must be a dependency of everything below
  // that filters or labels by date. Before hydration there is no client clock yet.
  const today = useTodayEST() ?? getTodayEST()
  useReloadOnNewDay(today)

  // Combine events and food into a single sorted list
  type DisplayItem = { type: 'event'; data: BreweryEvent } | { type: 'food'; data: FoodItem }
  // Weekly regulars (Trivia, Taco Tuesday) would fill most of the ten agenda
  // rows; they move to the "Regulars" strip, and only today's occurrence
  // stays on the agenda so tonight is never missing.
  const { agendaEvents, regulars } = useMemo(() => {
    const upcoming = events.filter((e) => e.date >= today)
    const split = splitRegulars(upcoming, { anyCadence: true })
    const regularIds = new Set(split.regulars.flatMap((r) => r.occurrenceIds))
    return {
      agendaEvents: upcoming.filter((e) => !regularIds.has(String(e.id)) || e.date === today),
      regulars: split.regulars,
    }
  }, [events, today])

  const combinedItems = useMemo(() => {
    const items: DisplayItem[] = [
      ...agendaEvents.map((e) => ({ type: 'event' as const, data: e })),
      ...initialFood.map((f) => ({ type: 'food' as const, data: f })),
    ]
    return (
      items
        // The page query filters by date, but this board is left running for
        // days: without a client-side check, everything before today stays on
        // screen after midnight, above the row marked "Today".
        .filter((i) => i.data.date >= today)
        .sort((a, b) => a.data.date.localeCompare(b.data.date))
        .slice(0, 10)
    )
  }, [agendaEvents, initialFood, today])

  /** The items grouped by calendar day, each already resolved to exactly what a
   *  row renders. Grouping is what makes the board answerable at a glance —
   *  "what's on Friday" was previously ten unaligned rows to read — and it also
   *  resolves the pairs that looked like duplicate data: a truck and the event
   *  it is cooking for now sit under one day instead of appearing as two
   *  near-identical rows. Within a day, the kitchen comes first, then events in
   *  time order.
   *
   *  Flattening an event or a food truck into one shape here, rather than
   *  branching at the call site, keeps the two row variants from drifting and
   *  lets each row carry the colour index it was assigned — the render used to
   *  recover that with `combinedItems.indexOf(item)` per row, an O(n) scan
   *  inside an O(n) loop, repeated on every stream refresh for the life of
   *  the display. */
  const dayGroups = useMemo(() => {
    const byDate = new Map<string, AgendaEntry[]>()

    combinedItems.forEach((item, colorIndex) => {
      const entry: AgendaEntry =
        item.type === 'event'
          ? {
              key: `event-${item.data.id || colorIndex}`,
              sortTime: item.data.time || '',
              time: item.data.time ? formatTime(item.data.time) : 'All day',
              name: item.data.title,
              kind: 'Event',
              // No description: the CMS field is internal (staff-only).
              colorIndex,
            }
          : {
              key: `food-${item.data.id || colorIndex}`,
              sortTime: item.data.time || '',
              time: item.data.time ? formatTime(item.data.time) : 'Kitchen',
              name: item.data.vendor,
              kind: 'Food',
              logoUrl: item.data.logoUrl,
              colorIndex,
            }

      const list = byDate.get(item.data.date)
      if (list) list.push(entry)
      else byDate.set(item.data.date, [entry])
    })

    return [...byDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, items]) => ({
        date,
        isToday: date === today,
        // Untimed entries (the kitchen) lead the day, then everything by time.
        items: items.sort((a, b) => {
          if (!a.sortTime !== !b.sortTime) return a.sortTime ? 1 : -1
          return a.sortTime.localeCompare(b.sortTime)
        }),
      }))
  }, [combinedItems, today])

  // Dynamic title based on content
  const hasEvents = events.length > 0
  const hasFood = initialFood.length > 0

  let title: string
  if (hasEvents && hasFood) {
    title = 'Upcoming Food & Events'
  } else if (hasFood) {
    title = 'Upcoming Food'
  } else if (hasEvents) {
    title = 'Upcoming Events'
  } else if (cansMenu) {
    title = 'Cans'
  } else {
    title = 'Upcoming Events'
  }

  // Deterministic light colors that change every 30s of wall-clock time,
  // however often the display polls (dark mode only). Seed 0 until hydrated.
  const colorSeed = useClockBucket(30_000) ?? 0
  const itemColors = useMemo(() => {
    const itemCount = combinedItems.length
    if (itemCount === 0 || theme !== 'dark') return undefined

    return seededLightColors(itemCount, colorSeed)
  }, [combinedItems.length, theme, colorSeed])

  const themeVars = getThemeVars(theme)

  return (
    <div
      // data-board: globals.css stacks boards above the site's dark-mode noise overlay.
      data-board
      className="h-dvh w-screen overflow-hidden flex flex-col bg-background text-foreground"
      style={themeVars}
    >
      <section className="flex-1 min-h-0 flex flex-col bg-background overflow-hidden">
        {/* Header row with Lolev Beer, title, and logo aligned */}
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
              {title}
            </h2>
            <p
              className="text-foreground-muted"
              style={{ fontSize: TV_TYPE.body, marginTop: '0.5vh' }}
            >
              {locationName}
            </p>
          </div>
          <div className="flex-1 flex justify-end">
            <Logo className={TV_LOGO_CLASS} />
          </div>
        </div>
        <div className="w-full flex-1 flex flex-col" style={{ padding: `0 0 ${TV_SAFE_Y} 0` }}>
          <div
            className="flex-1 overflow-y-auto flex flex-col"
            style={{ padding: `0 ${TV_SAFE_X}` }}
          >
            {dayGroups.length > 0 || regulars.length > 0 ? (
              /* One row per day: a fixed day rail, then that day's items. The
                 rail width is what gives every name and time a single left
                 edge — the old layout centred each row independently. */
              <div className="flex flex-col h-full w-full">
                <div
                  // Spread a full week across the screen; a short list stays at the top.
                  className={`flex flex-col min-h-0 w-full ${dayGroups.length >= 6 ? 'flex-1 justify-evenly' : 'justify-start'}`}
                  role="list"
                  aria-label="Upcoming"
                >
                  {dayGroups.map((group) => {
                    const { weekday, day } = formatDayLabel(group.date, group.isToday)
                    return (
                      <div
                        key={group.date}
                        role="listitem"
                        className="flex w-full border-t border-border"
                        style={{ gap: '2vh', paddingTop: '1.2vh', paddingBottom: '1.2vh' }}
                      >
                        <div
                          className={`flex-shrink-0 uppercase tracking-wider font-bold leading-tight ${
                            group.isToday ? 'text-highlight' : 'text-foreground-muted'
                          }`}
                          style={{ width: '16vh', fontSize: TV_TYPE.eventDay }}
                        >
                          <div>{weekday}</div>
                          <div>{day}</div>
                        </div>
                        <div className="flex flex-col flex-grow min-w-0" style={{ gap: '1vh' }}>
                          {group.items.map((item) => (
                            <AgendaRow
                              key={item.key}
                              time={item.time}
                              name={item.name}
                              kind={item.kind}
                              logoUrl={item.logoUrl}
                              accentColor={itemColors?.[item.colorIndex]}
                            />
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
                {regulars.length > 0 && <RegularsStrip regulars={regulars} />}
              </div>
            ) : cansMenu ? (
              <BoardMenu menu={cansMenu} hideHeader />
            ) : (
              <div className="flex items-center justify-center h-full">
                <div className="text-center">
                  <p className="text-foreground-muted" style={{ fontSize: TV_TYPE.emptyState }}>
                    No upcoming food or events scheduled
                  </p>
                  <p
                    className="text-foreground-muted"
                    style={{ fontSize: TV_TYPE.badge, marginTop: '1vh' }}
                  >
                    Check back soon!
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
      {/* Phones only (portrait touch screens); TVs never show it. */}
      <TapListBanner locationSlug={location} label="Open the taproom page" />
    </div>
  )
}
