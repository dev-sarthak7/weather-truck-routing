import maplibregl, { type CanvasSource } from 'maplibre-gl'
import { useEffect, useMemo, useState } from 'react'
import { loadCorridor, type Corridor, type Route, type Variable } from '../api'
import { formatTime } from '../format'
import { createRaster, SCALES } from '../heatmap'

const ID = 'weather'

interface Props {
  map: maplibregl.Map
  route: Route
  departure: string
}

/** Heatmap along the selected route. Slider state lives here, so dragging re-renders nothing else. */
export default function WeatherLayer({ map, route, departure }: Props) {
  const [variable, setVariable] = useState<Variable | null>('wind')
  const [hour, setHour] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ route: Route; corridor?: Corridor; error?: string }>()

  useEffect(() => {
    let current = true // a slow reply for a route we left must not win
    setResult(undefined)
    loadCorridor(route, departure).then(
      (corridor) => current && setResult({ route, corridor }),
      (error: Error) => current && setResult({ route, error: error.message }),
    )
    return () => {
      current = false
    }
  }, [route, departure, attempt])

  const corridor = result?.route === route ? result.corridor : undefined
  const raster = useMemo(() => corridor && createRaster(corridor), [corridor])

  useEffect(() => {
    if (!raster) return
    map.addSource(ID, { type: 'canvas', canvas: raster.canvas, coordinates: raster.coordinates, animate: false })
    // under the place names and the routes
    const firstLabel = map.getStyle().layers.find((l) => l.type === 'symbol')?.id
    map.addLayer(
      { id: ID, type: 'raster', source: ID, paint: { 'raster-opacity': 0.75, 'raster-fade-duration': 0 } },
      firstLabel ?? 'route-line',
    )
    return () => {
      // the map may already be gone when the whole page unmounts
      if (map.style && map.getLayer(ID)) {
        map.removeLayer(ID)
        map.removeSource(ID)
      }
    }
  }, [map, raster])

  useEffect(() => {
    if (!raster || !map.getLayer(ID)) return
    map.setLayoutProperty(ID, 'visibility', variable ? 'visible' : 'none')
    if (!variable) return
    raster.paint(variable, hour)
    const source = map.getSource<CanvasSource>(ID)
    source?.play() // copy the new pixels to the map once
    source?.pause()
  }, [map, raster, variable, hour])

  const dry = corridor && variable && variable !== 'wind' && corridor.points.every((p) => p[variable][hour] === 0)

  return (
    <div className="weather">
      <div className="segmented" role="group" aria-label="Weather heatmap">
        {([...Object.keys(SCALES), null] as (Variable | null)[]).map((key) => (
          <button type="button" key={key ?? 'off'} aria-pressed={variable === key} onClick={() => setVariable(key)}>
            {key ? SCALES[key].label : 'Off'}
          </button>
        ))}
      </div>

      {variable && result?.error && (
        <p role="alert">
          {result.error}{' '}
          <button type="button" className="link" onClick={() => setAttempt(attempt + 1)}>
            Try again
          </button>
        </p>
      )}
      {variable && !result && <p>Loading 48 hours of weather for route {route.id}…</p>}

      {variable && corridor && (
        <>
          <label>
            <span>
              <strong>{formatTime(corridor.times[hour])}</strong>
              <small>{hour ? `${hour} h after departure` : 'at departure'}</small>
            </span>
            <input type="range" min={0} max={corridor.times.length - 1} value={hour} onChange={(e) => setHour(Number(e.target.value))} />
          </label>
          <ul className="scale" aria-label={`${SCALES[variable].label} scale in ${SCALES[variable].unit}`}>
            {SCALES[variable].stops.map(([value, r, g, b]) => (
              <li key={value}>
                <i style={{ background: `rgb(${r} ${g} ${b})` }} />
                {value}
              </li>
            ))}
            <li>{SCALES[variable].unit}</li>
          </ul>
          {dry && <p>No {variable} forecast along route {route.id} at this hour.</p>}
        </>
      )}
    </div>
  )
}
