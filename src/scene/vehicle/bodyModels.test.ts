/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const MODELS = join(__dirname, '../../../public/models')

/** The JSON chunk of a binary glTF. */
const gltfJson = (file: string): { materials?: { name?: string; pbrMetallicRoughness?: { baseColorTexture?: unknown } }[] } => {
  const bytes = readFileSync(join(MODELS, file))
  const length = bytes.readUInt32LE(12)
  return JSON.parse(bytes.subarray(20, 20 + length).toString('utf8'))
}

describe('exported models', () => {
  // An export without its palette image draws the whole model white.
  it.each(readdirSync(MODELS).filter((f) => f.endsWith('.glb')))('%s keeps its palette texture', (file) => {
    const palettes = (gltfJson(file).materials ?? []).filter((m) => m.name?.endsWith('palette'))
    expect(palettes.length).toBeGreaterThan(0)
    for (const m of palettes) expect(m.pbrMetallicRoughness?.baseColorTexture).toBeDefined()
  })
})
