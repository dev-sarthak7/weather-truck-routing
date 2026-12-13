/**
 * Draws the forecast grid as a smooth image. The geometry is worked out once per
 * grid; each slider step only blends four known values per pixel, so it keeps up
 * with dragging.
 */
import type { Corridor, Variable } from './api'
import type { Theme } from './theme'

export type Stop = [value: number, red: number, green: number, blue: number, alpha: number]

export interface ScaleSpec {
  label: string
  unit: string
  stops: Stop[]
}

/** Light-mode stops sit on the thresholds used for risk. */
export const SCALES_LIGHT: Record<Variable, ScaleSpec> = {
  wind: {
    label: 'Wind',
    unit: 'mph',
    stops: [
      [0, 178, 224, 220, 0.4],
      [15, 102, 186, 188, 0.6],
      [25, 48, 144, 172, 0.78],
      [35, 32, 102, 168, 0.85],
      [45, 76, 62, 152, 0.9],
      [55, 114, 34, 130, 0.94],
    ],
  },
  rain: {
    label: 'Rain',
    unit: 'in/hr',
    stops: [
      [0, 142, 198, 244, 0],
      [0.02, 142, 198, 244, 0.52],
      [0.1, 92, 164, 232, 0.74],
      [0.25, 46, 122, 206, 0.84],
      [0.5, 28, 86, 168, 0.9],
      [1, 18, 46, 114, 0.94],
    ],
  },
  snow: {
    label: 'Snow',
    unit: 'in/hr',
    stops: [
      [0, 196, 176, 232, 0],
      [0.05, 196, 176, 232, 0.52],
      [0.5, 166, 136, 214, 0.74],
      [1, 136, 98, 194, 0.84],
      [2, 104, 62, 166, 0.9],
      [3, 72, 34, 124, 0.94],
    ],
  },
}

/** Luminous dark-mode stops stay readable over the dark vector basemap. */
export const SCALES_DARK: Record<Variable, ScaleSpec> = {
  wind: {
    label: 'Wind',
    unit: 'mph',
    stops: [
      [0, 48, 132, 138, 0.35],
      [15, 56, 178, 172, 0.56],
      [25, 64, 200, 224, 0.74],
      [35, 92, 154, 255, 0.84],
      [45, 172, 114, 255, 0.9],
      [55, 228, 102, 236, 0.95],
    ],
  },
  rain: {
    label: 'Rain',
    unit: 'in/hr',
    stops: [
      [0, 64, 156, 255, 0],
      [0.02, 64, 156, 255, 0.45],
      [0.1, 50, 173, 255, 0.68],
      [0.25, 48, 196, 240, 0.8],
      [0.5, 100, 210, 255, 0.88],
      [1, 180, 234, 255, 0.94],
    ],
  },
  snow: {
    label: 'Snow',
    unit: 'in/hr',
    stops: [
      [0, 174, 138, 246, 0],
      [0.05, 174, 138, 246, 0.48],
      [0.5, 191, 148, 255, 0.7],
      [1, 210, 168, 255, 0.82],
      [2, 228, 196, 255, 0.9],
      [3, 245, 224, 255, 0.95],
    ],
  },
}

export function getScales(theme: Theme): Record<Variable, ScaleSpec> {
  return theme === 'dark' ? SCALES_DARK : SCALES_LIGHT
}

export const SCALES = SCALES_LIGHT

function colorAt(stops: Stop[], value: number): number[] {
  const next = stops.findIndex((stop) => stop[0] >= value)
  if (next === 0) return stops[0].slice(1)
  if (next === -1) return stops[stops.length - 1].slice(1)
  const a = stops[next - 1]
  const b = stops[next]
  const t = (value - a[0]) / (b[0] - a[0])
  return [1, 2, 3, 4].map((i) => a[i] + (b[i] - a[i]) * t)
}

const STEPS = 512

