import { NextResponse, type NextRequest } from 'next/server'
import { getDb } from '@/lib/db/client'
import { getPhoto } from '@/lib/db/households'
import { currentHouseholdId } from '@/lib/household'
import { appMode } from '@/lib/mode'
import { blobStore, thumbKey } from '@/lib/photoStore'

export const dynamic = 'force-dynamic'

/**
 * One of the household's photo copies, read from private storage and decrypted. Only the household's own
 * tablets and owner get it (the proxy checks, and the photo must be this household's). A copy never
 * changes (a new pick is a new id), so the browser keeps it. `?size=thumb` gets the settings page's
 * thumbnail instead, or the full copy for photos copied before thumbnails were.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (appMode() !== 'household') return new NextResponse('Not found', { status: 404 })
  const householdId = await currentHouseholdId()
  if (!householdId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params
  try {
    const photo = await getPhoto(await getDb(), householdId, id)
    const store = blobStore()
    const thumb = photo && request.nextUrl.searchParams.get('size') === 'thumb' ? await store.get(thumbKey(photo.storageKey)) : null
    const file = thumb ?? (photo ? await store.get(photo.storageKey) : null)
    if (!file) return new NextResponse('Not found', { status: 404 })
    return new NextResponse(file.body, {
      headers: {
        'Content-Type': file.contentType,
        'Cache-Control': 'private, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    console.error('photo:', error)
    return new NextResponse('Could not load photo', { status: 502 })
  }
}
