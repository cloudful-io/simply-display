'use server'

import { redirect } from 'next/navigation'
import { connectParams, signIn } from '@/auth'
import { getDb } from '@/lib/db/client'
import { getOwner, listPhotos } from '@/lib/db/households'
import { GoogleAccessError, withAccessToken } from '@/lib/googleCalendar'
import { createPickerSession, isPickerSessionId, MAX_PHOTOS } from '@/lib/googlePhotos'
import { currentHouseholdId } from '@/lib/household'
import { householdPhotosGoogle, importStep, type ImportStep } from '@/lib/householdPhotos'
import { appMode } from '@/lib/mode'
import { encryptionKey } from '@/lib/crypto'
import { blobStore, photoStoreConfigured } from '@/lib/photoStore'

export type PhotoActionError = { error: string; reconnect?: true }

const RECONNECT: PhotoActionError = { error: 'Google access has stopped working. Reconnect Google Photos, then try again.', reconnect: true }

async function household() {
  if (appMode() !== 'household') redirect('/')
  const householdId = await currentHouseholdId()
  if (!householdId) redirect('/signin')
  return householdId
}

/** Sends the owner to Google to allow the Photos Picker, then back to the Photos section. */
export async function connectPhotos() {
  const householdId = await household()
  const owner = await getOwner(await getDb(), householdId)
  if (!owner) redirect('/account')
  await signIn('google', { redirectTo: '/settings#photos' }, connectParams('photos', owner.email))
}

/** A new Picker session for the owner to pick in. */
export async function startPicking(replace: boolean): Promise<{ sessionId: string; pickerUri: string; pollMs: number } | PhotoActionError> {
  const householdId = await household()
  if (!photoStoreConfigured() || !encryptionKey()) return { error: 'Photo storage isn’t set up on this server.' }
  const db = await getDb()
  const google = await householdPhotosGoogle(db, householdId)
  if (!google) return RECONNECT
  const room = replace ? MAX_PHOTOS : MAX_PHOTOS - (await listPhotos(db, householdId)).length
  if (room <= 0) return { error: `You have ${MAX_PHOTOS} photos, the most a household can have. Replace them instead.` }
  try {
    const session = await withAccessToken(google, (token) => createPickerSession(token, room))
    // /autoclose: Google closes the Picker's window when the owner is done.
    return { sessionId: session.id, pickerUri: `${session.pickerUri.replace(/\/$/, '')}/autoclose`, pollMs: session.pollMs }
  } catch (error) {
    if (error instanceof GoogleAccessError) return RECONNECT
    console.error('photos: could not start the Picker:', error)
    return { error: 'Couldn’t reach Google Photos. Try again shortly.' }
  }
}

/** One step of copying what the owner picked (see importStep). */
export async function importPicked(sessionId: string, replace: boolean, failed: string[], copy = true): Promise<ImportStep | PhotoActionError> {
  const householdId = await household()
  if (!isPickerSessionId(sessionId) || !Array.isArray(failed) || failed.length > MAX_PHOTOS || !failed.every((f) => typeof f === 'string')) {
    return { error: 'That pick can’t be read. Start again.' }
  }
  try {
    return await importStep(await getDb(), householdId, sessionId, { replace: replace === true, failed, store: blobStore(), copy: copy !== false })
  } catch (error) {
    if (error instanceof GoogleAccessError) return RECONNECT
    console.error('photos: import failed:', error)
    return { error: 'Couldn’t copy the photos just now. Pick them again to retry; photos already copied are kept.' }
  }
}
