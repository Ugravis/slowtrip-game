import { describe, expect, it } from 'vitest'
import { TRAILER_IDS, TRAILERS } from '@/game/trailer'
import { VEHICLE_IDS, VEHICLES } from '@/game/vehicle'
import { buildBlueprint, partSpan, trailerTraits, vehicleTraits, type BlueprintPart } from './blueprint'

/** Layers a fuel tank must not cut into: the mechanical parts. */
const MECHANICAL = new Set(['frame', 'axle', 'suspension', 'wheel', 'halfShaft', 'propshaft', 'differential', 'transfer', 'gearbox', 'hydraulic', 'engine'])

/** Whether `p` reaches into the box `[min, max]` (axis-aligned): a rod sampled along its length, any other part by its bounds. */
const cuts = (p: BlueprintPart, min: number[], max: number[]): boolean => {
  const inside = (v: number[], pad: number) => v.every((c, i) => c > min[i]! - pad && c < max[i]! + pad)
  if (p.shape === 'rod') {
    for (let k = 0; k <= 40; k++) {
      const t = k / 40
      if (inside([0, 1, 2].map((i) => { const a = Object.values(p.from)[i]!; return a + (Object.values(p.to)[i]! - a) * t }), p.radius)) return true
    }
    return false
  }
  const spans = (['x', 'y', 'z'] as const).map((k) => partSpan(p, k))
  return spans.every(([a, b], i) => a < max[i]! && b > min[i]!)
}

describe('vehicle blueprint', () => {
  it.each(['fastTracked', 'fastBogie'] as const)('%s: the fuel tanks clear the frame, the running gear and the drive', (id) => {
    const bp = buildBlueprint(VEHICLES[id])
    const tanks = bp.parts.filter((p) => p.layer === 'fuel' && p.shape !== 'point')
    expect(tanks.length).toBeGreaterThan(0)
    for (const t of tanks) {
      const span = (['x', 'y', 'z'] as const).map((k) => partSpan(t, k))
      const hits = bp.parts.filter((p) => MECHANICAL.has(p.layer) && cuts(p, span.map((s) => s[0]), span.map((s) => s[1])))
      expect(hits.map((p) => p.layer)).toEqual([])
    }
  })

  it.each([...VEHICLE_IDS.map((id) => VEHICLES[id]), ...TRAILER_IDS.map((id) => TRAILERS[id])].map((d) => [d.spec.name, d] as const))(
    '%s: wheels on the ground, nothing under it',
    (_, def) => {
      const bp = buildBlueprint(def)
      // Tracks: the sprocket and the idler a side besides the road wheels, the belts under them on the ground.
      const wheels = bp.parts.filter((p) => p.layer === 'wheel')
      const tracked = def.spec.kind === 'tracked'
      expect(wheels).toHaveLength(def.spec.axles.length * 2 + (tracked ? 4 : 0))
      const onGround = bp.parts.filter((p) => p.layer === (tracked ? 'track' : 'wheel'))
      expect(Math.min(...onGround.map((w) => partSpan(w, 'y')[0]))).toBeCloseTo(0, 6)
      // Stands are drawn lowered, resting on the ground: only the rest must clear it.
      const bottom = Math.min(...bp.parts.filter((p) => p.layer !== 'stand').map((p) => partSpan(p, 'y')[0]))
      expect(bottom).toBeGreaterThanOrEqual(-1e-6)
      expect(bp.groundClearance).toBeGreaterThan(0.05)
    },
  )

  it.each(VEHICLE_IDS)('%s: engine, gearbox and a differential on every driven axle', (id) => {
    const def = VEHICLES[id]
    const layers = buildBlueprint(def).parts.map((p) => p.layer)
    expect(layers).toContain('engine')
    const { spec } = def
    // Hydrostatic tracks: a pump, hoses and motors, no gearbox. Mechanical ones: a gearbox, a transfer box
    // (the steering differential inside) and a final drive at each sprocket.
    const tracked = spec.kind === 'tracked'
    const hydro = tracked && spec.transmission.kind === 'hydrostatic'
    expect(layers.includes('gearbox')).toBe(!hydro)
    expect(layers.includes('hydraulic')).toBe(hydro)
    const driven = tracked ? (hydro ? 0 : 2) : spec.driveline.allWheelDrive ? spec.axles.length : spec.axles.filter((a) => a.driven).length
    expect(layers.filter((l) => l === 'differential')).toHaveLength(driven)
    expect(layers.includes('transfer')).toBe(tracked ? !hydro : spec.driveline.allWheelDrive && !spec.roadLayout)
  })

  it('draws the mid engine shaft over the differential to its transaxle, none on a transverse engine', () => {
    const shafts = (id: 'gt3' | 'sedan') => buildBlueprint(VEHICLES[id]).parts.filter((p) => p.layer === 'propshaft')
    expect(shafts('gt3')).toHaveLength(1)
    expect(shafts('sedan')).toHaveLength(0)
  })

  it.each(VEHICLE_IDS.filter((id) => VEHICLES[id].spec.roadLayout))('%s: floor rails low, cut around the wheels', (id) => {
    const { spec } = VEHICLES[id]
    const bp = buildBlueprint(VEHICLES[id])
    const frame = bp.parts.filter((p) => p.layer === 'frame')
    const hubs = bp.parts.filter((p) => p.layer === 'wheel').map((w) => partSpan(w, 'y'))
    for (const f of frame) {
      const [from, to] = partSpan(f, 'z')
      for (const a of spec.axles) expect(to < a.z - spec.wheelRadius || from > a.z + spec.wheelRadius).toBe(true)
      // Below the hubs: along the sills, not halfway up the body.
      expect(partSpan(f, 'y')[1]).toBeLessThan((hubs[0]![0] + hubs[0]![1]) / 2)
    }
  })

  it.each(TRAILER_IDS)('%s: no driveline, a coupler, ramps on carriers', (id) => {
    const def = TRAILERS[id]
    const layers = buildBlueprint(def).parts.map((p) => p.layer)
    expect(layers).not.toContain('engine')
    expect(layers.filter((l) => l === 'coupler')).toHaveLength(1)
    expect(layers.includes('ramp')).toBe(def.spec.carrier !== undefined)
  })

  it('reads the wheel formula from the axles and the driveline', () => {
    expect(vehicleTraits(VEHICLES.gt3).formula).toBe('4x2')
    expect(vehicleTraits(VEHICLES.truck).formula).toBe('6x6')
    expect(vehicleTraits(VEHICLES.heavyTractor).formula).toBe('6x4')
    expect(vehicleTraits(VEHICLES.military).formula).toBe('10x10')
    expect(trailerTraits(TRAILERS.highSemi).use).toBe('liquid')
  })
})
