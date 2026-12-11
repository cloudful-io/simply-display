import type { MemberBadge } from './family'

export type TemperatureUnit = 'fahrenheit' | 'celsius'

/** Settings the browser needs. Never put secrets here: this object is sent to the client. */
export interface ClientConfig {
  temperatureUnit: TemperatureUnit
  fallbackLocation: { latitude: number; longitude: number; name: string } | null
  idleSeconds: number
  slideSeconds: number
  /** The household's family members, in order: an event's `members` index into this list. */
  familyMembers: MemberBadge[]
}
