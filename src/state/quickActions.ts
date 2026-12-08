import { NEUTRAL_AXES, inputManager, type InputAction } from '@/game/input'
import { PRESSURE_PRESETS, slewControlOf, swingRingOf } from '@/game/vehicle'
import { trailerName, useLangStore, type MessageKey, type Translate } from '@/i18n'
import { trailerSpecs, vehicleSpecs } from './liveSpecs'
import { useDebugStore } from './debugStore'
import { usePlayerStore } from './playerStore'
import { barLinked, useTowBarStore } from './towBarStore'
import {
  coupleOffered,
  lowerRamps,
  raiseRamps,
  strapCoupled,
  uncoupleActive,
  unstrapCoupled,
  useTrailerStore,
} from './trailerStore'
import { useVehicleStore, vehicleBeacon, vehicleIgnition } from './vehicleStore'

/** Icon of a quick menu option: the UI maps it to a Lucide icon. */
export type QuickIcon =
  | 'awd'
  | 'diffLock'
  | 'lowRange'
  | 'rearSteer'
  | 'rampsUp'
  | 'rampsDown'
  | 'strap'
  | 'unstrap'
  | 'couple'
  | 'uncouple'
  | 'engine'
  | 'handbrake'
  | 'lights'
  | 'beacon'
  | 'winch'
  | 'towBar'
  | 'towBarOff'
  | 'view'
  | 'upright'
  | 'getOut'
  | 'getIn'
  | 'fly'
  | 'land'
  | 'next'
  | 'tires'
  | 'workMode'
  | 'turretLock'

/**
 * One option of the quick menu (X held). mechanics: what the HUD panels offered as clicks. shortcuts:
 * the general actions ("General"), most with a key, shown smaller. tires: the pressure presets, under the tire slider.
 */
export interface QuickAction {
  id: string
  group: 'mechanics' | 'shortcuts' | 'tires'
  /** A tire preset's pressure, in bar: what the slider readout previews while it is hovered. */
  value?: number
  label: (t: Translate) => string
  icon: QuickIcon
  /** The key that does the same, shown on the tile. */
  key?: string
  /** A toggle that is on: highlighted. */
  on?: boolean
  /** Shown greyed out, never run; the message says why. */
  disabled?: MessageKey
  run: () => void
}

const SOURCE_ID = 'quick-menu'
/** Margin on top of the crank time before the key is let go anyway (dry tank, broken engine). */
const CRANK_MARGIN_S = 0.4
const IGNITION_POLL_MS = 50
/** A tap of the key: long enough to span a physics step. */
const TAP_MS = 120

/** Tire pressure counts as on a preset within this, in bar (the slider's step is 0.05). */
const PRESET_TOLERANCE = 0.025

let ignitionTimer = 0

/** The active vehicle's engine switch: on once the engine has caught. */
export const activeIgnition = () => vehicleIgnition[useVehicleStore.getState().active]
export const activeBeacon = () => vehicleBeacon[useVehicleStore.getState().active]

/**
 * The ignition key held from the menu, as long as the button is pressed: cranks until the engine catches
 * or the press ends. Returns the release.
 */
export const holdKey = (): (() => void) => {
  window.clearInterval(ignitionTimer)
  inputManager.setAxes(SOURCE_ID, { ...NEUTRAL_AXES, ignition: true })
  return () => inputManager.clearSource(SOURCE_ID)
}

/** The ignition key, turned for the player: held until the engine catches, or tapped to stop it. */
const turnKey = (): void => {
  window.clearInterval(ignitionTimer)
  const id = useVehicleStore.getState().active
  const ignition = vehicleIgnition[id]
  const stopping = ignition.on
  const until = performance.now() + (stopping ? TAP_MS : (ignition.crankTime + CRANK_MARGIN_S) * 1000)
  inputManager.setAxes(SOURCE_ID, { ...NEUTRAL_AXES, ignition: true })
  ignitionTimer = window.setInterval(() => {
    const done = performance.now() >= until || (!stopping && ignition.on) || useVehicleStore.getState().active !== id
    if (!done) return
    window.clearInterval(ignitionTimer)
    inputManager.clearSource(SOURCE_ID)
  }, IGNITION_POLL_MS)
}

