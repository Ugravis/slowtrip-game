import { coreEn, coreFr } from './core'
import { hudEn, hudFr } from './hud'

export const en = { ...coreEn, ...hudEn }
export type MessageKey = keyof typeof en

/** Each domain file types its French table against its English one: a missing key fails the build. */
export const fr: Record<MessageKey, string> = { ...coreFr, ...hudFr }
