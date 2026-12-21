import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ArrayFieldClientProps } from 'payload'
import type { ComponentProps } from 'react'
import { SeriesDates } from '@/src/components/admin/SeriesDates'

const form = vi.hoisted(() => ({
  fields: {
    year: { value: 2027 },
    day: { value: 'monday' },
    occurrences: { value: ['fifth'] },
    active: { value: true },
  },
  dates: ['2027-03-29T04:00:00Z', '2026-03-30T12:00:00Z', '2027-03-29T12:00:00Z'],
  addFieldRow: vi.fn(),
  removeFieldRow: vi.fn(),
}))

vi.mock('@payloadcms/ui', () => ({
  Button: ({ children, disabled, onClick, 'aria-label': label }: ComponentProps<'button'>) => (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  ),
  FieldError: () => null,
  useField: () => ({ rows: form.dates.map((_, id) => ({ id })) }),
  useForm: () => ({
    ...form,
    getField: (path: string) => ({ value: form.dates[Number(path.split('.')[1])] }),
  }),
  useFormFields: (select: (args: [typeof form.fields]) => unknown) => select([form.fields]),
}))

function openCalendar(readOnly = false) {
  const props = {
    field: { name: 'excludedDates' },
    path: 'excludedDates',
    readOnly,
  } as ArrayFieldClientProps
  render(<SeriesDates {...props} />)
  const details = screen.getByText('Dates & skips').closest('details')!
  details.open = true
  fireEvent(details, new Event('toggle'))
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('counts only matching skips once and restores duplicate rows without losing other years', () => {
  openCalendar()
  expect(screen.getByText('3 planned · 1 skipped · 1 outside pattern')).toBeTruthy()
  expect(screen.queryByText('Feb')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Restore Mar 29, 2027' }))
  expect(form.removeFieldRow.mock.calls).toEqual([
    [{ path: 'excludedDates', rowIndex: 2 }],
    [{ path: 'excludedDates', rowIndex: 0 }],
  ])
  fireEvent.click(screen.getByRole('button', { name: 'Remove skip 2026-03-30' }))
  expect(form.removeFieldRow).toHaveBeenLastCalledWith({ path: 'excludedDates', rowIndex: 1 })
})

it('adds an upcoming fifth weekday using the calendar day, not browser midnight', () => {
  openCalendar()
  fireEvent.click(screen.getByRole('button', { name: 'Skip May 31, 2027' }))
  expect(form.addFieldRow).toHaveBeenCalledWith(
    expect.objectContaining({
      subFieldState: { date: expect.objectContaining({ value: '2027-05-31T12:00:00.000Z' }) },
    }),
  )
})

it('lets readers inspect the schedule but not change skips, including those outside the pattern', () => {
  openCalendar(true)
  for (const label of ['Restore Mar 29, 2027', 'Skip May 31, 2027', 'Remove skip 2026-03-30']) {
    expect(screen.getByRole('button', { name: label }).hasAttribute('disabled')).toBe(true)
  }
})
