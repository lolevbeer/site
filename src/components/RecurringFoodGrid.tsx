'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Banner,
  Button,
  ChevronIcon,
  ConfirmationModal,
  Pill,
  RelationshipInput,
  ShimmerEffect,
  Tabs,
  useAuth,
  useModal,
} from '@payloadcms/ui'
// Styles live in RecurringFoodGrid.scss, pulled in via the admin's custom.scss
// (a direct import here would drag SCSS through the vitest pipeline).
import type { ValueWithRelation } from 'payload'
import {
  getActiveLocations,
  getFoodForLocationYear,
  getFoodVendorsByIds,
  getRecurringFoodData,
  setRecurringFoodExclusion,
  setRecurringFoodSchedule,
  type SimpleLocation,
} from '@/src/actions/admin-data'
import { isFoodManager } from '@/src/access/roles'
import { WEEKDAYS_FROM_SUNDAY as days } from '@/lib/types/location'
import {
  RECURRING_YEAR_MAX,
  RECURRING_YEAR_MIN,
  recurringOccurrences as weeks,
  weekOrdinals,
} from '@/src/utils/recurring-food'
import { capitalizeName } from '@/lib/utils/formatters'
import { cn } from '@/lib/utils'
import { getDatesForSlotInYear, toDateKey } from '@/lib/utils/food-dates'
import { logger } from '@/lib/utils/logger'
import type { User } from '@/src/payload-types'

// Derived so the labels can't fall out of index alignment with `days`.
const fullDayLabels = days.map(capitalizeName)
const dayLabels = fullDayLabels.map((label) => label.slice(0, 3))
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
const monthName = new Intl.DateTimeFormat('en-US', { month: 'long' })

type Day = (typeof days)[number]
type Week = (typeof weeks)[number]

type LocationSchedule = Partial<Record<Day, Partial<Record<Week, string | null>>>>
type SchedulesData = Record<string, LocationSchedule>
const EMPTY_SCHEDULE: LocationSchedule = {}

/** Shared empty result, so deriving one keeps a stable identity across renders. */
const EMPTY_SCHEDULES: SchedulesData = {}
type ExclusionsData = Record<string, string[]>
type Location = SimpleLocation

/** Number of filled slots in one location's `{day: {week: vendorId}}` map. */
function countSlots(locationSchedule: LocationSchedule | undefined): number {
  return Object.values(locationSchedule || {}).reduce(
    (total, byWeek) => total + Object.values(byWeek || {}).filter(Boolean).length,
    0,
  )
}

function formatDate(date: Date): string {
  return shortDate.format(date)
}

// Re-exported for the grid's tests, which assert the local-calendar-day keying
// this component relies on.
export { toDateKey } from '@/lib/utils/food-dates'

/**
 * Keys identifying a single in-flight write. Each control locks only on its own
 * key, so one slow save never freezes the rest of the grid.
 */
function scheduleSaveKey(year: number, locationId: string, day: string, week: string): string {
  return `${year}-${locationId}-${day}-${week}`
}

function exclusionSaveKey(locationId: string, dateKey: string): string {
  return `exclusion-${locationId}-${dateKey}`
}

interface GridCellProps {
  label: string
  value: string | null
  onChange: (vendorId: string | null) => void
  cellKey: string
  readOnly?: boolean
}

const GridCell: React.FC<GridCellProps> = ({ label, value, onChange, cellKey, readOnly }) => {
  const handleChange = useCallback(
    (newValue: ValueWithRelation | null) => {
      if (newValue && typeof newValue === 'object' && 'value' in newValue) {
        onChange(newValue.value as string)
      } else {
        onChange(null)
      }
    },
    [onChange],
  )

  const valueWithRelation: ValueWithRelation | null = value
    ? { relationTo: 'food-vendors', value }
    : null

  return (
    <RelationshipInput
      path={`cell-${cellKey}`}
      label={label}
      relationTo={['food-vendors']}
      hasMany={false}
      // No create/edit vendor affordances in cells — both are rare and eat
      // space the (truncated) name needs; manage vendors in their collection.
      // Payload's own SingleValue renders the full name as a hover tooltip.
      allowCreate={false}
      allowEdit={false}
      value={valueWithRelation}
      onChange={handleChange}
      appearance="select"
      size="medium"
      placeholder="Open"
      readOnly={readOnly}
    />
  )
}

