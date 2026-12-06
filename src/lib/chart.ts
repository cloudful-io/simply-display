/** Round axis bounds and evenly spaced ticks covering [min, max]. */
export function niceScale(min: number, max: number, targetTicks = 4): { min: number; max: number; ticks: number[] } {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1, ticks: [0, 1] }
  if (min === max) {
    min -= 1
    max += 1
  }
  const rough = (max - min) / targetTicks
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  // 1-2-5 steps keep ticks whole (no 62.5°) once the range spans a few units.
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? 10 * magnitude
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toFixed(10)))
  return { min: lo, max: hi, ticks }
}

/** Hour label for a location-local "YYYY-MM-DDTHH:mm" string, without converting time zones: "9 AM". */
export function hourLabel(localTime: string, locale?: string): string {
  return new Date(`${localTime}:00Z`).toLocaleTimeString(locale ? [locale] : [], { hour: 'numeric', timeZone: 'UTC' })
}

/** Index of the first largest / smallest value. */
export function extremes(values: number[]): { maxIndex: number; minIndex: number } {
  let maxIndex = 0
  let minIndex = 0
  values.forEach((v, i) => {
    if (v > values[maxIndex]) maxIndex = i
    if (v < values[minIndex]) minIndex = i
  })
  return { maxIndex, minIndex }
}

/** Short weekday for a location-local "YYYY-MM-DDTHH:mm" string, without converting time zones: "Mon". */
export function weekdayLabel(localTime: string, locale?: string): string {
  return new Date(`${localTime}:00Z`).toLocaleDateString(locale ? [locale] : [], { weekday: 'short', timeZone: 'UTC' })
}

/** Axis label for an hour: "Now" first, the weekday at midnight, otherwise the hour. */
export function hourTickLabel(localTime: string, isNow: boolean, locale?: string): string {
  if (isNow) return 'Now'
  return localTime.endsWith('T00:00') ? weekdayLabel(localTime, locale) : hourLabel(localTime, locale)
}

/** Title for one page of hours: "Next 24 hours" for the first, else "Mon 9 AM – Tue 8 AM". */
export function pageTitle(hours: { time: string }[], page: number, locale?: string): string {
  if (page === 0 || hours.length === 0) return 'Next 24 hours'
  const first = hours[0].time
  const last = hours[hours.length - 1].time
  return `${weekdayLabel(first, locale)} ${hourLabel(first, locale)} – ${weekdayLabel(last, locale)} ${hourLabel(last, locale)}`
}
