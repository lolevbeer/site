const CROP = 'https://images.untp.beer/crop?'
const PHOTO = /^https:\/\/(?:assets\.untappd\.com|untappd\.s3\.amazonaws\.com)\/photos\/[\w-]+\/[\w.-]+\.(?:jpe?g|png|webp)$/i

/** Use Untappd's own 2x crop for the 96px review slot. Rebuild rather than
 * forwarding arbitrary crop parameters or a caller-controlled redirect. */
export function reviewThumbnail(source: string): string | null {
  const photo = source.startsWith(CROP) ? new URL(source).searchParams.get('url') : source
  if (!photo || !PHOTO.test(photo)) return null
  return `${CROP}width=192&height=192&stripmeta=true&url=${encodeURIComponent(photo)}`
}
