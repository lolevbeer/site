/** Unique keys behind "one send, one invoice" and "one paid invoice, one event". */
import type { MigrateDownArgs, MigrateUpArgs } from '@payloadcms/db-mongodb'

export async function up({ payload }: MigrateUpArgs): Promise<void> {
  // Payload builds the same indexes when it connects, so the options must match its own:
  // sparse only for an optional field, or MongoDB rejects the second one.
  await payload.db.collections['event-invoices'].collection.createIndex(
    { sendKey: 1 },
    { unique: true },
  )
  await payload.db.collections.events.collection.createIndex(
    { invoiceKey: 1 },
    { unique: true, sparse: true },
  )
}

export async function down(_args: MigrateDownArgs): Promise<void> {
  // Keep the indexes on an app rollback: they stop a second invoice or event.
}
