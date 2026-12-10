/**
 * The Google Photos Picker API, for household mode. The owner picks photos in Google's own Picker;
 * the server then reads the picked items and downloads each one once, sized by Google for a screen.
 * Picker links stop working after about an hour, so the app keeps its own copies (see householdPhotos.ts).
 */
import { ApiUnauthorized, GoogleAccessError } from './googleCalendar'

export { MAX_PHOTOS } from './photoChoice'

const API = 'https://photospicker.googleapis.com/v1'
const REQUEST_TIMEOUT_MS = 10_000
/** A photo download can be a few megabytes. */
const DOWNLOAD_TIMEOUT_MS = 30_000

/** Copies are at most this many pixels on their longer side: enough for a 2K tablet at full sharpness. */
export const PHOTO_MAX_EDGE = 2560
/** Thumbnails on the settings page: squares cropped by Google, sharp at twice their 96px size. */
export const THUMB_EDGE = 192
/** Refuse anything bigger than this from Google (a sized JPEG is usually well under 2 MB). */
export const MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024

type Fetch = typeof fetch

async function call<T>(method: 'GET' | 'POST' | 'DELETE', path: string, accessToken: string, fetchImpl: Fetch, body?: unknown): Promise<T> {
  const res = await fetchImpl(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${accessToken}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (res.ok) return (await res.json().catch(() => ({}))) as T
  const err = (await res.json().catch(() => ({}))) as { error?: { status?: string; message?: string } }
  if (res.status === 401) throw new ApiUnauthorized()
  if (res.status === 403 && (err.error?.status === 'PERMISSION_DENIED' || /scope/i.test(err.error?.message ?? ''))) {
    throw new GoogleAccessError('Photos access was not granted')
  }
  throw new Error(`Google Photos Picker request failed with status ${res.status}${err.error?.status ? ` (${err.error.status})` : ''}`)
}

// ---------- Sessions ----------

export interface PickerSession {
  id: string
  /** Where the owner picks photos (empty when checking on a session; only creating one returns it). */
  pickerUri: string
  /** True once the owner has finished picking. */
  done: boolean
  /** How often to check, in milliseconds (Google's suggestion, at least 2 seconds). */
  pollMs: number
}

interface SessionResponse {
  id?: string
  pickerUri?: string
  mediaItemsSet?: boolean
  pollingConfig?: { pollInterval?: string }
}

/** "5s" or "1.5s" (a protobuf Duration) in milliseconds. */
export function durationMs(value: string | undefined, fallback: number): number {
  const match = value?.match(/^(\d+(?:\.\d+)?)s$/)
  return match ? Math.round(Number(match[1]) * 1000) : fallback
}

const MIN_POLL_MS = 2000

/** Google sends the Picker link when the session is created; a later check may leave it out. */
function toSession(body: SessionResponse, needLink: boolean): PickerSession {
  if (!body.id || (needLink && !body.pickerUri)) throw new Error('Google Photos Picker returned no session')
  return {
    id: body.id,
    pickerUri: body.pickerUri ?? '',
    done: body.mediaItemsSet === true,
    pollMs: Math.max(MIN_POLL_MS, durationMs(body.pollingConfig?.pollInterval, 5000)),
  }
}

export async function createPickerSession(accessToken: string, maxItems: number, fetchImpl: Fetch = fetch): Promise<PickerSession> {
  return toSession(await call<SessionResponse>('POST', '/sessions', accessToken, fetchImpl, { pickingConfig: { maxItemCount: String(maxItems) } }), true)
}

export async function getPickerSession(accessToken: string, sessionId: string, fetchImpl: Fetch = fetch): Promise<PickerSession> {
  return toSession(await call<SessionResponse>('GET', `/sessions/${encodeURIComponent(sessionId)}`, accessToken, fetchImpl), false)
}

/** Tells Google the session is finished; failures are ignored (sessions expire on their own). */
export async function deletePickerSession(accessToken: string, sessionId: string, fetchImpl: Fetch = fetch): Promise<void> {
  await call('DELETE', `/sessions/${encodeURIComponent(sessionId)}`, accessToken, fetchImpl).catch(() => {})
}

/** Picker sessions ids are Google's; only letters, digits, - and _ are let through to a URL. */
export function isPickerSessionId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(value)
}

// ---------- Picked items ----------

/** The fields of a picked media item that are read. */
export interface PickedMediaItem {
  id?: string
  type?: string
  mediaFile?: {
    baseUrl?: string
    mimeType?: string
    mediaFileMetadata?: { width?: number | string; height?: number | string }
  }
}

/** A picked photo, ready to download. */
export interface PickedPhoto {
  mediaId: string
  baseUrl: string
  /** The size of the copy: the original fitted within PHOTO_MAX_EDGE. */
  width: number
  height: number
}

const MAX_PAGES = 30

export async function listPickedItems(accessToken: string, sessionId: string, fetchImpl: Fetch = fetch): Promise<PickedMediaItem[]> {
  const items: PickedMediaItem[] = []
  let pageToken: string | undefined
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({ sessionId, pageSize: '100', ...(pageToken ? { pageToken } : {}) })
    const body = await call<{ mediaItems?: PickedMediaItem[]; nextPageToken?: string }>('GET', `/mediaItems?${params}`, accessToken, fetchImpl)
    items.push(...(body.mediaItems ?? []))
    pageToken = body.nextPageToken
    if (!pageToken) break
  }
  return items
}

/** The size a photo is copied at: fitted within `maxEdge`, never enlarged. */
export function fittedSize(width: number, height: number, maxEdge = PHOTO_MAX_EDGE): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Picked items that are photos with a download link and a size, in the order picked. Videos are skipped. */
export function pickedPhotos(items: PickedMediaItem[]): PickedPhoto[] {
  const seen = new Set<string>()
  const out: PickedPhoto[] = []
  for (const item of items) {
    const file = item.mediaFile
    const width = Number(file?.mediaFileMetadata?.width)
    const height = Number(file?.mediaFileMetadata?.height)
    if (!item.id || seen.has(item.id) || item.type !== 'PHOTO' || !file?.baseUrl?.startsWith('https://')) continue
    if (!(width > 0 && height > 0)) continue
    seen.add(item.id)
    out.push({ mediaId: item.id, baseUrl: file.baseUrl, ...fittedSize(width, height) })
  }
  return out
}

/**
 * Downloads a picked photo, sized by Google to fit PHOTO_MAX_EDGE, or as a square THUMB_EDGE thumbnail.
 * Picker downloads need the access token.
 */
export async function downloadPhoto(
  accessToken: string,
  photo: PickedPhoto,
  fetchImpl: Fetch = fetch,
  size: 'full' | 'thumb' = 'full',
): Promise<{ bytes: Uint8Array; contentType: string }> {
  const params = size === 'thumb' ? `w${THUMB_EDGE}-h${THUMB_EDGE}-c` : `w${PHOTO_MAX_EDGE}-h${PHOTO_MAX_EDGE}`
  const res = await fetchImpl(`${photo.baseUrl}=${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  })
  if (res.status === 401) throw new ApiUnauthorized()
  if (!res.ok) throw new Error(`Photo download failed with status ${res.status}`)
  const contentType = res.headers.get('content-type')?.split(';')[0].trim() ?? ''
  if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(contentType)) throw new Error(`Unexpected photo type ${contentType || '(none)'}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.length === 0 || bytes.length > MAX_DOWNLOAD_BYTES) throw new Error(`Unexpected photo size ${bytes.length}`)
  return { bytes, contentType }
}
