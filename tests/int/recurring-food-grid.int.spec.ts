/**
 * Recurring Food grid: switching location tabs must not keep the previous
 * location's fetched dates, and a slower prior request must not overwrite
 * the tab that is now visible.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement, useSyncExternalStore, type ReactNode } from 'react'
import type { TabsProps } from '@payloadcms/ui'
import { afterEach, describe, expect, it, vi } from 'vitest'

const {
  confirmationModalProps,
  openModal,
  closeModal,
  isModalOpen,
  subscribeModal,
  getModalSnapshot,
  resetModalState,
} = vi.hoisted(() => {
  const openModalSlugs = new Set<string>()
  const listeners = new Set<() => void>()
  const confirmationModalProps: Array<{
    body?: unknown
    modalSlug: string
    onConfirm?: () => void | Promise<void>
  }> = []
  let version = 0
  const notify = () => {
    version += 1
    listeners.forEach((listener) => listener())
  }

  return {
    confirmationModalProps,
    openModalSlugs,
    openModal: vi.fn((slug: string) => {
      openModalSlugs.add(slug)
      notify()
    }),
    closeModal: vi.fn((slug: string) => {
      openModalSlugs.delete(slug)
      notify()
    }),
    isModalOpen: (slug: string) => openModalSlugs.has(slug),
    subscribeModal: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getModalSnapshot: () => version,
    resetModalState: () => {
      openModalSlugs.clear()
      confirmationModalProps.length = 0
      version = 0
    },
  }
})

vi.mock('@payloadcms/ui', () => ({
  Banner: ({ children }: { children: unknown }) => children,
  ConfirmationModal: (props: {
    body?: unknown
    modalSlug: string
    onConfirm?: () => void | Promise<void>
  }) => {
    useSyncExternalStore(subscribeModal, getModalSnapshot, getModalSnapshot)
    confirmationModalProps.push(props)
    if (!isModalOpen(props.modalSlug)) return null
    return createElement(
      'button',
      { type: 'button', onClick: props.onConfirm },
      'confirm-exclusion',
    )
  },
  RelationshipInput: () => null,
  ChevronIcon: () => null,
  Tabs: ({ tabs, value, onChange }: TabsProps) =>
    createElement(
      'div',
      { role: 'tablist' },
      tabs.map((tab) =>
        createElement(
          'button',
          {
            key: tab.value,
            role: 'tab',
            'aria-selected': tab.value === value,
            onClick: () => onChange(tab.value),
          },
          tab.label,
        ),
      ),
    ),
  // Minimal stand-ins that keep roles/labels identical to the real components.
  Button: ({
    children,
    onClick,
    disabled,
    'aria-label': ariaLabel,
  }: {
    children?: ReactNode
    onClick?: () => void
    disabled?: boolean
    'aria-label'?: string
  }) =>
    createElement(
      'button',
      { type: 'button', onClick, disabled, 'aria-label': ariaLabel },
      children,
    ),
  Pill: ({ children }: { children?: unknown }) =>
    createElement('span', null, children as ReactNode),
  ShimmerEffect: () => null,
  useAuth: () => ({
    user: { id: 'u1', roles: ['food-manager'], email: 'food@example.com' },
  }),
  useModal: () => ({ openModal, closeModal, isModalOpen }),
}))

vi.mock('@/src/actions/admin-data', () => ({
  getActiveLocations: vi.fn(),
  getRecurringFoodData: vi.fn(),
  getFoodForLocationYear: vi.fn(),
  getFoodVendorsByIds: vi.fn(),
  setRecurringFoodExclusion: vi.fn(),
  setRecurringFoodSchedule: vi.fn(),
}))

import {
  getActiveLocations,
  getFoodForLocationYear,
  getFoodVendorsByIds,
  getRecurringFoodData,
  setRecurringFoodExclusion,
} from '@/src/actions/admin-data'
import { RecurringFoodGrid, toDateKey } from '@/src/components/RecurringFoodGrid'

const getActiveLocationsMock = vi.mocked(getActiveLocations)
const getRecurringFoodDataMock = vi.mocked(getRecurringFoodData)
const getFoodForLocationYearMock = vi.mocked(getFoodForLocationYear)
const getFoodVendorsByIdsMock = vi.mocked(getFoodVendorsByIds)
const setRecurringFoodExclusionMock = vi.mocked(setRecurringFoodExclusion)

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((next, fail) => {
    resolve = next
    reject = fail
  })
  return { promise, resolve, reject }
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  resetModalState()
})

describe('toDateKey', () => {
  it('keeps a local midnight on the same calendar day', () => {
    const previousTimeZone = process.env.TZ
    process.env.TZ = 'Pacific/Kiritimati'

    try {
      const localMidnight = new Date(2026, 8, 1)
      expect(localMidnight.toISOString().split('T')[0]).toBe('2026-08-31')
      expect(toDateKey(localMidnight)).toBe('2026-09-01')
    } finally {
      if (previousTimeZone === undefined) delete process.env.TZ
      else process.env.TZ = previousTimeZone
    }
  })
})

describe('RecurringFoodGrid location tabs', () => {
  it('reports a failed load instead of claiming no active locations exist', async () => {
    getActiveLocationsMock.mockRejectedValueOnce(new Error('Access denied'))
    getRecurringFoodDataMock.mockResolvedValue({ year: 2026, schedules: {}, exclusions: {} })
    render(createElement(RecurringFoodGrid))
    expect(await screen.findByText(/Could not load recurring food schedules/)).toBeTruthy()
    expect(screen.queryByText(/No active locations found/)).toBeNull()
  })

  it('hides the previous year grid when the next year fails to load', async () => {
    const currentYear = new Date().getFullYear()
    getActiveLocationsMock.mockResolvedValue([
      { id: 'loc-a', name: 'Lawrenceville', slug: 'lawrenceville' },
    ])
    getRecurringFoodDataMock.mockImplementation(async (year) => {
      if (year === currentYear + 1) throw new Error('Access denied')
      return {
        year: currentYear,
        schedules: { 'loc-a': { sunday: { first: 'vendor-a' } } },
        exclusions: {},
      }
    })
    getFoodForLocationYearMock.mockResolvedValue([])
    getFoodVendorsByIdsMock.mockResolvedValue({ 'vendor-a': 'Current Year Truck' })

    render(createElement(RecurringFoodGrid))
    await screen.findAllByText(/Current Year Truck/)

    fireEvent.click(screen.getByRole('button', { name: 'Next year' }))
    expect(await screen.findByText(/Could not load recurring food schedules/)).toBeTruthy()
    expect(screen.queryAllByText(/Current Year Truck/)).toHaveLength(0)
    // Year navigation stays available so staff can step back to a loaded year.
    expect(screen.getByRole('button', { name: 'Previous year' })).toBeTruthy()
  })

  it('keeps the true empty-location state when loading succeeds', async () => {
    getActiveLocationsMock.mockResolvedValue([])
    getRecurringFoodDataMock.mockResolvedValue({ year: 2026, schedules: {}, exclusions: {} })
    render(createElement(RecurringFoodGrid))
    expect(await screen.findByText(/No active locations found/)).toBeTruthy()
    expect(screen.queryByText(/Could not load recurring food schedules/)).toBeNull()
  })

  it('withholds incomplete totals and restores late conflicts after retrying a failed lookup', async () => {
    const year = new Date().getFullYear()
    const december = new Date(year, 11, 1, 12)
    december.setDate(1 + ((7 - december.getDay()) % 7))
    getActiveLocationsMock.mockResolvedValue([{ id: 'loc', name: 'Taproom', slug: 'taproom' }])
    getRecurringFoodDataMock.mockResolvedValue({
      year,
      schedules: { loc: { sunday: { first: 'truck' } } },
      exclusions: {},
    })
    getFoodVendorsByIdsMock.mockResolvedValue({ truck: 'Tacos' })
    const pending = deferred<Awaited<ReturnType<typeof getFoodForLocationYear>>>()
    getFoodForLocationYearMock
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce([
        { date: december.toISOString(), id: 'pizza', vendorName: 'Pizza', vendorId: 'p' },
      ])
    const { container } = render(createElement(RecurringFoodGrid))

    expect(await screen.findByText(/Loading food bookings/)).toBeTruthy()
    expect(container.querySelector('summary')).toBeNull()
    await act(async () => pending.reject(new Error('Lookup failed')))
    expect(await screen.findByText(/Could not load food bookings/)).toBeTruthy()
    expect(screen.queryByText(/No vendors scheduled/)).toBeNull()
    expect(container.querySelector('summary')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('button', { name: /Show Dec .*Tacos.*Pizza/ })).toBeTruthy()
    expect(container.querySelector('details:last-child summary')?.textContent).toContain('2 booked')
    expect(screen.queryByText(/Could not load food bookings/)).toBeNull()
  })

  it('does not report an empty year when the dated booking lookup fails', async () => {
    const year = new Date().getFullYear()
    getActiveLocationsMock.mockResolvedValue([{ id: 'loc', name: 'Taproom', slug: 'taproom' }])
    getRecurringFoodDataMock.mockResolvedValue({ year, schedules: {}, exclusions: {} })
    getFoodForLocationYearMock.mockRejectedValueOnce(new Error('Lookup failed'))

    render(createElement(RecurringFoodGrid))
    expect(await screen.findByText(/Could not load food bookings/)).toBeTruthy()
    expect(screen.queryByText(/No vendors scheduled/)).toBeNull()
  })

  it('keeps each month collapsed until staff open its dated bookings', async () => {
    const year = new Date().getFullYear()
    getActiveLocationsMock.mockResolvedValue([
      { id: 'loc-a', name: 'Lawrenceville', slug: 'lawrenceville' },
    ])
    getRecurringFoodDataMock.mockResolvedValue({
      year,
      schedules: { 'loc-a': { sunday: { first: 'vendor-a' } } },
      exclusions: {},
    })
    getFoodForLocationYearMock.mockResolvedValue([])
    getFoodVendorsByIdsMock.mockResolvedValue({ 'vendor-a': 'Recurring Truck' })
    const { container } = render(createElement(RecurringFoodGrid))
    await screen.findAllByText(/Recurring Truck/)
    const months = container.querySelectorAll('details.recurring-food-grid__month')
    expect(months).toHaveLength(12)
    expect([...months].every((month) => !(month as HTMLDetailsElement).open)).toBe(true)
    expect(months[0].querySelector('summary')?.textContent).toContain(`January ${year}`)
    const first = months[0] as HTMLDetailsElement
    first.open = true
    fireEvent(first, new Event('toggle'))
    expect(first.querySelector('button')?.getAttribute('aria-label')).toMatch(
      /Skip Recurring Truck on/,
    )
  })

  it('opens one conflict per date and counts skipped recurring slots separately from one-offs', async () => {
    const year = new Date().getFullYear()
    const first = new Date(year, 0, 1, 12)
    first.setDate(1 + ((7 - first.getDay()) % 7))
    getActiveLocationsMock.mockResolvedValue([{ id: 'loc', name: 'Taproom', slug: 'taproom' }])
    getRecurringFoodDataMock.mockResolvedValue({
      year,
      schedules: { loc: { sunday: { first: 'truck' } } },
      exclusions: {},
    })
    getFoodVendorsByIdsMock.mockResolvedValue({ truck: 'Tacos' })
    getFoodForLocationYearMock.mockResolvedValue(
      ['Pizza', 'Curry'].map((name) => ({
        date: first.toISOString(),
        id: name,
        vendorName: name,
        vendorId: name,
      })),
    )
    setRecurringFoodExclusionMock.mockResolvedValue(undefined)
    render(createElement(RecurringFoodGrid))

    const conflict = await screen.findByRole('button', { name: /Show Jan .*Tacos.*Pizza.*Curry/ })
    fireEvent.click(conflict)
    const slot = screen.getByRole('button', { name: /Skip Tacos on Jan/ })
    const month = slot.closest('details')!
    expect(month.open).toBe(true)
    expect(document.activeElement).toBe(slot)
    expect(month.querySelector('summary')?.textContent).toContain('3 booked')

    fireEvent.click(slot)
    fireEvent.click(await screen.findByRole('button', { name: 'confirm-exclusion' }))
    await waitFor(() => expect(month.querySelector('summary')?.textContent).toContain('1 skipped'))
    expect(month.querySelector('summary')?.textContent).toContain('2 booked')
    expect(screen.queryByRole('button', { name: /Show Jan .*conflict/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Restore Tacos on Jan/ })).toBeTruthy()
  })

  it('loads an independent schedule when the selected year changes', async () => {
    const currentYear = new Date().getFullYear()
    getActiveLocationsMock.mockResolvedValue([
      { id: 'loc-a', name: 'Lawrenceville', slug: 'lawrenceville' },
    ])
    getRecurringFoodDataMock.mockImplementation(async (year) => {
      const scheduleYear = year ?? currentYear
      const schedules: Record<
        string,
        Record<string, Record<string, string | null>>
      > = scheduleYear === currentYear ? { 'loc-a': { sunday: { first: 'vendor-a' } } } : {}
      return {
        year: scheduleYear,
        schedules,
        exclusions: {},
      }
    })
    getFoodForLocationYearMock.mockResolvedValue([])
    getFoodVendorsByIdsMock.mockResolvedValue({ 'vendor-a': 'Current Year Truck' })

    render(createElement(RecurringFoodGrid))
    expect((await screen.findAllByText(/Current Year Truck/)).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Next year' }))

    await waitFor(() => {
      expect(getRecurringFoodDataMock).toHaveBeenCalledWith(currentYear + 1)
      expect(screen.queryAllByText(/Current Year Truck/)).toHaveLength(0)
    })
  })

  it('ignores a slower previous location fetch after switching tabs', async () => {
    const firstLocationFood =
      deferred<{ id: string; date: string; vendorId: string; vendorName: string }[]>()
    getActiveLocationsMock.mockResolvedValue([
      { id: 'loc-a', name: 'Lawrenceville', slug: 'lawrenceville' },
      { id: 'loc-b', name: 'Zelienople', slug: 'zelienople' },
    ])
    getRecurringFoodDataMock.mockResolvedValue({ year: 2026, schedules: {}, exclusions: {} })
    getFoodForLocationYearMock.mockImplementation((locationId: string) => {
      if (locationId === 'loc-a') return firstLocationFood.promise
      return Promise.resolve([
        {
          id: 'food-b',
          date: '2026-09-01T12:00:00.000Z',
          vendorId: 'vendor-b',
          vendorName: 'Zelie Truck',
        },
      ])
    })

    render(createElement(RecurringFoodGrid))
    await screen.findByRole('tab', { name: 'Zelienople' })

    fireEvent.click(screen.getByRole('tab', { name: 'Zelienople' }))
    expect(await screen.findByText(/Zelie Truck/)).toBeTruthy()

    await act(async () => {
      firstLocationFood.resolve([
        {
          id: 'food-a',
          date: '2026-09-02T12:00:00.000Z',
          vendorId: 'vendor-a',
          vendorName: 'Lawrenceville Truck',
        },
      ])
      await firstLocationFood.promise
    })
    expect(screen.queryByText(/Lawrenceville Truck/)).toBeNull()
    expect(screen.getByText(/Zelie Truck/)).toBeTruthy()
  })

  it('does not apply a loc-A exclusion confirm after switching to loc-B', async () => {
    getActiveLocationsMock.mockResolvedValue([
      { id: 'loc-a', name: 'Lawrenceville', slug: 'lawrenceville' },
      { id: 'loc-b', name: 'Zelienople', slug: 'zelienople' },
    ])
    getRecurringFoodDataMock.mockResolvedValue({
      year: 2026,
      schedules: { 'loc-a': { sunday: { first: 'vendor-a' } } },
      exclusions: {},
    })
    getFoodForLocationYearMock.mockResolvedValue([])
    getFoodVendorsByIdsMock.mockResolvedValue({ 'vendor-a': 'Lawrenceville Recurring' })

    render(createElement(RecurringFoodGrid))
    const exclude = await screen.findAllByRole('button', {
      name: /Skip Lawrenceville Recurring on/i,
    })
    fireEvent.click(exclude[0])
    const confirmButton = await screen.findByRole('button', { name: 'confirm-exclusion' })
    expect(confirmButton).toBeTruthy()
    const locAOnConfirm = confirmationModalProps.at(-1)?.onConfirm
    if (!locAOnConfirm) throw new Error('Expected loc-A confirmation handler')

    fireEvent.click(screen.getByRole('tab', { name: 'Zelienople' }))
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'confirm-exclusion' })).toBeNull()
    })

    await act(async () => {
      await locAOnConfirm()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(setRecurringFoodExclusionMock).not.toHaveBeenCalled()
    expect(closeModal).toHaveBeenCalledWith('confirm-exclusion')
  })

  it('locks only the date being saved, leaving the rest of the list clickable', async () => {
    // A grid-wide lock meant a second edit could never be started, so the save
    // queue stayed one deep and every selection cost a server round trip.
    const pendingSave = deferred<void>()
    getActiveLocationsMock.mockResolvedValue([
      { id: 'loc-a', name: 'Lawrenceville', slug: 'lawrenceville' },
    ])
    getRecurringFoodDataMock.mockResolvedValue({
      year: 2026,
      schedules: { 'loc-a': { sunday: { first: 'vendor-a' } } },
      exclusions: {},
    })
    getFoodForLocationYearMock.mockResolvedValue([])
    getFoodVendorsByIdsMock.mockResolvedValue({ 'vendor-a': 'Lawrenceville Recurring' })
    setRecurringFoodExclusionMock.mockReturnValue(pendingSave.promise)

    render(createElement(RecurringFoodGrid))
    const dates = await screen.findAllByRole('button', {
      name: /Skip Lawrenceville Recurring on/i,
    })
    expect(dates.length).toBeGreaterThan(1)

    fireEvent.click(dates[0])
    await screen.findByRole('button', { name: 'confirm-exclusion' })
    const onConfirm = confirmationModalProps.at(-1)?.onConfirm
    if (!onConfirm) throw new Error('Expected a confirmation handler')

    // Leave the write in flight.
    await act(async () => {
      void onConfirm()
      await Promise.resolve()
    })

    await waitFor(() => {
      expect((dates[0] as HTMLButtonElement).disabled).toBe(true)
    })
    expect((dates[1] as HTMLButtonElement).disabled).toBe(false)

    await act(async () => {
      pendingSave.resolve()
      await Promise.resolve()
    })
    await waitFor(() => {
      expect((dates[0] as HTMLButtonElement).disabled).toBe(false)
    })
  })

  it('waits for queued saves before restoring the grid after a failed save', async () => {
    // Restoring mid-queue replaced a queued edit's optimistic state with the
    // server's older value, and nothing rewrote it once that edit had saved.
    const firstSave = deferred<void>()
    const secondSave = deferred<void>()
    getActiveLocationsMock.mockResolvedValue([
      { id: 'loc-a', name: 'Lawrenceville', slug: 'lawrenceville' },
    ])
    getRecurringFoodDataMock.mockResolvedValue({
      year: 2026,
      schedules: { 'loc-a': { sunday: { first: 'vendor-a' } } },
      exclusions: {},
    })
    getFoodForLocationYearMock.mockResolvedValue([])
    getFoodVendorsByIdsMock.mockResolvedValue({ 'vendor-a': 'Lawrenceville Recurring' })
    setRecurringFoodExclusionMock
      .mockReturnValueOnce(firstSave.promise)
      .mockReturnValueOnce(secondSave.promise)

    render(createElement(RecurringFoodGrid))
    const dates = await screen.findAllByRole('button', {
      name: /Skip Lawrenceville Recurring on/i,
    })

    for (const date of dates.slice(0, 2)) {
      fireEvent.click(date)
      await screen.findByRole('button', { name: 'confirm-exclusion' })
      const onConfirm = confirmationModalProps.at(-1)?.onConfirm
      if (!onConfirm) throw new Error('Expected a confirmation handler')
      await act(async () => {
        void Promise.resolve(onConfirm()).catch(() => {})
        await Promise.resolve()
      })
    }

    const loadsBeforeFailure = getRecurringFoodDataMock.mock.calls.length
    await act(async () => {
      firstSave.reject(new Error('save failed'))
    })
    await waitFor(() => expect(setRecurringFoodExclusionMock).toHaveBeenCalledTimes(2))
    expect(getRecurringFoodDataMock).toHaveBeenCalledTimes(loadsBeforeFailure)

    await act(async () => {
      secondSave.resolve()
    })
    await waitFor(() =>
      expect(getRecurringFoodDataMock).toHaveBeenCalledTimes(loadsBeforeFailure + 1),
    )
  })

  it('ignores a slower previous vendor-name fetch after switching tabs', async () => {
    const firstLocationVendors = deferred<Record<string, string>>()
    getActiveLocationsMock.mockResolvedValue([
      { id: 'loc-a', name: 'Lawrenceville', slug: 'lawrenceville' },
      { id: 'loc-b', name: 'Zelienople', slug: 'zelienople' },
    ])
    getRecurringFoodDataMock.mockResolvedValue({
      year: 2026,
      schedules: {
        'loc-a': { sunday: { first: 'vendor-a' } },
        'loc-b': { sunday: { first: 'vendor-b' } },
      },
      exclusions: {},
    })
    getFoodForLocationYearMock.mockResolvedValue([])
    getFoodVendorsByIdsMock.mockImplementation((vendorIds: string[]) => {
      if (vendorIds.includes('vendor-a')) return firstLocationVendors.promise
      return Promise.resolve({ 'vendor-b': 'Zelie Recurring' })
    })

    render(createElement(RecurringFoodGrid))
    await screen.findByRole('tab', { name: 'Zelienople' })

    fireEvent.click(screen.getByRole('tab', { name: 'Zelienople' }))
    expect(
      (await screen.findAllByRole('button', { name: /Skip Zelie Recurring on/i })).length,
    ).toBeGreaterThan(0)

    await act(async () => {
      firstLocationVendors.resolve({ 'vendor-a': 'Lawrenceville Recurring' })
      await firstLocationVendors.promise
    })
    expect(screen.queryAllByText(/Lawrenceville Recurring/)).toHaveLength(0)
    expect(screen.getAllByText(/Zelie Recurring/).length).toBeGreaterThan(0)
  })

  it('offers a jump to the previous year when the selected year is empty', async () => {
    const currentYear = new Date().getFullYear()
    getActiveLocationsMock.mockResolvedValue([
      { id: 'loc-a', name: 'Lawrenceville', slug: 'lawrenceville' },
    ])
    getRecurringFoodDataMock.mockImplementation(async (year) => {
      const schedules: Record<string, Record<string, Record<string, string | null>>> = year ===
      currentYear - 1
        ? { 'loc-a': { sunday: { first: 'vendor-a' } } }
        : {}
      return { year: year ?? currentYear, schedules, exclusions: {} }
    })
    getFoodForLocationYearMock.mockResolvedValue([])
    getFoodVendorsByIdsMock.mockResolvedValue({ 'vendor-a': 'Last Year Truck' })

    render(createElement(RecurringFoodGrid))

    const jump = await screen.findByRole('button', { name: `View ${currentYear - 1}` })
    expect(screen.getByText(new RegExp(`1 slot scheduled for ${currentYear - 1}`))).toBeTruthy()

    fireEvent.click(jump)
    expect((await screen.findAllByText(/Last Year Truck/)).length).toBeGreaterThan(0)
  })

  it('hides the empty fifth week row behind a toggle', async () => {
    getActiveLocationsMock.mockResolvedValue([
      { id: 'loc-a', name: 'Lawrenceville', slug: 'lawrenceville' },
    ])
    getRecurringFoodDataMock.mockResolvedValue({
      year: 2026,
      schedules: { 'loc-a': { sunday: { first: 'vendor-a' } } },
      exclusions: {},
    })
    getFoodForLocationYearMock.mockResolvedValue([])
    getFoodVendorsByIdsMock.mockResolvedValue({ 'vendor-a': 'Truck' })

    render(createElement(RecurringFoodGrid))
    await screen.findAllByText(/Truck/)

    expect(screen.queryByText('5th')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show fifth occurrence' }))
    expect(screen.getByText('5th')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Hide fifth occurrence' }))
    expect(screen.queryByText('5th')).toBeNull()
  })

  it('always shows the fifth week row when it has data', async () => {
    getActiveLocationsMock.mockResolvedValue([
      { id: 'loc-a', name: 'Lawrenceville', slug: 'lawrenceville' },
    ])
    getRecurringFoodDataMock.mockResolvedValue({
      year: 2026,
      schedules: { 'loc-a': { sunday: { fifth: 'vendor-a' } } },
      exclusions: {},
    })
    getFoodForLocationYearMock.mockResolvedValue([])
    getFoodVendorsByIdsMock.mockResolvedValue({ 'vendor-a': 'Truck' })

    render(createElement(RecurringFoodGrid))
    await screen.findAllByText(/Truck/)

    expect(screen.getByText('5th')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Show fifth occurrence' })).toBeNull()
  })
})
