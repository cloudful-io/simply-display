import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db/client'
import { currentHouseholdId } from '@/lib/household'
import { slideshowPhotos } from '@/lib/householdPhotos'
import { appMode } from '@/lib/mode'
import { fetchAlbumPhotos, isAllowedAlbumUrl } from '@/lib/photos'

export const dynamic = 'force-dynamic'

export async function GET() {
  return appMode() === 'household' ? householdPhotos() : albumPhotos()
}

/** The photos the owner picked; none picked is an empty list (the slideshow then shows just the clock). */
async function householdPhotos() {
  const householdId = await currentHouseholdId()
  if (!householdId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    return NextResponse.json({ photos: await slideshowPhotos(await getDb(), householdId) })
  } catch (error) {
    console.error('photos:', error)
    return NextResponse.json({ error: 'Could not load photos.' }, { status: 502 })
  }
}

/** Today's app: the shared album in GOOGLE_PHOTOS_ALBUM_URL. */
async function albumPhotos() {
  const albumUrl = process.env.GOOGLE_PHOTOS_ALBUM_URL ?? ''
  if (!isAllowedAlbumUrl(albumUrl)) {
    return NextResponse.json({ error: 'GOOGLE_PHOTOS_ALBUM_URL is missing or not a Google Photos link.' }, { status: 500 })
  }
  try {
    return NextResponse.json({ photos: await fetchAlbumPhotos(albumUrl) })
  } catch (error) {
    console.error('photos:', error)
    return NextResponse.json({ error: (error as Error).message }, { status: 502 })
  }
}