const shortcut = (id: string, icon: QuickIcon, key: string, label: (t: Translate) => string, input: InputAction, on?: boolean): QuickAction => ({
  id,
  group: 'shortcuts',
  icon,
  key,
  label,
  on,
  run: () => inputManager.triggerAction(input),
})

/** Mechanics of the driven vehicle: driveline, gearbox, tires and trailer, as the HUD panels offer them. */
const mechanics = (): QuickAction[] => {
  const { active, vehicles, setDrivetrain, setRearSteer, setTirePressure } = useVehicleStore.getState()
  const toggles = vehicles[active]
  const spec = vehicleSpecs[active]
  const list: QuickAction[] = []
  if (spec.driveline.allWheelDrive) {
    list.push({ id: 'awd', group: 'mechanics', icon: 'awd', label: (t) => t('hud.allWheelDrive'), on: toggles.allWheelDrive, run: () => setDrivetrain({ allWheelDrive: !toggles.allWheelDrive }) })
  }
  if (spec.driveline.diffLock) {
    list.push({ id: 'diffLock', group: 'mechanics', icon: 'diffLock', label: (t) => t('hud.diffLock'), on: toggles.diffLock, run: () => setDrivetrain({ diffLock: !toggles.diffLock }) })
  }
  if (spec.gearbox.lowRange) {
    list.push({ id: 'lowRange', group: 'mechanics', icon: 'lowRange', label: (t) => t('hud.lowRange'), on: toggles.lowRange, run: () => setDrivetrain({ lowRange: !toggles.lowRange }) })
  }
  if (spec.rearSteerCenter !== undefined) {
    list.push({ id: 'rearSteer', group: 'mechanics', icon: 'rearSteer', label: (t) => t('drivetrain.rearSteer'), on: toggles.rearSteer, run: () => setRearSteer(!toggles.rearSteer) })
  }
  const ring = swingRingOf(spec)
  if (ring && slewControlOf(ring) === 'camera') {
    // The turret follows the camera, or holds.
    list.push({ ...shortcut('workMode', 'turretLock', 'A', (t) => t('quick.turretLock'), 'toggleWorkMode', toggles.workMode), group: 'mechanics' })
  } else if (ring || spec.tipper) {
    // Driving / work mode: Q / D swing the house, Z / S tip the bed.
    list.push({ ...shortcut('workMode', 'workMode', 'A', (t) => t('quick.workMode'), 'toggleWorkMode', toggles.workMode), group: 'mechanics' })
  }
  // Tracks have no tires to inflate.
  for (const p of spec.kind === 'tracked' ? [] : PRESSURE_PRESETS) {
    const key = `tires.preset.${p.label.toLowerCase()}` as MessageKey
    list.push({
      id: `tires-${p.label}`,
      group: 'tires',
      icon: 'tires',
      value: p.pressure,
      label: (t) => t(key),
      on: Math.abs(toggles.tirePressure - p.pressure) < PRESET_TOLERANCE,
      run: () => setTirePressure(p.pressure),
    })
  }
  const { coupled, offer, stopped, ramps, onDeck, strapped } = useTrailerStore.getState()
  const stopFirst: MessageKey | undefined = stopped ? undefined : 'trailer.stopFirst'
  if (coupled) {
    if (trailerSpecs[coupled].carrier) {
      const rampsOut = ramps === 'down' || ramps === 'lowering'
      list.push(
        rampsOut
          ? { id: 'ramps', group: 'mechanics', icon: 'rampsUp', label: (t) => t('trailer.rampsRaise'), run: () => raiseRamps(active) }
          : { id: 'ramps', group: 'mechanics', icon: 'rampsDown', label: (t) => t('trailer.rampsLower'), disabled: stopFirst, run: () => lowerRamps(active) },
      )
      list.push(
        onDeck === 0 && strapped > 0
          ? { id: 'strap', group: 'mechanics', icon: 'unstrap', label: (t) => t('trailer.unstrap'), run: () => unstrapCoupled(active) }
          : {
              id: 'strap',
              group: 'mechanics',
              icon: 'strap',
              label: (t) => t('trailer.strap'),
              disabled: onDeck === 0 ? 'trailer.strapNone' : stopFirst,
              run: () => strapCoupled(active),
            },
      )
    }
    list.push({ id: 'uncouple', group: 'mechanics', icon: 'uncouple', label: (t) => t('trailer.uncouple'), disabled: stopFirst, run: () => uncoupleActive(active) })
  } else if (offer) {
    list.push({ id: 'couple', group: 'mechanics', icon: 'couple', label: (t) => t('trailer.couple', { trailer: trailerName(useLangStore.getState().lang, offer) }), run: () => coupleOffered(active) })
  }
  return list
}

