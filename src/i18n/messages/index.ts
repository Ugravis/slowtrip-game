import { blueprintEn, blueprintFr } from './blueprint'
import { coreEn, coreFr } from './core'
import { hudEn, hudFr } from './hud'
import { labEn, labFr } from './lab'

export const en = { ...coreEn, ...hudEn, ...labEn, ...blueprintEn }
export type MessageKey = keyof typeof en

/** Each domain file types its French table against its English one: a missing key fails the build. */
export const fr: Record<MessageKey, string> = { ...coreFr, ...hudFr, ...labFr, ...blueprintFr }
