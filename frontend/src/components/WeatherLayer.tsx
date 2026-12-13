import { Pause, Play } from 'lucide-react'
import maplibregl, { type CanvasSource } from 'maplibre-gl'
import { useEffect, useMemo, useState } from 'react'
import { loadCorridor, type Corridor, type Route, type Variable } from '../api'
import { formatTime } from '../format'
import { createRaster, getScales } from '../heatmap'
import type { Theme } from '../theme'

const ID = 'weather'

interface Props {
  map: maplibregl.Map
  route: Route
  departure: string
  theme: Theme
  styleSeq: number
}

/** Heatmap along the selected route. Slider state lives here, so dragging re-renders nothing else. */
export default function WeatherLayer({ map, route, departure, theme, styleSeq }: Props) {
  const [variable, setVariable] = useState<Variable | null>('wind')
  const [hour, setHour] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ route: Route; corridor?: Corridor; error?: string }>()

  const scales = getScales(theme)

  useEffect(() => {
    let current = true // a slow reply for a route we left must not win
    setResult(undefined)
    setPlaying(false)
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
  const maxHour = corridor ? corridor.times.length - 1 : 48

  useEffect(() => {
    if (!playing || !corridor || !variable) return
    const timer = window.setInterval(() => {
      setHour((current) => {
        if (current >= maxHour) {
          setPlaying(false)
          return current
        }
        return current + 1
      })
    }, 170)
    return () => window.clearInterval(timer)
  }, [playing, corridor, variable, maxHour])

  useEffect(() => {
    if (!raster || !map.getStyle()) return
    if (map.getLayer(ID)) map.removeLayer(ID)
    if (map.getSource(ID)) map.removeSource(ID)

    map.addSource(ID, { type: 'canvas', canvas: raster.canvas, coordinates: raster.coordinates, animate: false })
    // under the place names and the routes
    const firstLabel = map.getStyle().layers?.find((l) => l.type === 'symbol')?.id
    const before = firstLabel && map.getLayer(firstLabel) ? firstLabel : map.getLayer('route-line') ? 'route-line' : undefined
    map.addLayer(
      { id: ID, type: 'raster', source: ID, paint: { 'raster-opacity': 0.78, 'raster-fade-duration': 0 } },
      before,
    )
    return () => {
      // the map may already be gone when the whole page unmounts or style resets
      try {
        if (map.getStyle() && map.getLayer(ID)) map.removeLayer(ID)
        if (map.getStyle() && map.getSource(ID)) map.removeSource(ID)
      } catch {
        // ignore teardown after map.remove() or mid-setStyle()
      }
    }
  }, [map, raster, styleSeq])

  useEffect(() => {
    if (!raster || !map.getLayer(ID)) return
    map.setLayoutProperty(ID, 'visibility', variable ? 'visible' : 'none')
    if (!variable) return
    raster.paint(variable, hour, theme)
    const source = map.getSource<CanvasSource>(ID)
    source?.play() // copy the new pixels to the map once
    source?.pause()
  }, [map, raster, variable, hour, theme, styleSeq])

  const dry = corridor && variable && variable !== 'wind' && corridor.points.every((p) => p[variable][hour] === 0)

  const gradient = useMemo(() => {
    if (!variable) return ''
    const stops = scales[variable].stops
    const max = stops[stops.length - 1][0]
    const parts = stops.map(([value, r, g, b]) => `rgb(${r} ${g} ${b}) ${(value / max) * 100}%`)
    return `linear-gradient(to right, ${parts.join(', ')})`
  }, [scales, variable])

  function togglePlay() {
    if (hour >= maxHour) setHour(0)
    setPlaying((p) => !p)
  }

  return (
    <div className="weather" aria-label="Weather forecast overlay">
      <div className="weather-tabs" role="group" aria-label="Weather heatmap">
        {([...Object.keys(scales), null] as (Variable | null)[]).map((key) => (
          <button
            type="button"
            key={key ?? 'off'}
            aria-pressed={variable === key}
            onClick={() => {
              setVariable(key)
              if (!key) setPlaying(false)
            }}
          >
            {key ? scales[key].label : 'Off'}
          </button>
        ))}
      </div>

      {variable && result?.error && (
        <p className="weather-msg" role="alert">
          {result.error}{' '}
          <button type="button" className="link" onClick={() => setAttempt(attempt + 1)}>
            Try again
          </button>
        </p>
      )}
      {variable && !result && <p className="weather-msg">Loading 48h weather for route {route.id}…</p>}

      {variable && corridor && (
        <>
          <div className="weather-scrubber">
            <button
              type="button"
              className="play-btn"
              onClick={togglePlay}
              aria-label={playing ? 'Pause forecast animation' : 'Play 48-hour forecast'}
              title={playing ? 'Pause' : 'Play forecast'}
            >
              {playing ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
            </button>
            <div className="scrubber-track">
              <div className="scrubber-meta">
                <strong>{formatTime(corridor.times[hour])}</strong>
                <span className="hour-badge">{hour ? `+${hour}h` : 'Departure'}</span>
              </div>
              <input
                type="range"
                aria-label="Forecast hour"
                min={0}
                max={maxHour}
                value={hour}
                onChange={(e) => {
                  setPlaying(false)
                  setHour(Number(e.target.value))
                }}
              />
            </div>
          </div>

          <div className="scale-wrap" aria-label={`${scales[variable].label} scale in ${scales[variable].unit}`}>
            <div className="scale-bar" style={{ background: gradient }} />
            <div className="scale-ticks">
              {scales[variable].stops.map(([value]) => (
                <span key={value}>{value}</span>
              ))}
              <span className="scale-unit">{scales[variable].unit}</span>
            </div>
          </div>

          {dry && <p className="weather-msg">No {variable} forecast along route {route.id} at this hour.</p>}
        </>
      )}
    </div>
  )
}