/**
 * Tow bar: hooked (either end), takes it off; otherwise picks a towed eye (dots show up), again cancels.
 * Picking waits for the vehicle to stop.
 */
const towBarAction = (): QuickAction => {
  const { active } = useVehicleStore.getState()
  const bar = useTowBarStore.getState()
  if (barLinked(active)) return { id: 'towBar', group: 'shortcuts', icon: 'towBarOff', label: (t) => t('towBar.unhook'), on: true, run: bar.detachActive }
  const stopped = useTrailerStore.getState().stopped
  return { id: 'towBar', group: 'shortcuts', icon: 'towBar', label: (t) => t('towBar.hook'), on: bar.picking, disabled: bar.picking || stopped ? undefined : 'trailer.stopFirst', run: bar.togglePicking }
}

/** What the quick menu offers right now: empty in the map view. */
export const quickActions = (): QuickAction[] => {
  const cameraMode = useDebugStore.getState().cameraMode
  if (cameraMode === 'map') return []
  const { mode, nearby } = usePlayerStore.getState()
  const flying = cameraMode === 'fly'
  const fly = shortcut('fly', flying ? 'land' : 'fly', 'F', (t) => t(flying ? 'quick.flyOff' : 'quick.flyOn'), 'toggleFly', flying)
  const next = shortcut('next', 'next', 'Tab', (t) => t('quick.nextVehicle'), 'switchVehicle')
  if (mode !== 'driving') {
    const lamp = shortcut('lamp', 'lights', 'L', (t) => t('quick.lamp'), 'toggleLights', usePlayerStore.getState().held === 'lamp')
    const list = [lamp, fly, next]
    if (nearby) list.unshift(shortcut('getIn', 'getIn', 'E', (t) => t('quick.getIn'), 'interact'))
    return list
  }
  const { active, vehicles } = useVehicleStore.getState()
  // The switch, not the telemetry: the menu follows it live (see `engineOn`).
  const running = vehicleIgnition[active].on
  const list: QuickAction[] = [
    ...mechanics(),
    { id: 'engine', group: 'shortcuts', icon: 'engine', key: 'I', label: (t) => t(running ? 'quick.engineStop' : 'quick.engineStart'), on: running, run: turnKey },
    shortcut('handbrake', 'handbrake', 'P', (t) => t('hud.handbrake'), 'toggleHandbrake', vehicles[active].handbrake),
    shortcut('lights', 'lights', 'L', (t) => t('hud.lights'), 'toggleLights', vehicles[active].lights),
  ]
  // No key: lit with the engine, switched from here only.
  const beacon = vehicleBeacon[active]
  if (beacon) list.push({ id: 'beacon', group: 'shortcuts', icon: 'beacon', label: (t) => t('quick.beacon'), on: beacon.on, run: () => beacon.toggle() })
  if (vehicleSpecs[active].winches?.length) list.push(shortcut('winch', 'winch', 'T', (t) => t('winch.title'), 'toggleWinch'))
  list.push(towBarAction())
  list.push(
    shortcut('view', 'view', 'V', (t) => t('quick.view'), 'toggleView'),
    shortcut('upright', 'upright', 'R', (t) => t('quick.upright'), 'resetVehicle'),
    shortcut('getOut', 'getOut', 'C', (t) => t('quick.getOut'), 'interact'),
    fly,
    next,
  )
  return list
}
