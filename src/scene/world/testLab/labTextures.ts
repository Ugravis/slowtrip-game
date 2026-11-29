import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'

/** One grid tile covers 10 m: thin lines every meter, a bold one on the tile border. */
export const GRID_TILE = 10

export const createGridTexture = (): CanvasTexture => {
  const px = 512
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = px
  const g = canvas.getContext('2d')!
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, px, px)
  g.fillStyle = '#d4d4d4'
  for (let k = 1; k < GRID_TILE; k++) {
    const p = (k * px) / GRID_TILE
    g.fillRect(p - 1, 0, 2, px)
    g.fillRect(0, p - 1, px, 2)
  }
  g.fillStyle = '#a8a8a8'
  g.fillRect(0, 0, 4, px)
  g.fillRect(0, 0, px, 4)
  const texture = new CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.anisotropy = 8
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** Label cells: 4:1, text fills ~70% of the cell height. */
export const LABEL_ASPECT = 4
export const LABEL_TEXT_FILL = 0.7

export interface LabelAtlas {
  texture: CanvasTexture
  /** UV rectangle [u0, v0, u1, v1] per label, in input order. */
  rects: [number, number, number, number][]
}

/** Every label drawn once into a shared texture: all labels render in one draw call. */
export const createLabelAtlas = (texts: string[]): LabelAtlas => {
  const cellW = 512
  const cellH = cellW / LABEL_ASPECT
  const cols = 4
  const rows = Math.ceil(texts.length / cols)
  const canvas = document.createElement('canvas')
  canvas.width = cellW * cols
  canvas.height = cellH * rows
  const g = canvas.getContext('2d')!
  g.font = `bold ${Math.round(cellH * LABEL_TEXT_FILL)}px system-ui, sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = '#ffffff'
  g.strokeStyle = 'rgba(0, 0, 0, 0.35)'
  g.lineWidth = 6
  const rects = texts.map((text, i): [number, number, number, number] => {
    const x = (i % cols) * cellW
    const y = Math.floor(i / cols) * cellH
    const maxWidth = cellW - 16
    g.strokeText(text, x + cellW / 2, y + cellH / 2, maxWidth)
    g.fillText(text, x + cellW / 2, y + cellH / 2, maxWidth)
    // Canvas rows go down, texture v goes up.
    return [x / canvas.width, 1 - (y + cellH) / canvas.height, (x + cellW) / canvas.width, 1 - y / canvas.height]
  })
  const texture = new CanvasTexture(canvas)
  texture.anisotropy = 8
  texture.colorSpace = SRGBColorSpace
  return { texture, rects }
}
