import { randomSeed } from '@/game/core/random'

const KEY = 'slow-trip:terrain-seed'

/** Seed kept across reloads; a random one is drawn only on the very first visit. */
export const loadSeed = (): number => {
  try {
    const stored = Number(localStorage.getItem(KEY))
    if (localStorage.getItem(KEY) !== null && Number.isFinite(stored)) return stored
  } catch {
    // Storage unavailable (private mode, sandbox): fall through to a fresh seed.
  }
  const seed = randomSeed()
  saveSeed(seed)
  return seed
}

export const saveSeed = (seed: number): void => {
  try {
    localStorage.setItem(KEY, String(seed))
  } catch {
    // Not persisted: the seed only lives for this session.
  }
}