interface ScheduledDate {
  date: Date
  dayIndex: number
  weekIndex: number
  vendorId: string
  vendorName?: string
  type: 'recurring' | 'individual'
  foodDocId?: string
}

interface ScheduleMonth {
  name: string
  dates: ScheduledDate[]
  skipped: number
}

interface DatesListProps {
  year: number
  locationId: string
  schedules: SchedulesData
  exclusions: ExclusionsData
  onExclusionChange: (locationId: string, date: string, excluded: boolean) => Promise<void>
  /** Keys of the writes currently in flight; see `exclusionSaveKey` above. */
  pendingKeys: ReadonlySet<string>
  readOnly: boolean
  /** Lets the empty state offer a jump to a year that has schedules. */
  onYearChange: (year: number) => void
  /** Slots this location has in `year - 1`; drives the empty-state hint. */
  previousYearSlots: number
}

const EXCLUSION_MODAL_SLUG = 'confirm-exclusion'

const DatesList: React.FC<DatesListProps> = ({
  year,
  locationId,
  schedules,
  exclusions,
  onExclusionChange,
  pendingKeys,
  readOnly,
  onYearChange,
  previousYearSlots,
}) => {
  const [vendorNames, setVendorNames] = useState<Record<string, string>>({})
  const [individualFoodEvents, setIndividualFoodEvents] = useState<
    ScheduledDate[] | 'loading' | 'error'
  >('loading')
  const [pendingToggle, setPendingToggle] = useState<{
    date: Date
    vendorName: string
    isExcluded: boolean
  } | null>(null)
  const mountedRootRef = useRef<HTMLDivElement | null>(null)
  const { openModal, closeModal } = useModal()

  const locationExclusions = useMemo(
    () => new Set(exclusions[locationId]),
    [exclusions, locationId],
  )
  const locationSchedule = schedules[locationId] ?? EMPTY_SCHEDULE

  const recurringDates = useMemo(() => {
    const dates: ScheduledDate[] = []

    days.forEach((day, dayIndex) => {
      weeks.forEach((week, weekIndex) => {
        const vendorId = locationSchedule[day]?.[week]

        if (vendorId) {
          const yearDates = getDatesForSlotInYear(dayIndex, weekIndex + 1, year)
          yearDates.forEach((date) => {
            dates.push({ date, dayIndex, weekIndex, vendorId, type: 'recurring' })
          })
        }
      })
    })

    return dates
  }, [locationSchedule, year])

  useEffect(() => () => closeModal(EXCLUSION_MODAL_SLUG), [closeModal])

  // LocationGrid remounts for each location/year. Retry only the dated bookings.
  useEffect(() => {
    if (individualFoodEvents !== 'loading') return
    let cancelled = false

    const fetchIndividualEvents = async () => {
      try {
        const foodEvents = await getFoodForLocationYear(locationId, year)
        if (cancelled) return

        const events: ScheduledDate[] = foodEvents.map((doc) => {
          const date = new Date(doc.date)
          return {
            date,
            dayIndex: date.getDay(),
            weekIndex: Math.ceil(date.getDate() / 7) - 1,
            vendorId: doc.vendorId,
            vendorName: doc.vendorName,
            type: 'individual' as const,
            foodDocId: doc.id,
          }
        })
        setIndividualFoodEvents(events)
      } catch (error) {
        if (cancelled) return
        logger.error('Error fetching individual food events:', error)
        setIndividualFoodEvents('error')
      }
    }

    void fetchIndividualEvents()
    return () => {
      cancelled = true
    }
  }, [individualFoodEvents, locationId, year])

  // Keyed on the joined id string, not the array: `recurringDates` gets a fresh
  // identity after every save (including exclusion toggles, which cannot change
  // vendors at all), and refetching identical ids would re-render the list.
  const vendorIdKey = useMemo(
    () => [...new Set(recurringDates.map((d) => d.vendorId))].sort().join(','),
    [recurringDates],
  )
  useEffect(() => {
    if (!vendorIdKey) return

    let cancelled = false
    const fetchVendors = async () => {
      try {
        const names = await getFoodVendorsByIds(vendorIdKey.split(','))
        if (!cancelled) setVendorNames(names)
      } catch (error) {
        if (!cancelled) logger.error('Error fetching vendor names:', error)
      }
    }

    void fetchVendors()
    return () => {
      cancelled = true
    }
  }, [vendorIdKey])

  const requestToggleExclusion = useCallback(
    (date: Date, vendorName: string) => {
      const dateKey = toDateKey(date)
      const isCurrentlyExcluded = locationExclusions.has(dateKey)

      setPendingToggle({ date, vendorName, isExcluded: isCurrentlyExcluded })
      openModal(EXCLUSION_MODAL_SLUG)
    },
    [locationExclusions, openModal],
  )

  const confirmToggleExclusion = useCallback(async () => {
    if (!mountedRootRef.current || !pendingToggle) return

    const dateKey = toDateKey(pendingToggle.date)
    try {
      await onExclusionChange(locationId, dateKey, !pendingToggle.isExcluded)
      closeModal(EXCLUSION_MODAL_SLUG)
      setPendingToggle(null)
    } catch {
      // The parent renders the actionable error and restores server state.
    }
  }, [pendingToggle, locationId, onExclusionChange, closeModal])

  const cancelToggleExclusion = useCallback(() => {
    closeModal(EXCLUSION_MODAL_SLUG)
    setPendingToggle(null)
  }, [closeModal])

  // There is only one recurring slot per day, but several one-offs can overlap it.
  // Count each booking, and offer one jump per conflict date.
  const calendar = useMemo(() => {
    if (!Array.isArray(individualFoodEvents)) return individualFoodEvents

    const scheduledDates = [...recurringDates, ...individualFoodEvents].sort(
      (a, b) => a.date.getTime() - b.date.getTime(),
    )
    const months = new Map<number, ScheduleMonth>()
    const bookings = new Map<string, ScheduledDate[]>()
    for (const item of individualFoodEvents) {
      const key = toDateKey(item.date)
      const booked = bookings.get(key) ?? []
      booked.push(item)
      bookings.set(key, booked)
    }

    const conflicts = new Map<string, ScheduledDate[]>()
    for (const item of scheduledDates) {
      const index = item.date.getMonth()
      let month = months.get(index)
      if (!month) {
        month = { name: monthName.format(item.date), dates: [], skipped: 0 }
        months.set(index, month)
      }
      month.dates.push(item)
      if (item.type === 'individual') continue

      const key = toDateKey(item.date)
      const booked = bookings.get(key)
      if (locationExclusions.has(key)) month.skipped++
      else if (booked) conflicts.set(key, [item, ...booked])
    }
    return { months: [...months.values()], conflicts }
  }, [recurringDates, individualFoodEvents, locationExclusions])

  if (calendar === 'loading') return <div role="status">Loading food bookings…</div>
  if (calendar === 'error') {
    return (
      <Banner type="warning" className="recurring-food-grid__conflicts">
        Could not load food bookings for {year}. Booking counts and conflicts are unavailable.
        <Button buttonStyle="secondary" onClick={() => setIndividualFoodEvents('loading')}>
          Retry
        </Button>
      </Banner>
    )
  }

  const { months, conflicts } = calendar

  function vendorLabel(item: ScheduledDate) {
    return item.vendorName || vendorNames[item.vendorId] || '…'
  }

  function showConflict(key: string) {
    const row = mountedRootRef.current?.querySelector<HTMLButtonElement>(
      `[data-recurring-date="${key}"]`,
    )
    const month = row?.closest('details')
    if (!row || !month) return
    month.open = true
    // Disabled rows cannot take focus, so give viewers the open month's summary.
    if (row.disabled) {
      month.querySelector('summary')?.focus()
      row.scrollIntoView({ block: 'nearest' })
    } else {
      row.focus()
    }
  }

  const restoring = Boolean(pendingToggle?.isExcluded)
  const exclusionModal = (
    <ConfirmationModal
      modalSlug={EXCLUSION_MODAL_SLUG}
      heading={restoring ? 'Restore food date' : 'Skip food date'}
      body={
        pendingToggle
          ? `Are you sure you want to ${restoring ? 'restore' : 'skip'} "${pendingToggle.vendorName}" on ${formatDate(pendingToggle.date)}?`
          : ''
      }
      confirmLabel={restoring ? 'Restore' : 'Skip'}
      onConfirm={confirmToggleExclusion}
      onCancel={cancelToggleExclusion}
    />
  )

  if (months.length === 0) {
    return (
      <div ref={mountedRootRef} className="recurring-food-grid__empty">
        {exclusionModal}
        <div>No vendors scheduled for {year}.</div>
        {previousYearSlots > 0 && (
          <>
            <span>
              {previousYearSlots} slot{previousYearSlots === 1 ? '' : 's'} scheduled for {year - 1}.
            </span>
            <Button buttonStyle="secondary" onClick={() => onYearChange(year - 1)}>
              View {year - 1}
            </Button>
          </>
        )}
      </div>
    )
  }

  return (
    <div ref={mountedRootRef} className="recurring-food-grid__dates">
      {exclusionModal}
      {conflicts.size > 0 && (
        <Banner type="warning" className="recurring-food-grid__conflicts">
          <strong>Conflicts ({conflicts.size})</strong>
          {[...conflicts].map(([key, items]) => {
            const date = formatDate(items[0].date)
            const names = items.map(vendorLabel).join(' + ')
            return (
              <Button
                key={key}
                buttonStyle="secondary"
                aria-label={`Show ${date} conflict: ${names}`}
                tooltip={names}
                onClick={() => showConflict(key)}
              >
                {date}
              </Button>
            )
          })}
        </Banner>
      )}
      <h2 className="recurring-food-grid__dates-heading">
        Dates &amp; skips
        <span>{year}</span>
        {!readOnly && <span>Open a month to skip or restore a date.</span>}
      </h2>
      <div className="recurring-food-grid__dates-list">
        {months.map(({ name, dates, skipped }) => (
          <details key={name} className="recurring-food-grid__month">
            <summary>
              {name}
              <span className="sr-only"> {year}</span>{' '}
              <Pill pillStyle="light" size="small">
                {dates.length - skipped}
                <span className="sr-only"> booked</span>
              </Pill>{' '}
              {skipped > 0 && <span className="recurring-food-grid__skips">{skipped} skipped</span>}
            </summary>
            <div className="recurring-food-grid__month-dates">
              {dates.map((item) => {
                const key = toDateKey(item.date)
                const isIndividual = item.type === 'individual'
                const excluded = !isIndividual && locationExclusions.has(key)
                const isPending = pendingKeys.has(exclusionSaveKey(locationId, key))
                const displayName = vendorLabel(item)
                const date = formatDate(item.date)
                return (
                  <button
                    key={item.foodDocId ?? key}
                    type="button"
                    data-recurring-date={isIndividual ? undefined : key}
                    disabled={isIndividual || isPending || readOnly}
                    onClick={() => requestToggleExclusion(item.date, displayName)}
                    aria-label={
                      isIndividual || readOnly
                        ? undefined
                        : `${excluded ? 'Restore' : 'Skip'} ${displayName} on ${date}`
                    }
                    className={cn(
                      'recurring-food-grid__date-row',
                      excluded && 'recurring-food-grid__date-row--excluded',
                      isIndividual && 'recurring-food-grid__date-row--individual',
                      conflicts.has(key) && 'recurring-food-grid__date-row--conflict',
                    )}
                  >
                    <span className="recurring-food-grid__date-text">
                      <strong>{date}</strong> {displayName}
                    </span>{' '}
                    {isIndividual ? (
                      <Pill pillStyle="success" size="small">
                        Scheduled
                      </Pill>
                    ) : (
                      <span className="recurring-food-grid__slot-note">
                        ({weekOrdinals[item.weekIndex]} {dayLabels[item.dayIndex]})
                      </span>
                    )}
                    {excluded && (
                      <Pill pillStyle="error" size="small">
                        Skipped
                      </Pill>
                    )}
                  </button>
                )
              })}
            </div>
          </details>
        ))}
      </div>
    </div>
  )
}

