import { folder, useControls } from 'leva'
import { useEffect } from 'react'
import { modelOf, type VehicleTuning, type VehicleUnitId } from '@/game/vehicle'
import { setDevCargo, vehicleCargo } from '@/state/cargoStore'
import { useDebugStore } from '@/state/debugStore'
import { useVehicleStore, vehicleDamage, vehicleFuel } from '@/state/vehicleStore'
import { onEdit, onPanelEdit } from './levaUtils'
import { vehicleSpecs } from '@/state/liveSpecs'

const schema = (id: VehicleUnitId) => {
  const tuning = useDebugStore.getState().vehicle[modelOf(id)]
  const num = (key: TunedKey, min: number, max: number, step: number, label?: string) => ({
    value: tuning[key],
    min,
    max,
    step,
    label,
    onChange: onEdit<number>((v) => useDebugStore.getState().setVehicle(modelOf(id), { [key]: v })),
  })
  return {
    tuning: { value: vehicleSpecs[id].name, editable: false },
    Fuel: folder({
      // Follows the tank (see `liveInputs`): it keeps draining meanwhile.
      fuel: {
        value: liveInputs(id).fuel,
        min: 0,
        max: 100,
        step: 1,
        label: `fuel % (${vehicleSpecs[id].fuel.capacity} L)`,
        onChange: onPanelEdit<number>((v) => vehicleFuel[id].setShare(v / 100)),
      },
      fuelScale: {
        value: useDebugStore.getState().fuelScale,
        min: 0,
        max: 10,
        step: 0.5,
        label: 'use ×',
        onChange: onEdit<number>((v) => useDebugStore.getState().setFuelScale(v)),
      },
    }),
    Damage: folder({
      // Follows the damage, like the fuel: crashes keep adding meanwhile.
      damage: {
        value: liveInputs(id).damage,
        min: 0,
        max: vehicleDamage[id].capacity,
        step: 10,
        label: 'damage pts',
        onChange: onPanelEdit<number>((v) => vehicleDamage[id].setShare(v / vehicleDamage[id].capacity)),
      },
    }),
    Cargo: folder({
      // Follows the load on board; an edit tops it up (or down) with dev ballast, never below the goods.
      load: {
        value: liveInputs(id).load,
        min: 0,
        max: vehicleSpecs[id].cargo?.maxMass ?? 0,
        step: 10,
        label: 'load kg',
        disabled: !vehicleSpecs[id].cargo,
        onChange: onPanelEdit<number>((v) => setDevCargo(id, v)),
      },
      leveling: {
        value: useDebugStore.getState().leveling,
        min: 0,
        max: 1,
        step: 0.05,
        label: 'self-leveling',
        onChange: onEdit<number>((v) => useDebugStore.getState().setLeveling(v)),
      },
    }),
    Suspension: folder({
      stiffness: num('stiffness', 5, 80, 0.5),
      compression: num('compression', 0, 8, 0.05, 'damp bump'),
      relaxation: num('relaxation', 0, 8, 0.05, 'damp rebound'),
      restLength: num('restLength', 0.25, 1.4, 0.01, 'rest length'),
      maxTravel: num('maxTravel', 0.05, 0.5, 0.01, 'travel ±'),
      // 0 = disconnected sway bar, full articulation.
      antiRoll: num('antiRoll', 0, 150, 1, 'anti-roll'),
      // Height where side forces reach the body: lower = more lean in turns.
      rollCenter: num('rollCenter', 0, 1, 0.01, 'roll center'),
    }),
    Tires: folder(
      {
        frictionSlip: num('frictionSlip', 0.2, 5, 0.05, 'grip'),
        sideFriction: num('sideFriction', 0.1, 3, 0.05, 'side grip'),
      },
      { collapsed: true },
    ),
    Drive: folder(
      {
        engineForce: num('engineForce', 500, 10000, 100, 'N per wheel (AWD)'),
        lowRangeRatio: num('lowRangeRatio', 1, 5, 0.1, 'low range'),
        maxSpeed: num('maxSpeed', 5, 90, 1, 'max m/s'),
        brake: num('brake', 5, 300, 5),
        handbrake: num('handbrake', 20, 500, 10),
        maxSteer: num('maxSteer', 0.2, 0.9, 0.01, 'steer rad'),
      },
      { collapsed: true },
    ),
  }
}

/** Live suspension, tire and drivetrain tuning of the active vehicle; rebuilt on Tab. */
/** Tuning values always set (the optional ones, like the roll assist, have no slider). */
type TunedKey = { [K in keyof VehicleTuning]-?: VehicleTuning[K] extends number ? K : never }[keyof VehicleTuning]

export const useVehicleControls = (): void => {
  const active = useVehicleStore((s) => s.active)
  const [, set] = useControls('Vehicle', () => schema(active), [active])
  // Leva keeps the values of inputs it already knows: push the new vehicle's ones.
  useEffect(() => {
    const t = useDebugStore.getState().vehicle[modelOf(active)]
    // Leva types the nested inputs out of the top-level keys: spread like the tuning.
    set({ ...pick(t, TUNED_KEYS), ...liveInputs(active), tuning: vehicleSpecs[active].name })
  }, [active, set])
  // Fuel, damage and load change in play: the sliders follow, pushed only when a shown value moves.
  useEffect(() => {
    let shown = liveInputs(active)
    const id = window.setInterval(() => {
      const now = liveInputs(active)
      if (now.fuel === shown.fuel && now.damage === shown.damage && now.load === shown.load) return
      shown = now
      // Nested inputs are set by their own keys, which Leva's types only know at the top level.
      set(now as Parameters<typeof set>[0])
    }, LIVE_MS)
    return () => window.clearInterval(id)
  }, [active, set])
}

/** Refresh period of the sliders that follow the game, in ms. */
const LIVE_MS = 250

/** Slider values the game moves on its own: fuel %, damage points, load kg. */
const liveInputs = (id: VehicleUnitId) => ({
  fuel: Math.round((vehicleFuel[id].level / vehicleFuel[id].spec.capacity) * 100),
  damage: Math.round(vehicleDamage[id].points),
  load: Math.round(vehicleCargo[id].mass),
})

const TUNED_KEYS = [
  'stiffness',
  'compression',
  'relaxation',
  'restLength',
  'maxTravel',
  'antiRoll',
  'rollCenter',
  'frictionSlip',
  'sideFriction',
  'engineForce',
  'maxSpeed',
  'lowRangeRatio',
  'brake',
  'handbrake',
  'maxSteer',
] as const satisfies readonly (keyof VehicleTuning)[]

const pick = <K extends keyof VehicleTuning>(t: VehicleTuning, keys: readonly K[]): Pick<VehicleTuning, K> =>
  Object.fromEntries(keys.map((k) => [k, t[k]])) as Pick<VehicleTuning, K>
