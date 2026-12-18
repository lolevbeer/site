/**
 * Slug generation for collection beforeChange hooks. System code (allowlisted
 * for `overrideAccess: true`): the uniqueness check must see every document.
 */
import type { CollectionSlug, PayloadRequest, Where } from 'payload'

/**
 * Transliterate diacritics to ASCII equivalents
 * e.g., ō → o, ü → u, é → e, ñ → n
 */
function transliterate(str: string): string {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

/**
 * Generate a URL-safe slug from a string
 * Transliterates diacritics, lowercases, and replaces non-alphanumeric with dashes.
 * Also names the label tools' uploads for a beer not yet saved (generate-label-files).
 */
export function slugify(str: string): string {
  return transliterate(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * Generates a unique slug from a name by:
 * 1. Transliterating diacritics to ASCII (ō → o, etc.)
 * 2. Converting to lowercase
 * 3. Replacing non-alphanumeric characters with dashes
 * 4. Removing leading/trailing dashes
 * 5. Appending an incrementing number if the slug already exists
 *
 * `takenIn` lists the fields whose values count as taken. Locations add
 * `aliases`, so a rename never claims another taproom's former slug.
 *
 * System code: uniqueness must hold across every document (drafts and trashed
 * documents included, since a trashed document still holds its unique index),
 * whoever is saving, so the lookups use `overrideAccess: true`. They pass `req`
 * to run inside the save's transaction.
 */
export async function generateUniqueSlug(
  name: string,
  collection: CollectionSlug,
  req: PayloadRequest,
  currentDocId?: string | number,
  takenIn: string[] = ['slug'],
): Promise<string> {
  // Generate base slug from name
  const baseSlug = slugify(name)

  // Check for uniqueness and append number if needed
  let slug = baseSlug
  let counter = 1
  let isUnique = false

  while (!isUnique) {
    // Check if slug exists (excluding current document and its revisions)
    const where: Where = {
      or: takenIn.map((field) => ({ [field]: { in: [slug] } })),
    }

    // Always exclude current document ID if provided (for both create and update)
    if (currentDocId) {
      where.id = { not_equals: currentDocId }
    }

    // Check both published and draft versions
    // Existence checks only — skip relation population and fetch just the slug
    // One at a time, never Promise.all: on a create these are the transaction's
    // first queries, and two in flight both try to start it, which the replica
    // set rejects (MongoServerError code 117) and the save fails.
    const published = await req.payload.find({
      collection,
      where,
      limit: 1,
      depth: 0,
      select: { slug: true },
      draft: false,
      trash: true,
      overrideAccess: true,
      req,
    })
    const drafts = await req.payload.find({
      collection,
      where,
      limit: 1,
      depth: 0,
      select: { slug: true },
      draft: true,
      trash: true,
      overrideAccess: true,
      req,
    })

    // Only consider it a conflict if another document has this slug
    if (published.docs.length === 0 && drafts.docs.length === 0) {
      isUnique = true
    } else {
      slug = `${baseSlug}-${counter}`
      counter++
    }
  }

  return slug
}