/** Every colour worked out once per theme, so painting is a table lookup. */
function colorTable(stops: Stop[]): Uint8ClampedArray {
  const max = stops[stops.length - 1][0]
  const table = new Uint8ClampedArray(STEPS * 4)
  for (let step = 0; step < STEPS; step++) {
    const [r, g, b, a] = colorAt(stops, (step / (STEPS - 1)) * max)
    table.set([r, g, b, a * 255], step * 4)
  }
  return table
}

function buildTables(scales: Record<Variable, ScaleSpec>) {
  return Object.fromEntries(
    Object.entries(scales).map(([key, { stops }]) => [
      key,
      { table: colorTable(stops), max: stops[stops.length - 1][0] },
    ]),
  ) as Record<Variable, { table: Uint8ClampedArray; max: number }>
}

const TABLES: Record<Theme, Record<Variable, { table: Uint8ClampedArray; max: number }>> = {
  light: buildTables(SCALES_LIGHT),
  dark: buildTables(SCALES_DARK),
}

const WIDTH = 240
const toMercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))
const fromMercator = (y: number) => ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI

export function createRaster(corridor: Corridor) {
  const { spacing, points } = corridor
  const lats = points.map((p) => p.lat)
  const lons = points.map((p) => p.lon)
  const south = Math.min(...lats) - spacing
  const north = Math.max(...lats) + spacing
  const west = Math.min(...lons) - spacing
  const east = Math.max(...lons) + spacing

  // The image is stretched in Mercator, so rows are spaced in Mercator too.
  const top = toMercator(north)
  const bottom = toMercator(south)
  const aspect = (top - bottom) / (((east - west) * Math.PI) / 180)
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = Math.min(480, Math.max(2, Math.round(WIDTH * aspect)))

  const byCell = new Map(
    points.map((p, i) => [`${Math.round(p.lat / spacing)},${Math.round(p.lon / spacing)}`, i]),
  )
  const size = canvas.width * canvas.height
  const neighbours = new Int32Array(size * 4)
  const weights = new Float32Array(size * 4)

  for (let y = 0; y < canvas.height; y++) {
    const row = fromMercator(top - ((y + 0.5) / canvas.height) * (top - bottom)) / spacing
    for (let x = 0; x < canvas.width; x++) {
      const column = (west + ((x + 0.5) / canvas.width) * (east - west)) / spacing
      const fy = row - Math.floor(row)
      const fx = column - Math.floor(column)
      const corners = [
        [0, 0, (1 - fy) * (1 - fx)],
        [0, 1, (1 - fy) * fx],
        [1, 0, fy * (1 - fx)],
        [1, 1, fy * fx],
      ]
      corners.forEach(([dy, dx, weight], k) => {
        const index = byCell.get(`${Math.floor(row) + dy},${Math.floor(column) + dx}`)
        if (index === undefined) return // outside the corridor: fades the edge
        neighbours[(y * canvas.width + x) * 4 + k] = index
        weights[(y * canvas.width + x) * 4 + k] = weight
      })
    }
  }

  const context = canvas.getContext('2d')!
  const image = context.createImageData(canvas.width, canvas.height)

  function paint(variable: Variable, hour: number, theme: Theme = 'light') {
    const values = points.map((p) => p[variable][hour])
    const { table, max } = TABLES[theme][variable]
    const out = image.data
    for (let pixel = 0; pixel < size; pixel++) {
      let sum = 0
      let coverage = 0
      for (let k = pixel * 4; k < pixel * 4 + 4; k++) {
        sum += values[neighbours[k]] * weights[k]
        coverage += weights[k]
      }
      const target = pixel * 4
      if (!coverage) {
        out[target + 3] = 0
        continue
      }
      const entry = Math.min(STEPS - 1, Math.round((sum / coverage / max) * (STEPS - 1))) * 4
      out[target] = table[entry]
      out[target + 1] = table[entry + 1]
      out[target + 2] = table[entry + 2]
      out[target + 3] = table[entry + 3] * Math.min(1, coverage * 1.5)
    }
    context.putImageData(image, 0, 0)
  }

  const coordinates: [[number, number], [number, number], [number, number], [number, number]] = [
    [west, north],
    [east, north],
    [east, south],
    [west, south],
  ]
  return { canvas, coordinates, paint }
}
