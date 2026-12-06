import { memberBadges, parseFamilyMembers, type FamilyMember, type MemberBadge } from './family'

export type TemperatureUnit = 'fahrenheit' | 'celsius'

/** Settings the browser needs. Never put secrets here: this object is sent to the client. */
export interface ClientConfig {
  temperatureUnit: TemperatureUnit
  fallbackLocation: { latitude: number; longitude: number; name: string } | null
  idleSeconds: number
  slideSeconds: number
  /** FAMILY_MEMBERS, in order: an event's `members` index into this list. */
  familyMembers: MemberBadge[]
}

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? '', 10)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

export function readClientConfig(env: NodeJS.ProcessEnv = process.env): ClientConfig {
  const lat = Number.parseFloat(env.FALLBACK_LATITUDE ?? '')
  const lon = Number.parseFloat(env.FALLBACK_LONGITUDE ?? '')
  return {
    temperatureUnit: env.TEMPERATURE_UNIT === 'celsius' ? 'celsius' : 'fahrenheit',
    fallbackLocation:
      Number.isFinite(lat) && Number.isFinite(lon)
        ? { latitude: lat, longitude: lon, name: env.FALLBACK_LOCATION_NAME ?? '' }
        : null,
    idleSeconds: positiveInt(env.IDLE_SECONDS, 60),
    slideSeconds: positiveInt(env.SLIDE_SECONDS, 15),
    familyMembers: memberBadges(familyMembers(env)),
  }
}

export function calendarUrls(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env.GOOGLE_CALENDAR_ICS_URLS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

export function familyMembers(env: NodeJS.ProcessEnv = process.env): FamilyMember[] {
  return parseFamilyMembers(env.FAMILY_MEMBERS)
}
