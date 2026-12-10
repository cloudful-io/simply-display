export interface Photo {
  /**
   * Shared album: a base googleusercontent URL; append `=w{width}-h{height}` to get a sized image.
   * Household mode: the app's own copy (`/api/photos/<id>`), already sized for a screen (`sized`).
   */
  url: string
  width: number
  height: number
  sized?: boolean
}

// Shared-album pages embed each item as ["AF1Qip…",["https://lh3.googleusercontent.com/pw/…",width,height,…
const ITEM_PATTERN = /\["(AF1Qip[^"]+)",\["(https:\/\/lh3\.googleusercontent\.com\/pw\/[^"]+)",(\d+),(\d+)/g

/**
 * Extract photos from a public Google Photos shared-album page.
 * This reads an unofficial page format, so it may break if Google changes the page.
 */
export function parseAlbumHtml(html: string): Photo[] {
  const seen = new Set<string>()
  const photos: Photo[] = []
  for (const match of html.matchAll(ITEM_PATTERN)) {
    const url = match[2]
    if (seen.has(url)) continue
    seen.add(url)
    photos.push({ url, width: Number(match[3]), height: Number(match[4]) })
  }
  return photos
}

export function isAllowedAlbumUrl(raw: string): boolean {
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && (u.hostname === 'photos.app.goo.gl' || u.hostname === 'photos.google.com')
  } catch {
    return false
  }
}

const CACHE_MS = 60 * 60 * 1000
const ALBUM_TIMEOUT_MS = 10_000
let cache: { albumUrl: string; at: number; photos: Photo[] } | null = null

export async function fetchAlbumPhotos(albumUrl: string, now = Date.now()): Promise<Photo[]> {
  if (cache && cache.albumUrl === albumUrl && now - cache.at < CACHE_MS) return cache.photos
  const res = await fetch(albumUrl, {
    redirect: 'follow',
    headers: { 'Accept-Language': 'en' },
    cache: 'no-store',
    signal: AbortSignal.timeout(ALBUM_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`Album request failed with status ${res.status}`)
  const photos = parseAlbumHtml(await res.text())
  if (photos.length === 0) throw new Error('No photos found. Is the album shared by link?')
  cache = { albumUrl, at: now, photos }
  return photos
}