interface LocationGridProps {
  year: number
  location: Location
  schedules: SchedulesData
  exclusions: ExclusionsData
  onScheduleChange: (
    year: number,
    locationId: string,
    day: Day,
    week: Week,
    vendorId: string | null,
  ) => Promise<void>
  onExclusionChange: (locationId: string, date: string, excluded: boolean) => Promise<void>
  /** Keys of the writes currently in flight; see the `*SaveKey` helpers above. */
  pendingKeys: ReadonlySet<string>
  readOnly: boolean
  onYearChange: (year: number) => void
  previousYearSlots: number
}

const LocationGrid: React.FC<LocationGridProps> = ({
  year,
  location,
  schedules,
  exclusions,
  onScheduleChange,
  onExclusionChange,
  pendingKeys,
  readOnly,
  onYearChange,
  previousYearSlots,
}) => {
  const locationSchedule = schedules[location.id] ?? EMPTY_SCHEDULE

  // Days with no vendors all year (usually Sun/Mon) shrink so the busy days
  // get the width; the same pass answers whether week 5 is used anywhere.
  const { dayHasVendor, fifthWeekUsed } = useMemo(
    () => ({
      dayHasVendor: days.map((day) => weeks.some((week) => Boolean(locationSchedule[day]?.[week]))),
      fifthWeekUsed: days.some((day) => Boolean(locationSchedule[day]?.fifth)),
    }),
    [locationSchedule],
  )

  // A fifth weekday doesn't occur every month. Keep it visible whenever assigned.
  const [showFifthWeek, setShowFifthWeek] = useState(false)
  const visibleWeeks = fifthWeekUsed || showFifthWeek ? weeks : weeks.slice(0, 4)
  const saveStatus = pendingKeys.size > 0 ? 'Saving…' : 'Changes save immediately.'

  const handleCellChange = useCallback(
    (day: Day, week: Week, vendorId: string | null) => {
      void onScheduleChange(year, location.id, day, week, vendorId)
    },
    [year, location.id, onScheduleChange],
  )

  return (
    <div>
      <div className="recurring-food-grid__table-wrap">
        <table
          className="recurring-food-grid__table"
          aria-label={`Monthly vendors for ${location.name}, ${year}`}
        >
          <thead>
            <tr>
              <th />
              {dayLabels.map((label, i) => (
                <th
                  key={days[i]}
                  scope="col"
                  className={dayHasVendor[i] ? undefined : 'recurring-food-grid__day--empty'}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleWeeks.map((week, weekIndex) => (
              <tr key={week}>
                <th scope="row">{weekOrdinals[weekIndex]}</th>
                {days.map((day, dayIndex) => {
                  const cellValue = locationSchedule[day]?.[week] || null
                  const cellKey = scheduleSaveKey(year, location.id, day, week)

                  return (
                    <td key={day} data-day={dayLabels[dayIndex]}>
                      <GridCell
                        label={`${weekOrdinals[weekIndex]} ${fullDayLabels[dayIndex]}`}
                        value={cellValue}
                        onChange={(vendorId) => handleCellChange(day, week, vendorId)}
                        cellKey={cellKey}
                        // Only this cell locks while its own save is in flight,
                        // so a run of quick edits queues instead of blocking.
                        readOnly={readOnly || pendingKeys.has(cellKey)}
                      />
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="recurring-food-grid__footer">
          <span role="status">
            {readOnly ? 'View only — ask a food manager to change the schedule.' : saveStatus}
          </span>
          {!readOnly && !fifthWeekUsed && (
            <Button
              buttonStyle="ghost"
              aria-expanded={showFifthWeek}
              onClick={() => setShowFifthWeek(!showFifthWeek)}
            >
              {showFifthWeek ? 'Hide fifth occurrence' : 'Show fifth occurrence'}
            </Button>
          )}
        </div>
      </div>
      <DatesList
        year={year}
        locationId={location.id}
        schedules={schedules}
        exclusions={exclusions}
        onExclusionChange={onExclusionChange}
        pendingKeys={pendingKeys}
        readOnly={readOnly}
        onYearChange={onYearChange}
        previousYearSlots={previousYearSlots}
      />
    </div>
  )
}

/**
 * RecurringFoodGrid - Location-agnostic recurring food schedule manager
 *
 * Event managers can read the grid (RecurringFood.access.read) but writes stay
 * food-manager/admin, so the cells lock for viewers instead of 403ing on save.
 */
export const RecurringFoodGrid: React.FC = () => {
  const { user } = useAuth<User>()
  const canEdit = isFoodManager(user)
  const [selectedYear, setSelectedYear] = useState(() => new Date().getFullYear())
  const [locations, setLocations] = useState<Location[]>([])
  const [activeTab, setActiveTab] = useState<string>('')
  const [schedules, setSchedules] = useState<SchedulesData>({})
  const [exclusions, setExclusions] = useState<ExclusionsData>({})
  const [loading, setLoading] = useState(true)
  // Separate from saveError: a failed load hides the grid so stale schedules are never edited.
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [pendingKeys, setPendingKeys] = useState<ReadonlySet<string>>(() => new Set())

  /**
   * Every write goes through one promise chain. Each cell edit is a
   * read/modify/write of one schedule document, so two overlapping saves can
   * land out of order and leave storage on the older value.
   *
   * Only the control whose own key is in flight is locked, not the whole grid:
   * a global lock would stop a second edit from ever being started, leaving the
   * queue permanently one-deep and forcing a server round trip between every
   * selection.
   */
  const queueRef = useRef<Promise<unknown>>(Promise.resolve())
  const enqueue = useCallback((key: string, task: () => Promise<void>): Promise<void> => {
    setPendingKeys((keys) => new Set(keys).add(key))
    const next = queueRef.current.then(task).finally(() =>
      setPendingKeys((keys) => {
        const remaining = new Set(keys)
        remaining.delete(key)
        return remaining
      }),
    )
    // Keep the chain alive after a rejection so later edits still run; the
    // returned promise keeps the rejection for the caller.
    queueRef.current = next.catch(() => {})
    return next
  }, [])

  // Locations don't vary by year, so fetch them once and let year changes and
  // save recovery refetch only the schedule data.
  const locationsLoadedRef = useRef(false)
  const refreshData = useCallback(async (year: number) => {
    const [nextLocations, recurringFood] = await Promise.all([
      locationsLoadedRef.current ? null : getActiveLocations(),
      getRecurringFoodData(year),
    ])
    if (nextLocations) {
      locationsLoadedRef.current = true
      setLocations(nextLocations)
      setActiveTab((current) =>
        nextLocations.some((location) => location.id === current)
          ? current
          : nextLocations[0]?.id || '',
      )
    }
    setSchedules(recurringFood.schedules as SchedulesData)
    setExclusions(recurringFood.exclusions)
  }, [])

  /**
   * When the selected year has no schedules, the empty state offers a jump to
   * the previous one. Owned here rather than in the leaf: `LocationGrid`
   * remounts on every tab switch, so a leaf-held fetch would repeat per tab.
   */
  // Tagged with the year it was fetched for, so switching years derives an
  // empty result instead of an effect clearing state up front — which is what
  // react-hooks/set-state-in-effect flags.
  const [previousYearFetch, setPreviousYearFetch] = useState<{
    year: number
    schedules: SchedulesData
  } | null>(null)
  const previousYearSchedules =
    previousYearFetch?.year === selectedYear - 1 ? previousYearFetch.schedules : EMPTY_SCHEDULES
  // Any empty location can show the hint, so one fetch covers every tab.
  const someLocationIsEmpty = locations.some((loc) => countSlots(schedules[loc.id]) === 0)
  useEffect(() => {
    if (!someLocationIsEmpty || selectedYear - 1 < RECURRING_YEAR_MIN) return

    let cancelled = false
    const year = selectedYear - 1
    getRecurringFoodData(year)
      .then((previous) => {
        if (!cancelled) {
          setPreviousYearFetch({ year, schedules: previous.schedules as SchedulesData })
        }
      })
      .catch((error) => logger.error('Error checking previous year schedules:', error))
    return () => {
      cancelled = true
    }
  }, [someLocationIsEmpty, selectedYear])

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setLoadError(null)
      try {
        await refreshData(selectedYear)
      } catch (error) {
        if (!cancelled) {
          logger.error('Error fetching recurring food data:', error)
          setLoadError('Could not load recurring food schedules. Please refresh and try again.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [refreshData, selectedYear])

  /**
   * Queue one optimistic write. Callers apply their change to local state
   * first; on failure this reports it and rethrows so a caller that renders its
   * own confirmation (the exclusion modal) can stay open. The server's version
   * is restored once the queue drains: restoring earlier would replace a queued
   * edit's optimistic state with a value that edit is about to overwrite.
   */
  const queuedSavesRef = useRef(0)
  const restoreAfterQueueRef = useRef(false)
  const save = useCallback(
    (key: string, label: 'schedule' | 'exclusion', task: () => Promise<void>): Promise<void> => {
      queuedSavesRef.current += 1
      return enqueue(key, async () => {
        try {
          await task()
        } catch (error) {
          logger.error(`Error saving recurring food ${label}:`, error)
          setSaveError(`That ${label} change was not saved. The grid has been restored.`)
          restoreAfterQueueRef.current = true
          throw error
        } finally {
          queuedSavesRef.current -= 1
          if (queuedSavesRef.current === 0 && restoreAfterQueueRef.current) {
            restoreAfterQueueRef.current = false
            await refreshData(selectedYear)
          }
        }
      })
    },
    [enqueue, refreshData, selectedYear],
  )

  const handleScheduleChange = useCallback(
    async (year: number, locationId: string, day: Day, week: Week, vendorId: string | null) => {
      if (!canEdit) return
      setSaveError(null)
      setSchedules((current) => ({
        ...current,
        [locationId]: {
          ...(current[locationId] || {}),
          [day]: {
            ...(current[locationId]?.[day] || {}),
            [week]: vendorId,
          },
        },
      }))

      // Nothing to react to beyond the banner `save` already set.
      await save(scheduleSaveKey(year, locationId, day, week), 'schedule', () =>
        setRecurringFoodSchedule(year, locationId, day, week, vendorId),
      ).catch(() => {})
    },
    [canEdit, save],
  )

  const handleExclusionChange = useCallback(
    async (locationId: string, date: string, excluded: boolean) => {
      if (!canEdit) return
      setSaveError(null)
      setExclusions((current) => {
        const dates = new Set(current[locationId] || [])
        if (excluded) dates.add(date)
        else dates.delete(date)
        return { ...current, [locationId]: [...dates].sort() }
      })

      await save(exclusionSaveKey(locationId, date), 'exclusion', () =>
        setRecurringFoodExclusion(locationId, date, excluded),
      )
    },
    [canEdit, save],
  )

  const activeLocation = useMemo(() => {
    return locations.find((loc) => loc.id === activeTab)
  }, [locations, activeTab])

  if (loading) {
    return (
      <div className="recurring-food-grid__status" aria-label="Loading locations">
        <ShimmerEffect height="2rem" />
      </div>
    )
  }

  if (locations.length === 0 && loadError) {
    return <Banner type="danger">{loadError}</Banner>
  }

  if (locations.length === 0) {
    return (
      <div className="recurring-food-grid__status">
        No active locations found. Please add locations in the Locations collection.
      </div>
    )
  }

  return (
    <div className="recurring-food-grid">
      <div className="recurring-food-grid__toolbar">
        <Tabs
          className="recurring-food-grid__tabs"
          value={activeTab}
          onChange={setActiveTab}
          tabs={locations.map(({ id, name }) => ({
            id: `recurring-food-tab-${id}`,
            panelID: `recurring-food-panel-${id}`,
            value: id,
            label: (
              <>
                {name}
                {!loadError && (
                  <span aria-hidden="true" title="Recurring slots">
                    <Pill size="small" pillStyle="light">
                      {countSlots(schedules[id])}
                    </Pill>
                  </span>
                )}
              </>
            ),
          }))}
        />
        <div role="group" aria-label="Schedule year" className="recurring-food-grid__year-nav">
          <Button
            buttonStyle="secondary"
            margin={false}
            onClick={() => setSelectedYear((year) => Math.max(RECURRING_YEAR_MIN, year - 1))}
            disabled={selectedYear <= RECURRING_YEAR_MIN}
            aria-label="Previous year"
            icon={<ChevronIcon direction="left" size={16} />}
          />
          <strong className="recurring-food-grid__year-value">{selectedYear}</strong>
          <Button
            buttonStyle="secondary"
            margin={false}
            onClick={() => setSelectedYear((year) => Math.min(RECURRING_YEAR_MAX, year + 1))}
            disabled={selectedYear >= RECURRING_YEAR_MAX}
            aria-label="Next year"
            icon={<ChevronIcon direction="right" size={16} />}
          />
        </div>
      </div>
      {loadError && <Banner type="danger">{loadError}</Banner>}
      {saveError && <Banner type="danger">{saveError}</Banner>}

      {/* Active location grid */}
      {activeLocation && !loadError && (
        <div
          id={`recurring-food-panel-${activeLocation.id}`}
          role="tabpanel"
          aria-labelledby={`recurring-food-tab-${activeLocation.id}`}
        >
          <LocationGrid
            key={`${selectedYear}-${activeLocation.id}`} // remount so year/location state cannot leak
            year={selectedYear}
            location={activeLocation}
            schedules={schedules}
            exclusions={exclusions}
            onScheduleChange={handleScheduleChange}
            onExclusionChange={handleExclusionChange}
            pendingKeys={pendingKeys}
            readOnly={!canEdit}
            onYearChange={setSelectedYear}
            previousYearSlots={countSlots(previousYearSchedules[activeLocation.id])}
          />
        </div>
      )}
    </div>
  )
}
