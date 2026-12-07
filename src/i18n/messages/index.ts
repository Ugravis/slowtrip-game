import { blueprintEn, blueprintFr } from './blueprint'
import { climateEn, climateFr } from './climate'
import { controlsEn, controlsFr } from './controls'
import { coreEn, coreFr } from './core'
import { garageEn, garageFr } from './garage'
import { hudEn, hudFr } from './hud'
import { labEn, labFr } from './lab'
import { menuEn, menuFr } from './menu'

export const en = { ...coreEn, ...controlsEn, ...hudEn, ...labEn, ...blueprintEn, ...garageEn, ...menuEn, ...climateEn }
export type MessageKey = keyof typeof en

/** Each domain file types its French table against its English one: a missing key fails the build. */
export const fr: Record<MessageKey, string> = { ...coreFr, ...controlsFr, ...hudFr, ...labFr, ...blueprintFr, ...garageFr, ...menuFr, ...climateFr }
