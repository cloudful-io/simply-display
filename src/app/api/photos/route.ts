import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db/client'
import { currentHouseholdId } from '@/lib/household'
import { slideshowPhotos } from '@/lib/householdPhotos'

export const dynamic = 'force-dynamic'

/** The photos the owner picked; none picked is an empty list (the slideshow then shows just the clock). */
export async function GET() {
  const householdId = await currentHouseholdId()
  if (!householdId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    return NextResponse.json({ photos: await slideshowPhotos(await getDb(), householdId) })
  } catch (error) {
    console.error('photos:', error)
    return NextResponse.json({ error: 'Could not load photos.' }, { status: 502 })
  }
}
