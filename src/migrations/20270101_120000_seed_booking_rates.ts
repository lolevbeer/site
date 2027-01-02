/**
 * Seed the starting private-event rates into the `booking-rates` global.
 * Does nothing once the global has any space, so staff edits are never overwritten.
 */
import type { MigrateUpArgs } from '@payloadcms/db-mongodb'

const ALL_DAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const

export async function up({ payload, req }: MigrateUpArgs): Promise<void> {
  const current = await payload.findGlobal({
    slug: 'booking-rates',
    depth: 0,
    overrideAccess: true,
    req,
  })
  if (current.spaces?.length) return

  const { docs: locations } = await payload.find({
    collection: 'locations',
    where: { slug: { in: ['lawrenceville', 'zelienople'] } },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const taproomId = (slug: string) => {
    const location = locations.find((doc) => doc.slug === slug)
    if (!location) throw new Error(`No location has the slug "${slug}"; cannot seed booking rates`)
    return location.id
  }

  const lawrenceville = { taproom: taproomId('lawrenceville'), tabTaxPercent: 7 }
  const zelienople = { taproom: taproomId('zelienople'), tabTaxPercent: 6 }
  const table = {
    type: 'table' as const,
    minGuests: 1,
    maxGuests: 10,
    blocks: 'nothing' as const,
    sunThu: { rental: 0 },
    friSat: { rental: 0 },
    weekdays: [...ALL_DAYS],
    instantCheckout: false,
  }
  const buyout = {
    type: 'buyout' as const,
    blocks: 'taproom' as const,
    weekdays: [...ALL_DAYS],
    instantCheckout: true,
  }
  const semiPrivate = {
    type: 'semi-private' as const,
    minGuests: 11,
    blocks: 'space' as const,
    instantCheckout: true,
  }

  await payload.updateGlobal({
    slug: 'booking-rates',
    data: {
      spaces: [
        { ...lawrenceville, ...table, name: 'Lawrenceville table' },
        {
          ...lawrenceville,
          ...semiPrivate,
          name: 'Terrazzo Room',
          maxGuests: 75,
          spilloverMaxGuests: 110,
          sunThu: { rental: 400 },
          friSat: { rental: 450 },
          weekdays: [...ALL_DAYS],
        },
        {
          ...lawrenceville,
          ...buyout,
          name: 'Lawrenceville whole taproom',
          minGuests: 76,
          sunThu: { rental: 1200, minimumFlat: 500, minimumPerGuest: 16 },
          friSat: { rental: 2500, minimumFlat: 800, minimumPerGuest: 20 },
        },
        { ...zelienople, ...table, name: 'Zelienople table' },
        {
          ...zelienople,
          ...semiPrivate,
          name: 'Zelienople semi-private space',
          maxGuests: 49,
          sunThu: { rental: 250 },
          friSat: { rental: 350 },
          weekdays: [...ALL_DAYS],
        },
        {
          ...zelienople,
          ...buyout,
          name: 'Zelienople daytime buyout',
          minGuests: 50,
          maxGuests: 150,
          latestEnd: '16:00',
          sunThu: { rental: 750, minimumFlat: 800 },
          friSat: { rental: 750, minimumFlat: 800 },
        },
        {
          ...zelienople,
          ...buyout,
          name: 'Zelienople evening buyout',
          minGuests: 50,
          maxGuests: 150,
          sunThu: { rental: 1000, minimumFlat: 1200 },
          friSat: { rental: 1500, minimumFlat: 2000 },
        },
      ],
      adjustments: [
        {
          name: 'Off-peak',
          amount: -20,
          unit: 'percent',
          appliesTo: 'rental',
          months: ['1', '2', '3'],
          weekdays: ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday'],
          active: true,
        },
      ],
      // Lawrenceville's limit is not confirmed; staff review its big bookings until it is set.
      taprooms: [
        { taproom: lawrenceville.taproom },
        { taproom: zelienople.taproom, maxGuests: 150 },
      ],
      settings: {
        includedHours: 3,
        extraHourPrice: 150,
        minimumNoticeDays: 14,
        gapMinutes: 60,
        quoteDays: 7,
        checkoutHoldMinutes: 30,
        customerCheckout: false,
      },
    },
    overrideAccess: true,
    req,
  })
}

export async function down(): Promise<void> {
  // Keep the rates and their versions: staff may have edited them, and an older
  // build ignores this global.
}
