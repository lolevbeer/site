'use client'

import {
  ArrayField,
  Button,
  FieldError,
  FieldLabel,
  useField,
  useForm,
  useFormFields,
} from '@payloadcms/ui'
import type { ArrayFieldClientProps, SelectFieldClientProps } from 'payload'
import { getDatesForSlotInYear, toDateKey } from '@/lib/utils/food-dates'
import type { RecurringEvent } from '@/src/payload-types'
import { WEEKDAYS_FROM_SUNDAY } from '@/lib/types/location'
import {
  exclusionTimestamp,
  RECURRING_YEAR_MAX,
  RECURRING_YEAR_MIN,
  recurringOccurrences,
  weekOrdinals,
} from '@/src/utils/recurring-food'

type Occurrences = RecurringEvent['occurrences']
const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'short' })

function requireOccurrence(value: unknown) {
  return (Array.isArray(value) && value.length > 0) || 'Choose at least one occurrence.'
}

export function OccurrencePicker({ field, path, readOnly }: SelectFieldClientProps) {
  const { value, setValue, disabled, showError } = useField<Occurrences | null>({
    path,
    validate: requireOccurrence,
  })
  const all = value?.length === recurringOccurrences.length
  const locked = readOnly || disabled

  return (
    <div className="field-type series-occurrences" id={`field-${path}`}>
      <FieldLabel as="span" label={field.label} path={path} required={field.required} />
      <FieldError path={path} showError={showError} />
      <div className="series-occurrences__choices" role="group" aria-label="Occurrences in month">
        {recurringOccurrences.map((occurrence, index) => {
          const selected = value?.includes(occurrence) ?? false
          return (
            <Button
              aria-pressed={selected}
              buttonStyle={selected ? 'primary' : 'secondary'}
              disabled={locked}
              key={occurrence}
              margin={false}
              onClick={() =>
                setValue(
                  recurringOccurrences.filter((week) =>
                    week === occurrence ? !selected : value?.includes(week),
                  ),
                )
              }
            >
              {weekOrdinals[index]}
            </Button>
          )
        })}
        <Button
          aria-pressed={all}
          buttonStyle={all ? 'primary' : 'secondary'}
          disabled={locked}
          margin={false}
          onClick={() => setValue(all ? [] : [...recurringOccurrences])}
        >
          All
        </Button>
      </div>
    </div>
  )
}

/** Generate the same local calendar days as expandRecurringEvents, in month order. */
function seriesCalendar(
  year: number,
  day: RecurringEvent['day'],
  occurrences: Occurrences,
  skipped: Set<string>,
) {
  const months = new Map<string, string[]>()
  const outside = new Set(skipped)
  const weekday = WEEKDAYS_FROM_SUNDAY.indexOf(day)
  let planned = 0
  if (
    Number.isInteger(year) &&
    year >= RECURRING_YEAR_MIN &&
    year <= RECURRING_YEAR_MAX &&
    weekday >= 0
  ) {
    for (const [index, week] of recurringOccurrences.entries()) {
      if (!occurrences?.includes(week)) continue
      for (const date of getDatesForSlotInYear(weekday, index + 1, year)) {
        const key = toDateKey(date)
        const month = monthLabel.format(date)
        const dates = months.get(month)
        if (dates) dates.push(key)
        else months.set(month, [key])
        if (!outside.delete(key)) planned++
      }
    }
  }
  return { months, outside, planned }
}

export function SeriesDates(props: ArrayFieldClientProps) {
  // Bulk editing a field alone has no series pattern to generate dates from.
  const hasSchedule = useFormFields(([fields]) =>
    Boolean(fields.year && fields.day && fields.occurrences),
  )
  return hasSchedule ? <SeriesCalendar {...props} /> : <ArrayField {...props} />
}

function SeriesCalendar({ field, path, readOnly, schemaPath = field.name }: ArrayFieldClientProps) {
  const { rows = [], disabled, showError } = useField({ hasRows: true, path })
  const { addFieldRow, getField, removeFieldRow } = useForm()
  const year = useFormFields(([fields]) => fields.year.value as number)
  const day = useFormFields(([fields]) => fields.day.value as RecurringEvent['day'])
  const choices = useFormFields(([fields]) => fields.occurrences.value as Occurrences)
  const active = useFormFields(([fields]) => fields.active?.value)
  const locked = readOnly || disabled
  // Existing date-picker values and new noon-UTC skips use the stored day,
  // not the browser's timezone. Keep unmatched dates if the pattern changes.
  const keys = rows.map((_, index) => String(getField(`${path}.${index}.date`).value).slice(0, 10))
  const skipped = new Set(keys)
  const { months, outside, planned } = seriesCalendar(year, day, choices, skipped)

  function toggle(key: string) {
    if (skipped.has(key)) {
      // The old array editor allowed duplicates. Restore all matching rows.
      for (let i = keys.length - 1; i >= 0; i--) {
        if (keys[i] === key) removeFieldRow({ path, rowIndex: i })
      }
    } else {
      addFieldRow({
        path,
        schemaPath,
        rowIndex: rows.length,
        subFieldState: { date: { value: exclusionTimestamp(key), valid: true } },
      })
    }
  }

  return (
    <details className="field-type series-dates" id={`field-${path}`}>
      <summary>
        Dates &amp; skips
        <span aria-live="polite">
          {active === false && 'Paused · '}
          {months.size
            ? `${planned} planned · ${skipped.size - outside.size} skipped`
            : 'Choose a year, weekday and occurrence'}
          {outside.size > 0 && ` · ${outside.size} outside pattern`}
        </span>
      </summary>
      <FieldError path={path} showError={showError} />
      {months.size > 0 && (
        <>
          <p>
            {!locked && 'Select a date to skip or restore it, then save. '}A dated event with the
            same name and taproom replaces that date’s occurrence.
          </p>
          <div className="series-dates__months">
            {Array.from(months, ([month, dates]) => (
              <div key={month} className="series-dates__month">
                <strong>{month}</strong>
                {dates.map((key) => {
                  const skip = skipped.has(key)
                  const number = Number(key.slice(-2))
                  return (
                    <Button
                      aria-label={`${skip ? 'Restore' : 'Skip'} ${month} ${number}, ${year}`}
                      aria-pressed={skip}
                      buttonStyle="secondary"
                      disabled={locked}
                      key={key}
                      margin={false}
                      onClick={() => toggle(key)}
                    >
                      {number}
                    </Button>
                  )
                })}
              </div>
            ))}
          </div>
        </>
      )}
      {outside.size > 0 && (
        <div className="series-dates__outside">
          Skips outside this pattern:
          {Array.from(outside, (key) => (
            <Button
              key={key}
              aria-label={`Remove skip ${key}`}
              buttonStyle="secondary"
              disabled={locked}
              margin={false}
              onClick={() => toggle(key)}
            >
              {key}
            </Button>
          ))}
        </div>
      )}
    </details>
  )
}
