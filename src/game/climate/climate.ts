import { Color, Vector3 } from 'three'

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const
export type Season = (typeof SEASONS)[number]

export const CYCLE_MINUTES = { min: 2, max: 60, default: 20 }

interface SeasonLook {
  sunrise: number
  sunset: number
  /** Sun height at its highest, in radians. */
  noon: number
  sky: Color
  sun: number
  /** Sun disc color, high and on the horizon. */
  highSun: Color
  lowSun: Color
}

const look = (sunrise: number, sunset: number, noonDeg: number, sky: string, sun: number, highSun: string, lowSun: string): SeasonLook => ({
  sunrise,
  sunset,
  noon: (noonDeg * Math.PI) / 180,
  sky: new Color(sky),
  sun,
  highSun: new Color(highSun),
  lowSun: new Color(lowSun),
})

export const SEASON_LOOKS: Record<Season, SeasonLook> = {
  spring: look(6.5, 19.5, 52, '#b4d8ea', 1.7, '#fff0a8', '#ff9460'),
  summer: look(5, 21, 66, '#b4d3e6', 1.8, '#ffe27a', '#ff7426'),
  autumn: look(7, 18.5, 40, '#c3cfd6', 1.5, '#ffcf6a', '#f8501e'),
  winter: look(8, 17, 24, '#ccd6de', 1.2, '#fff3d6', '#ffa878'),
}

const NIGHT_SKY = new Color('#0b1224')
const DUSK_SKY = new Color('#e8935a')
const DAY_HEMI = new Color('#dbeeff')
const NIGHT_HEMI = new Color('#5a6a9a')
const SUN_COLOR = new Color('#ffffff')
/** Mornings lean pink, evenings keep the season's orange. */
const DAWN_SUN = new Color('#ff8f96')
const MOON_COLOR = new Color('#9fb4e0')
/** What glossy surfaces reflect: the sky straight up and the ground below, by day and by night. */
const DAY_ZENITH = new Color('#5d8fc2')
const NIGHT_ZENITH = new Color('#04070f')
const DAY_GROUND = new Color('#2a2219')
const NIGHT_GROUND = new Color('#06050a')

export interface Sky {
  /** Unit vector toward the sun; the moon stands opposite. */
  sunDir: Vector3
  sunColor: Color
  sky: Color
  hemiColor: Color
  hemiIntensity: number
  /** The one directional light: the sun by day, the moon by night. */
  lightDir: Vector3
  lightColor: Color
  lightIntensity: number
  /** 0 by day, 1 in full night. */
  night: number
  /** Reflected by glossy surfaces, the horizon being `sky`. */
  zenith: Color
  ground: Color
}

export const createSky = (): Sky => ({
  sunDir: new Vector3(),
  sunColor: new Color(),
  sky: new Color(),
  hemiColor: new Color(),
  hemiIntensity: 0,
  lightDir: new Vector3(),
  lightColor: new Color(),
  lightIntensity: 0,
  night: 0,
  zenith: new Color(),
  ground: new Color(),
})

const smoothstep = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

const wrapHour = (hour: number): number => ((hour % 24) + 24) % 24

/** The hour after `seconds` of play, a whole day lasting `cycleMinutes`. */
export const advanceHour = (hour: number, seconds: number, cycleMinutes: number): number =>
  wrapHour(hour + (seconds * 24) / (cycleMinutes * 60))

export const formatHour = (hour: number): string => {
  const minutes = Math.floor(wrapHour(hour) * 60)
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** Fills `out` with the sky at `hour`. Allocates nothing: called every frame. */
export const sampleSky = (hour: number, season: Season, out: Sky): Sky => {
  const { sunrise, sunset, noon, sky, sun, highSun, lowSun } = SEASON_LOOKS[season]
  const h = wrapHour(hour)
  const dayLength = sunset - sunrise
  const isDay = h >= sunrise && h <= sunset
  // Share of the day, or of the night, already gone.
  const t = isDay ? (h - sunrise) / dayLength : wrapHour(h - sunset) / (24 - dayLength)
  // -1 (midnight) to 1 (noon), 0 on the horizon.
  const height = Math.sin(Math.PI * t) * (isDay ? 1 : -1)
  const elevation = height * noon
  const azimuth = Math.PI * (isDay ? t : 1 + t)
  out.sunDir.set(Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.sin(azimuth) * Math.cos(elevation) * 0.6).normalize()

  const day = smoothstep(-0.25, 0.3, height)
  const dusk = Math.max(0, 1 - Math.abs(height) / 0.35)
  out.night = 1 - smoothstep(-0.3, 0.05, height)
  out.sky.copy(NIGHT_SKY).lerp(sky, day).lerp(DUSK_SKY, dusk * 0.55)
  out.hemiColor.copy(NIGHT_HEMI).lerp(DAY_HEMI, day)
  out.hemiIntensity = 0.55 + 0.35 * day
  out.zenith.copy(NIGHT_ZENITH).lerp(DAY_ZENITH, day)
  out.ground.copy(NIGHT_GROUND).lerp(DAY_GROUND, day)

  const high = smoothstep(0, 0.6, height)
  out.sunColor.copy(lowSun)
  if (isDay && t < 0.5) out.sunColor.lerp(DAWN_SUN, 0.5)
  out.sunColor.lerp(highSun, high)

  // Both fade to nothing on the horizon, so swapping them there does not show.
  const rise = smoothstep(0, 0.3, Math.abs(height))
  if (height >= 0) {
    out.lightDir.copy(out.sunDir)
    // The light stays whiter than the disc, more so when the sun is high.
    out.lightColor.copy(out.sunColor).lerp(SUN_COLOR, 0.3 + 0.6 * high)
    out.lightIntensity = sun * rise
  } else {
    out.lightDir.copy(out.sunDir).negate()
    out.lightColor.copy(MOON_COLOR)
    out.lightIntensity = 0.5 * rise
  }
  return out
}
