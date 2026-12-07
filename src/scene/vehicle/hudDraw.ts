import { HUD_FUEL_CELLS, type HudDriveReadout, type HudReadout, type HudTerrainReadout } from '@/game/vehicle'

/**
 * The head-up display's panels drawn on their canvas: white lines and text on clear, no shadow. Each
 * panel is laid out on a grid 256 high (768 wide for the main one, 512 for the side ones), scaled
 * to the canvas.
 */

export const GRID_HEIGHT = 256
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
const WHITE = '#ffffff'
const DIM = 'rgba(255, 255, 255, 0.35)'
/** Line width on the grid: about a screen pixel once the display is shrunk to its size in view. */
const LINE = 3

/** Clears the canvas, scales it to the grid and draws the panel's outline with cut corners (`cut` on the grid). */
const begin = (ctx: CanvasRenderingContext2D, gridWidth: number, gridHeight = GRID_HEIGHT, cut = 22) => {
  const { width, height } = ctx.canvas
  const s = width / gridWidth
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, width, height)
  ctx.setTransform(s, 0, 0, s, 0, 0)
  ctx.fillStyle = WHITE
  ctx.strokeStyle = WHITE
  ctx.lineWidth = LINE
  ctx.textBaseline = 'alphabetic'
  const w = gridWidth
  const h = gridHeight
  const i = LINE
  ctx.beginPath()
  ctx.moveTo(i + cut, i)
  ctx.lineTo(w - i, i)
  ctx.lineTo(w - i, h - i - cut)
  ctx.lineTo(w - i - cut, h - i)
  ctx.lineTo(i, h - i)
  ctx.lineTo(i, i + cut)
  ctx.closePath()
  ctx.stroke()
}

const divider = (ctx: CanvasRenderingContext2D, x: number) => {
  ctx.beginPath()
  ctx.moveTo(x, 64)
  ctx.lineTo(x, 192)
  ctx.stroke()
}

/** Small spaced capitals (units, labels), where the browser offers letter spacing. */
const label = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number) => {
  ctx.font = `400 20px ${FONT}`
  if ('letterSpacing' in ctx) ctx.letterSpacing = '4px'
  ctx.fillText(text, x, y)
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
}
const labelWidth = (ctx: CanvasRenderingContext2D, text: string) => {
  ctx.font = `400 20px ${FONT}`
  return ctx.measureText(text).width + text.length * 4
}

/** A value then its unit, right-aligned on `right`. */
const valueRight = (ctx: CanvasRenderingContext2D, value: string, unit: string, right: number, y: number) => {
  ctx.textAlign = 'right'
  label(ctx, unit, right, y)
  const shift = labelWidth(ctx, unit) + 10
  ctx.font = `300 34px ${FONT}`
  ctx.fillText(value, right - shift, y)
}

/** A row of cells: filled up to `lit`, outlined past it. */
const cells = (ctx: CanvasRenderingContext2D, x: number, y: number, count: number, lit: number, w: number, h: number) => {
  for (let i = 0; i < count; i++) {
    const cx = x + i * (w + 6)
    if (i < lit) ctx.fillRect(cx, y, w, h)
    else ctx.strokeRect(cx + LINE / 2, y + LINE / 2, w - LINE, h - LINE)
  }
}

// Lamps, outlined, about 36 wide, centered on (x, y).

