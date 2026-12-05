/** Kilometers, one decimal under a hundred. */
export const formatKm = (meters: number): string => {
  const km = meters / 1000
  return `${km < 100 ? km.toFixed(1) : Math.round(km)} km`
}

/** Liters, one decimal under a hundred. */
export const formatLiters = (liters: number): string => `${liters < 100 ? liters.toFixed(1) : Math.round(liters)} L`

/** Liters per minute, as the fuel gauge shows the draw. */
export const formatFlow = (litersPerMinute: number): string => `${litersPerMinute.toFixed(2)} L/min`

export const formatKmh = (metersPerSecond: number): string => `${Math.round(metersPerSecond * 3.6)} km/h`

/** Hours and minutes past the hour, minutes and seconds under it. */
export const formatDuration = (seconds: number): string => {
  const s = Math.floor(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min ${String(s % 60).padStart(2, '0')} s`
}
