import { readFileSync } from 'node:fs'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { describe, expect, it } from 'vitest'
import { BODY_MODELS } from '@/scene/vehicle/bodyModels'
import { MOTIFS, PAINTED_IDS, paintSpecOf, paletteUse, stampMismatch, zonePieces, type PaletteKey, type PaletteStamp } from './index'

/**
 * The exported models against palette.json: they must be exported from the palette as it stands (stamp), every
 * face must read a known key's cell center, and the keys each part reads are pinned (snapshot): a face given
 * another key in Blender shows up here, to accept (`vitest -u`) or fix.
 */

interface Gltf {
  asset: { extras?: { palette?: PaletteStamp } }
  nodes: { name: string; mesh?: number }[]
  meshes: { primitives: { attributes: Record<string, number>; material?: number }[] }[]
  materials: { name: string }[]
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string }[]
  bufferViews: {
    buffer: number
    byteOffset?: number
    byteLength: number
    byteStride?: number
    extensions?: { EXT_meshopt_compression?: { byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string } }
  }[]
}

const FLOAT = 5126

const readGlb = (file: string): { json: Gltf; bin: Uint8Array } => {
  const data = readFileSync(new URL(`../../../public/models/${file}`, import.meta.url))
  const size = data.readUInt32LE(12)
  const json = JSON.parse(data.subarray(20, 20 + size).toString('utf8')) as Gltf
  const binAt = 20 + size + 8
  return { json, bin: new Uint8Array(data.buffer, data.byteOffset + binAt, data.readUInt32LE(20 + size)) }
}

/** A float VEC2 accessor's values, decoded when its view is meshopt-compressed. */
const floats = ({ json, bin }: ReturnType<typeof readGlb>, index: number): Float32Array => {
  const a = json.accessors[index]!
  if (a.componentType !== FLOAT || a.type !== 'VEC2') throw new Error(`UV accessor ${index}: not float VEC2`)
  const view = json.bufferViews[a.bufferView]!
  const mo = view.extensions?.EXT_meshopt_compression
  let bytes: Uint8Array
  let stride: number
  if (mo) {
    bytes = new Uint8Array(mo.count * mo.byteStride)
    const source = bin.subarray(mo.byteOffset ?? 0, (mo.byteOffset ?? 0) + mo.byteLength)
    MeshoptDecoder.decodeGltfBuffer(bytes, mo.count, mo.byteStride, source, mo.mode, mo.filter ?? 'NONE')
    stride = mo.byteStride
  } else {
    bytes = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)
    stride = view.byteStride ?? 8
  }
  const out = new Float32Array(a.count * 2)
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let i = 0; i < a.count; i++) {
    out[i * 2] = dv.getFloat32((a.byteOffset ?? 0) + i * stride, true)
    out[i * 2 + 1] = dv.getFloat32((a.byteOffset ?? 0) + i * stride + 4, true)
  }
  return out
}

/** Each node's palette keys (its glass primitives left out: they take the glass material, not the palette). */
const keysPerNode = (glb: ReturnType<typeof readGlb>) => {
  const out: Record<string, PaletteKey[]> = {}
  const strays: string[] = []
  for (const node of glb.json.nodes) {
    if (node.mesh === undefined) continue
    const keys = new Set<PaletteKey>()
    for (const p of glb.json.meshes[node.mesh]!.primitives) {
      if (p.material !== undefined && glb.json.materials[p.material]!.name.endsWith('glass')) continue
      const use = paletteUse(floats(glb, p.attributes.TEXCOORD_0!))
      if (use.stray > 0) strays.push(`${node.name}: ${use.stray} vertices`)
      for (const k of use.keys.keys()) keys.add(k)
    }
    if (keys.size > 0) out[node.name] = [...keys].sort()
  }
  return { keys: Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b))), strays }
}

describe.each(['pickup.glb', 'parts.glb'])('%s', (file) => {
  const glb = readGlb(file)

  it('was exported from palette.json as it stands', () => {
    expect(stampMismatch(glb.json.asset.extras?.palette)).toBeNull()
  })

  it('reads only known keys, on cell centers, and the expected ones', async () => {
    await MeshoptDecoder.ready
    const { keys, strays } = keysPerNode(glb)
    expect(strays).toEqual([])
    expect(keys).toMatchSnapshot()
  })
})

/** Every zone a model's (non-glass) faces read. */
const zonesOf = async (file: string): Promise<Set<PaletteKey>> => {
  await MeshoptDecoder.ready
  return new Set(Object.values(keysPerNode(readGlb(file)).keys).flat())
}

describe.each(PAINTED_IDS)('%s paint spec', (id) => {
  const file = BODY_MODELS[id]!.split('/').pop()!
  const spec = paintSpecOf(id)

  it('paints every zone of its model in a piece the garage lists, or keeps it fixed', async () => {
    const zones = await zonesOf(file)
    const pieces = zonePieces(spec.scheme, spec.motifs)
    const listed = new Set([...spec.pieces, ...spec.motifs.map((m) => MOTIFS[m].piece)])
    for (const z of zones) {
      const p = pieces.get(z)
      if (p) expect(listed, `zone ${z}`).toContain(p)
    }
  })

  it('has the zones of each motif it offers, and of each piece it lists (on the model or the kit)', async () => {
    const zones = await zonesOf(file)
    const kit = await zonesOf('parts.glb')
    for (const m of spec.motifs) for (const z of MOTIFS[m].zones) expect(zones, `motif ${m}`).toContain(z)
    for (const p of spec.pieces) expect(spec.scheme[p].some((z) => zones.has(z) || kit.has(z)), `piece ${p}`).toBe(true)
  })
})