/** Parking brake: a P in a circle between two arcs. */
const handbrakeLamp = (ctx: CanvasRenderingContext2D, x: number, y: number) => {
  const r = 12
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.stroke()
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.arc(x, y, r * 1.45, side < 0 ? Math.PI * 0.75 : -Math.PI * 0.25, side < 0 ? Math.PI * 1.25 : Math.PI * 0.25)
    ctx.stroke()
  }
  ctx.save()
  ctx.font = `400 15px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('P', x, y + 1)
  ctx.restore()
}

/** Engine: a block with its cover on top, an intake on the left and an outlet on the right. */
const engineLamp = (ctx: CanvasRenderingContext2D, x: number, y: number) => {
  ctx.beginPath()
  ctx.rect(x - 11, y - 6, 21, 16)
  // Cover.
  ctx.moveTo(x - 6, y - 6)
  ctx.lineTo(x - 6, y - 11)
  ctx.lineTo(x + 5, y - 11)
  ctx.lineTo(x + 5, y - 6)
  // Intake.
  ctx.moveTo(x - 11, y + 2)
  ctx.lineTo(x - 17, y + 2)
  ctx.moveTo(x - 17, y - 3)
  ctx.lineTo(x - 17, y + 7)
  // Outlet.
  ctx.moveTo(x + 10, y)
  ctx.lineTo(x + 16, y - 4)
  ctx.lineTo(x + 16, y + 8)
  ctx.lineTo(x + 10, y + 5)
  ctx.stroke()
}

/** Headlights: a lamp's dome facing right, low beams slanting down to the left. */
const lightsLamp = (ctx: CanvasRenderingContext2D, x: number, y: number) => {
  ctx.beginPath()
  ctx.moveTo(x + 2, y - 10)
  ctx.lineTo(x + 2, y + 10)
  ctx.arc(x + 2, y, 10, Math.PI / 2, -Math.PI / 2, true)
  for (const dy of [-7, 0, 7]) {
    ctx.moveTo(x - 4, y + dy)
    ctx.lineTo(x - 16, y + dy + 4)
  }
  ctx.stroke()
}

/** Main panel: fuel and lamps left, speed center, distance and average draw right. */
export const drawMain = (ctx: CanvasRenderingContext2D, r: HudReadout) => {
  begin(ctx, 768)
  divider(ctx, 262)
  divider(ctx, 506)

  ctx.textAlign = 'center'
  ctx.font = `200 128px ${FONT}`
  ctx.fillText(String(r.speed), 384, 170)
  label(ctx, 'KM/H', 384, 210)

  ctx.textAlign = 'left'
  ctx.font = `300 34px ${FONT}`
  const liters = String(r.fuelLiters)
  ctx.fillText(liters, 44, 104)
  const litersWidth = ctx.measureText(liters).width
  label(ctx, 'L', 44 + litersWidth + 10, 104)
  cells(ctx, 44, 122, HUD_FUEL_CELLS, r.fuelCells, 14, 26)
  // Fixed slots: a lamp coming or going moves nothing else.
  if (r.handbrake) handbrakeLamp(ctx, 66, 196)
  if (r.engineOff) engineLamp(ctx, 132, 196)
  if (r.lights) lightsLamp(ctx, 196, 196)

  valueRight(ctx, (r.distance / 10).toFixed(1), 'KM', 724, 104)
  valueRight(ctx, (r.averageFlow / 100).toFixed(2), 'Ø L/MIN', 724, 152)
}

/** Badge of a driveline setting: white and underlined when on, dim when off; absent without the hardware. */
const badge = (ctx: CanvasRenderingContext2D, text: string, on: boolean, x: number, y: number): number => {
  // The label's trailing letter spacing is not part of the line.
  const w = labelWidth(ctx, text) - 4
  ctx.save()
  ctx.fillStyle = on ? WHITE : DIM
  ctx.textAlign = 'left'
  label(ctx, text, x, y)
  if (on) ctx.fillRect(x, y + 8, w, LINE)
  ctx.restore()
  return w
}

/** A driveline setting the driver can switch from the display. */
export type HudSetting = 'allWheelDrive' | 'diffLock' | 'lowRange'

/** Where a setting's badge was drawn, on the panel's grid: what a press on it switches. */
export interface HudHit {
  setting: HudSetting
  x: number
  y: number
  w: number
  h: number
}

/** Left panel: gear, engine speed as a bar, driveline settings (their badges written into `hits`). */
export const drawDrive = (ctx: CanvasRenderingContext2D, r: HudDriveReadout, hits: HudHit[] = []) => {
  begin(ctx, 512)
  ctx.textAlign = 'center'
  ctx.font = `200 112px ${FONT}`
  ctx.fillText(r.gear, 92, 166)
  divider(ctx, 172)

  ctx.textAlign = 'left'
  ctx.font = `300 34px ${FONT}`
  const rpm = String(r.rpm)
  ctx.fillText(rpm, 204, 104)
  label(ctx, 'RPM', 204 + ctx.measureText(rpm).width + 10, 104)
  const bar = { x: 204, y: 124, w: 268, h: 14 }
  ctx.strokeRect(bar.x + LINE / 2, bar.y + LINE / 2, bar.w - LINE, bar.h - LINE)
  ctx.fillRect(bar.x, bar.y, (bar.w * r.rpmShare) / 100, bar.h)

  let x = 204
  const settings: [HudSetting, string, boolean | null][] = [
    ['allWheelDrive', '4×4', r.allWheelDrive],
    ['diffLock', 'DIFF', r.diffLock],
    ['lowRange', 'LOW', r.lowRange],
  ]
  hits.length = 0
  for (const [setting, text, on] of settings) {
    if (on === null) continue
    const w = badge(ctx, text, on, x, 194)
    // The label and its line, a little room around for the cursor.
    hits.push({ setting, x: x - 10, y: 166, w: w + 20, h: 48 })
    x += w + 24
  }
}

/**
 * Right panel: an artificial horizon (the ground line tipped by the roll and shifted by the pitch,
 * the vehicle's mark fixed), the pitch and roll in degrees, the tire pressure.
 */
export const drawTerrain = (ctx: CanvasRenderingContext2D, r: HudTerrainReadout, pitchLabel: string, rollLabel: string) => {
  begin(ctx, 512)
  const cx = 104
  const cy = 128
  const radius = 72
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.stroke()
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, radius - LINE, 0, Math.PI * 2)
  ctx.clip()
  ctx.translate(cx, cy)
  // Seen from the seat: a right side up roll tips the ground down to the right, a nose up pitch drops it.
  ctx.rotate((r.roll * Math.PI) / 180)
  const shift = Math.max(-radius, Math.min(radius, r.pitch * 2.4))
  ctx.beginPath()
  ctx.moveTo(-radius, shift)
  ctx.lineTo(radius, shift)
  ctx.stroke()
  ctx.restore()
  // The vehicle: two wings and a center point.
  ctx.beginPath()
  ctx.moveTo(cx - 34, cy)
  ctx.lineTo(cx - 12, cy)
  ctx.moveTo(cx + 12, cy)
  ctx.lineTo(cx + 34, cy)
  ctx.stroke()
  ctx.fillRect(cx - 3, cy - 3, 6, 6)
  divider(ctx, 212)

  valueRight(ctx, `${r.pitch}°`, pitchLabel.toUpperCase(), 468, 88)
  valueRight(ctx, `${r.roll}°`, rollLabel.toUpperCase(), 468, 140)
  valueRight(ctx, (r.pressure / 100).toFixed(2), 'BAR', 468, 192)
}

/** Grid side of the extend button. */
export const BUTTON_GRID = 64

/** Lucide's maximize-2 and minimize-2, on their 24 grid; parsed on first use (Path2D is the browser's). */
const ICONS = { maximize: ['M15 3h6v6', 'm21 3-7 7', 'm3 21 7-7', 'M9 21H3v-6'], minimize: ['m14 10 7-7', 'M20 10h-6V4', 'm3 21 7-7', 'M4 14h6v6'] }
const iconPaths: Partial<Record<keyof typeof ICONS, Path2D[]>> = {}
const icon = (name: keyof typeof ICONS): Path2D[] => (iconPaths[name] ??= ICONS[name].map((d) => new Path2D(d)))

/** Extend button: a small outline with cut corners around Lucide's maximize (to open the side panels) or minimize (to close them). */
export const drawButton = (ctx: CanvasRenderingContext2D, extended: boolean) => {
  begin(ctx, BUTTON_GRID, BUTTON_GRID, 12)
  const scale = 1.25
  ctx.save()
  ctx.translate(32 - 12 * scale, 32 - 12 * scale)
  ctx.scale(scale, scale)
  ctx.lineWidth = LINE / scale
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const p of icon(extended ? 'minimize' : 'maximize')) ctx.stroke(p)
  ctx.restore()
}
