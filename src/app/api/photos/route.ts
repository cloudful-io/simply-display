import { NextResponse } from 'next/server'
import { fetchAlbumPhotos, isAllowedAlbumUrl } from '@/lib/photos'

export const dynamic = 'force-dynamic'

export async function GET() {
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
