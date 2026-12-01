import { folder, useControls } from 'leva'
import { useEffect } from 'react'
import { VEHICLES, type VehicleId, type VehicleTuning } from '@/game/vehicle'
import { useDebugStore } from '@/state/debugStore'
import { useVehicleStore, vehicleDamage, vehicleFuel } from '@/state/vehicleStore'
import { onEdit } from './levaUtils'

const schema = (id: VehicleId) => {
  const tuning = useDebugStore.getState().vehicle[id]
  const num = (key: keyof VehicleTuning, min: number, max: number, step: number, label?: string) => ({
    value: tuning[key],
    min,
    max,
    step,
    label,
    onChange: onEdit<number>((v) => useDebugStore.getState().setVehicle(id, { [key]: v })),
  })
  const fuelShare = (): number => Math.round((vehicleFuel[id].level / vehicleFuel[id].spec.capacity) * 100)
  return {
    tuning: { value: VEHICLES[id].spec.name, editable: false },
    Fuel: folder({
      // Snapshot when the panel opens or the vehicle changes: the tank keeps draining meanwhile.
      fuel: {
        value: fuelShare(),
        min: 0,
        max: 100,
        step: 1,
        label: `fuel % (${VEHICLES[id].spec.fuel.capacity} L)`,
        onChange: onEdit<number>((v) => vehicleFuel[id].setShare(v / 100)),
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
      // Snapshot when the panel opens or the vehicle changes, like the fuel: crashes keep adding meanwhile.
      damage: {
        value: Math.round(vehicleDamage[id].points),
        min: 0,
        max: vehicleDamage[id].capacity,
        step: 10,
        label: 'damage pts',
        onChange: onEdit<number>((v) => vehicleDamage[id].setShare(v / vehicleDamage[id].capacity)),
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
export const useVehicleControls = (): void => {
  const active = useVehicleStore((s) => s.active)
  const [, set] = useControls('Vehicle', () => schema(active), [active])
  // Leva keeps the values of inputs it already knows: push the new vehicle's ones.
  useEffect(() => {
    const t = useDebugStore.getState().vehicle[active]
    const fuel = vehicleFuel[active]
    // Leva types the nested inputs out of the top-level keys: spread like the tuning.
    const fuelInput = { fuel: Math.round((fuel.level / fuel.spec.capacity) * 100), damage: Math.round(vehicleDamage[active].points) }
    set({ ...pick(t, TUNED_KEYS), ...fuelInput, tuning: VEHICLES[active].spec.name })
  }, [active, set])
}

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
