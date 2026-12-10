/**
 * Household settings (household mode): what `FAMILY_MEMBERS`, `TEMPERATURE_UNIT`, `FALLBACK_*`,
 * `IDLE_SECONDS` and `SLIDE_SECONDS` hold in single-household mode, stored per household and edited
 * on /settings. Validation follows the environment variables' rules, but reports problems instead
 * of skipping them.
 */
import type { ClientConfig, TemperatureUnit } from './config'
import { MAX_MEMBERS, memberBadges, parseFamilyMembers, WORD, type FamilyMember } from './family'

export interface MemberSetting {
  name: string
  nicknames: string[]
}

export interface HouseholdSettings {
  members: MemberSetting[]
  temperatureUnit: TemperatureUnit
  fallbackLocation: { latitude: number; longitude: number; name: string } | null
  idleSeconds: number
  slideSeconds: number
}

/** The same defaults as the environment variables. */
export const DEFAULT_SETTINGS: HouseholdSettings = {
  members: [],
  temperatureUnit: 'fahrenheit',
  fallbackLocation: null,
  idleSeconds: 60,
  slideSeconds: 15,
}

/** Longest timing accepted: a day. Longer values would overflow the browser's timers. */
export const MAX_SECONDS = 86_400
export const MAX_LOCATION_NAME = 60

/** The form as typed: every field a string, members as rows. */
export interface SettingsForm {
  members: { name: string; nicknames: string }[]
  temperatureUnit: string
  latitude: string
  longitude: string
  locationName: string
  idleSeconds: string
  slideSeconds: string
}

export type SettingsField = 'members' | 'temperatureUnit' | 'fallbackLocation' | 'idleSeconds' | 'slideSeconds'

/** The settings page saves its parts separately: family members, weather, and slideshow timing. */
export type SettingsPart = 'members' | 'weather' | 'timing'

const PART_FIELDS: Record<SettingsPart, (keyof SettingsForm)[]> = {
  members: ['members'],
  weather: ['temperatureUnit', 'latitude', 'longitude', 'locationName'],
  timing: ['idleSeconds', 'slideSeconds'],
}

export const isSettingsPart = (value: unknown): value is SettingsPart => typeof value === 'string' && Object.hasOwn(PART_FIELDS, value)

/** The saved settings with one part replaced by what was submitted; the other parts stay as saved. */
export function withSettingsPart(saved: SettingsForm, submitted: SettingsForm, part: SettingsPart): SettingsForm {
  const merged = { ...saved }
  for (const field of PART_FIELDS[part]) Object.assign(merged, { [field]: submitted[field] })
  return merged
}
export type SettingsErrors = Partial<Record<SettingsField, string>>

export type SettingsResult = { ok: true; settings: HouseholdSettings } | { ok: false; errors: SettingsErrors }

const NUMBER = /^-?\d+(\.\d+)?$/
const WHOLE = /^\d+$/
const ONE_WORD = 'one word (letters, numbers, - or _)'

function validateMembers(rows: SettingsForm['members']): { members?: MemberSetting[]; error?: string } {
  const members: MemberSetting[] = []
  const used = new Map<string, string>()
  for (const row of rows) {
    const name = row.name.trim()
    const nicknames = row.nicknames
      .split(',')
      .map((n) => n.trim())
      .filter(Boolean)
    if (!name && nicknames.length === 0) continue
    if (!name) return { error: `Add a name for the nicknames “${nicknames.join(', ')}”.` }
    if (!WORD.test(name)) return { error: `“${name}” must be ${ONE_WORD}.` }
    const bad = nicknames.find((n) => !WORD.test(n))
    if (bad) return { error: `Nickname “${bad}” must be ${ONE_WORD}.` }
    const own = new Set<string>()
    for (const word of [name, ...nicknames]) {
      const key = word.toLowerCase()
      if (own.has(key)) continue
      const owner = used.get(key)
      if (owner) return { error: `“${word}” is already used for ${owner}. Each name and nickname can belong to one person.` }
      own.add(key)
      used.set(key, name)
    }
    members.push({ name, nicknames: [...new Set(nicknames)].filter((n) => n.toLowerCase() !== name.toLowerCase()) })
  }
  if (members.length > MAX_MEMBERS) return { error: `Up to ${MAX_MEMBERS} family members.` }
  return { members }
}

function validateSeconds(value: string, label: string): { seconds?: number; error?: string } {
  const trimmed = value.trim()
  const n = WHOLE.test(trimmed) ? Number(trimmed) : NaN
  if (!(n >= 1 && n <= MAX_SECONDS)) return { error: `${label} must be a whole number of seconds from 1 to ${MAX_SECONDS}.` }
  return { seconds: n }
}

function validateLocation(form: SettingsForm): { location?: HouseholdSettings['fallbackLocation']; error?: string } {
  const lat = form.latitude.trim()
  const lon = form.longitude.trim()
  const name = form.locationName.trim()
  if (!lat && !lon) return name ? { error: 'Add a latitude and longitude for that place, or clear its name.' } : { location: null }
  if (!lat || !lon) return { error: 'Enter both latitude and longitude, or leave both empty.' }
  const latitude = NUMBER.test(lat) ? Number(lat) : NaN
  const longitude = NUMBER.test(lon) ? Number(lon) : NaN
  if (!(latitude >= -90 && latitude <= 90)) return { error: 'Latitude must be a number from -90 to 90.' }
  if (!(longitude >= -180 && longitude <= 180)) return { error: 'Longitude must be a number from -180 to 180.' }
  if (name.length > MAX_LOCATION_NAME) return { error: `The place name can be up to ${MAX_LOCATION_NAME} characters.` }
  return { location: { latitude, longitude, name } }
}

export function validateSettings(form: SettingsForm): SettingsResult {
  const errors: SettingsErrors = {}
  const members = validateMembers(form.members)
  if (members.error) errors.members = members.error
  const unit = form.temperatureUnit
  if (unit !== 'fahrenheit' && unit !== 'celsius') errors.temperatureUnit = 'Choose Fahrenheit or Celsius.'
  const location = validateLocation(form)
  if (location.error) errors.fallbackLocation = location.error
  const idle = validateSeconds(form.idleSeconds, 'Time before photos return')
  if (idle.error) errors.idleSeconds = idle.error
  const slide = validateSeconds(form.slideSeconds, 'Time per photo')
  if (slide.error) errors.slideSeconds = slide.error
  if (Object.keys(errors).length > 0) return { ok: false, errors }
  return {
    ok: true,
    settings: {
      members: members.members!,
      temperatureUnit: unit as TemperatureUnit,
      fallbackLocation: location.location!,
      idleSeconds: idle.seconds!,
      slideSeconds: slide.seconds!,
    },
  }
}

/** The form a page shows for saved settings. */
export function settingsToForm(settings: HouseholdSettings): SettingsForm {
  const location = settings.fallbackLocation
  return {
    members: settings.members.map((m) => ({ name: m.name, nicknames: m.nicknames.join(', ') })),
    temperatureUnit: settings.temperatureUnit,
    latitude: location ? String(location.latitude) : '',
    longitude: location ? String(location.longitude) : '',
    locationName: location?.name ?? '',
    idleSeconds: String(settings.idleSeconds),
    slideSeconds: String(settings.slideSeconds),
  }
}

export function settingsFormFromData(data: FormData): SettingsForm {
  const text = (key: string) => {
    const value = data.get(key)
    return typeof value === 'string' ? value : ''
  }
  const names = data.getAll('memberName').map(String)
  const nicknames = data.getAll('memberNicknames').map(String)
  return {
    members: names.map((name, i) => ({ name, nicknames: nicknames[i] ?? '' })),
    temperatureUnit: text('temperatureUnit'),
    latitude: text('latitude'),
    longitude: text('longitude'),
    locationName: text('locationName'),
    idleSeconds: text('idleSeconds'),
    slideSeconds: text('slideSeconds'),
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isSeconds = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= MAX_SECONDS

/**
 * Settings as stored in `households.settings`. Anything missing or malformed falls back to its
 * default, so a bad row can't break the display.
 */
export function settingsFromStored(raw: unknown): HouseholdSettings {
  const s = isRecord(raw) ? raw : {}
  const members = Array.isArray(s.members)
    ? s.members.filter(isRecord).flatMap((m) =>
        typeof m.name === 'string' && WORD.test(m.name)
          ? [{ name: m.name, nicknames: Array.isArray(m.nicknames) ? m.nicknames.filter((n): n is string => typeof n === 'string' && WORD.test(n)) : [] }]
          : [],
      )
    : DEFAULT_SETTINGS.members
  const loc = isRecord(s.fallbackLocation) ? s.fallbackLocation : null
  const fallbackLocation =
    loc &&
    typeof loc.latitude === 'number' &&
    typeof loc.longitude === 'number' &&
    Math.abs(loc.latitude) <= 90 &&
    Math.abs(loc.longitude) <= 180
      ? { latitude: loc.latitude, longitude: loc.longitude, name: typeof loc.name === 'string' ? loc.name : '' }
      : null
  return {
    members,
    temperatureUnit: s.temperatureUnit === 'celsius' ? 'celsius' : 'fahrenheit',
    fallbackLocation,
    idleSeconds: isSeconds(s.idleSeconds) ? s.idleSeconds : DEFAULT_SETTINGS.idleSeconds,
    slideSeconds: isSeconds(s.slideSeconds) ? s.slideSeconds : DEFAULT_SETTINGS.slideSeconds,
  }
}

/** Members in the same form `FAMILY_MEMBERS` produces, through the same parser, so tagging behaves identically. */
export function familyMembersFromSettings(settings: HouseholdSettings): FamilyMember[] {
  return parseFamilyMembers(settings.members.map((m) => [m.name, m.nicknames.join('|')].filter(Boolean).join('=')).join(','))
}

export function clientConfigFromSettings(settings: HouseholdSettings): ClientConfig {
  return {
    temperatureUnit: settings.temperatureUnit,
    fallbackLocation: settings.fallbackLocation,
    idleSeconds: settings.idleSeconds,
    slideSeconds: settings.slideSeconds,
    familyMembers: memberBadges(familyMembersFromSettings(settings)),
  }
}
