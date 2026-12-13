import type { FeatureCollection, LineString, Point } from 'geojson'
import maplibregl, { type GeoJSONSource } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import type { Focus, Plan } from '../api'
import { RISK, RISK_LEVELS, riskColor } from '../risk'
import type { Theme } from '../theme'
import { checkpointPopup } from './checkpointPopup'
import WeatherLayer from './WeatherLayer'

const STYLES: Record<Theme, string> = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
}
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

function palette(theme: Theme) {
  return theme === 'dark'
    ? { selected: '#0a84ff', unselected: '#636366', stroke: '#1c1c1e' }
    : { selected: '#007aff', unselected: '#8e8e93', stroke: '#ffffff' }
}

interface Props {
  plan: Plan | null
  selectedId: string
  focus: Focus | null
  theme: Theme
  onSelect: (id: string) => void
  onFocus: (focus: Focus | null) => void
}

function routeFeatures(plan: Plan, selectedId: string): FeatureCollection<LineString> {
  return {
    type: 'FeatureCollection',
    features: plan.routes.map((route) => ({
      type: 'Feature',
      properties: { id: route.id, selected: route.id === selectedId },
      geometry: { type: 'LineString', coordinates: route.geometry },
    })),
  }
}

function checkpointFeatures(
  plan: Plan,
  selectedId: string,
  focus: Focus | null,
  theme: Theme,
): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: plan.routes.flatMap((route) =>
      route.checkpoints.map((checkpoint, index) => {
        const isFocused = focus?.routeId === route.id && focus.index === index
        return {
          type: 'Feature' as const,
          properties: {
            route: route.id,
            index,
            selected: route.id === selectedId,
            focused: isFocused,
            color: riskColor(checkpoint.risk, theme),
            // draw the selected route, then the worse risk, then the focused checkpoint on top
            order: (route.id === selectedId ? 10 : 0) + RISK_LEVELS.indexOf(checkpoint.risk) + (isFocused ? 50 : 0),
          },
          geometry: { type: 'Point' as const, coordinates: [checkpoint.lon, checkpoint.lat] },
        }
      }),
    ),
  }
}

function addLayers(map: maplibregl.Map, theme: Theme) {
  if (map.getSource('routes')) return
  const colors = palette(theme)

  map.addSource('routes', { type: 'geojson', data: EMPTY })
  map.addSource('checkpoints', { type: 'geojson', data: EMPTY })

  map.addLayer({
    id: 'route-line',
    type: 'line',
    source: 'routes',
    layout: {
      'line-join': 'round',
      'line-cap': 'round',
      'line-sort-key': ['case', ['get', 'selected'], 1, 0] as maplibregl.ExpressionSpecification,
    },
    paint: {
      'line-color': ['case', ['get', 'selected'], colors.selected, colors.unselected],
      'line-width': ['case', ['get', 'selected'], 5.5, 3],
      'line-opacity': ['case', ['get', 'selected'], 0.95, 0.72],
    },
  })

  // wide invisible line so routes are easy to click
  map.addLayer({ id: 'route-hit', type: 'line', source: 'routes', paint: { 'line-width': 18, 'line-opacity': 0 } })

  map.addLayer({
    id: 'checkpoints',
    type: 'circle',
    source: 'checkpoints',
    layout: { 'circle-sort-key': ['get', 'order'] },
    paint: {
      'circle-color': ['get', 'color'],
      // smaller when zoomed out, so 10 mile spacing does not merge into a blob
      'circle-radius': [
        'interpolate',
        ['linear'],
        ['zoom'],
        4,
        ['case', ['get', 'focused'], 7, ['get', 'selected'], 4.2, 2.5],
        8,
        ['case', ['get', 'focused'], 11, ['get', 'selected'], 7.5, 4.5],
      ],
      'circle-stroke-color': ['case', ['get', 'focused'], colors.selected, colors.stroke],
      'circle-stroke-width': ['case', ['get', 'focused'], 2.5, ['get', 'selected'], 1.6, 1],
    },
  })
}

export default function RouteMap({ plan, selectedId, focus, theme, onSelect, onFocus }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<maplibregl.Map | null>(null)
  const [styleSeq, setStyleSeq] = useState(0)
  const selected = plan?.routes.find((route) => route.id === selectedId)

  const latest = useRef({ onSelect, onFocus, theme })
  useEffect(() => {
    latest.current = { onSelect, onFocus, theme }
  }, [onSelect, onFocus, theme])

  const appliedTheme = useRef(theme)

  useEffect(() => {
    const initialTheme = latest.current.theme
    appliedTheme.current = initialTheme
    const instance = new maplibregl.Map({
      container: container.current!,
      style: STYLES[initialTheme],
      center: [-98.5, 39],
      zoom: 3.6,
      attributionControl: { customAttribution: 'Routes by TomTom, weather by Open-Meteo' },
    })
    instance.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')

    instance.on('style.load', () => {
      addLayers(instance, latest.current.theme)
      setMap(instance)
      setStyleSeq((seq) => seq + 1)
    })
    instance.on('click', 'route-hit', (event) => latest.current.onSelect(String(event.features![0].properties.id)))
    instance.on('click', 'checkpoints', (event) => {
      const { route, index } = event.features![0].properties
      latest.current.onFocus({ routeId: String(route), index: Number(index) })
    })
    for (const layer of ['route-hit', 'checkpoints']) {
      instance.on('mouseenter', layer, () => (instance.getCanvas().style.cursor = 'pointer'))
      instance.on('mouseleave', layer, () => (instance.getCanvas().style.cursor = ''))
    }

    return () => {
      setMap(null)
      instance.remove()
    }
  }, [])

  // Switch basemap style cleanly when theme toggles.
  useEffect(() => {
    if (!map || appliedTheme.current === theme) return
    appliedTheme.current = theme
    map.setStyle(STYLES[theme])
  }, [map, theme])

  // Selection or style reload swaps only GeoJSON data; the map itself stays put.
  useEffect(() => {
    if (!map) return
    const routeSource = map.getSource<GeoJSONSource>('routes')
    const checkpointSource = map.getSource<GeoJSONSource>('checkpoints')
    if (!routeSource || !checkpointSource) return
    routeSource.setData(plan ? routeFeatures(plan, selectedId) : EMPTY)
    checkpointSource.setData(plan ? checkpointFeatures(plan, selectedId, focus, theme) : EMPTY)
  }, [map, plan, selectedId, focus, theme, styleSeq])

  useEffect(() => {
    if (!map || !plan) return

    const bounds = new maplibregl.LngLatBounds()
    plan.routes.forEach((route) => route.geometry.forEach((point) => bounds.extend(point)))
    const desktop = window.innerWidth > 768
    map.fitBounds(bounds, {
      padding: desktop
        ? { top: 185, right: 64, bottom: 72, left: 420 }
        : { top: 185, right: 36, bottom: 68, left: 36 },
      duration: 700,
    })

    const markers = [plan.origin, plan.destination].map((place, i) => {
      const element = document.createElement('div')
      element.className = `endpoint ${i === 0 ? 'endpoint-start' : 'endpoint-end'}`
      element.textContent = i === 0 ? 'Start' : 'End'
      element.title = place.label
      return new maplibregl.Marker({ element, anchor: 'bottom', offset: [0, -8] })
        .setLngLat([place.lon, place.lat])
        .addTo(map)
    })
    return () => markers.forEach((marker) => marker.remove())
  }, [map, plan])

  // The popup follows `focus`, whether it was set from the map or the checkpoint list.
  useEffect(() => {
    const route = plan?.routes.find((r) => r.id === focus?.routeId)
    const checkpoint = focus && route?.checkpoints[focus.index]
    if (!map || !route || !checkpoint) return

    const position: [number, number] = [checkpoint.lon, checkpoint.lat]
    const popup = new maplibregl.Popup({ offset: 12, maxWidth: '280px', closeOnClick: false })
      .setLngLat(position)
      .setDOMContent(checkpointPopup(route.id, checkpoint, theme))
      .addTo(map)
    const close = () => latest.current.onFocus(null)
    popup.on('close', close)

    const desktop = window.innerWidth > 768
    const pixel = map.project(position)
    const canvas = map.getCanvas()
    const obscuredLeft = desktop && pixel.x < 410
    const obscuredTop = pixel.y < 150
    if (!map.getBounds().contains(position) || obscuredLeft || obscuredTop || pixel.x > canvas.clientWidth - 20) {
      map.easeTo({
        center: position,
        padding: desktop ? { top: 160, right: 48, bottom: 48, left: 410 } : { top: 160, right: 24, bottom: 24, left: 24 },
      })
    }

    return () => {
      popup.off('close', close)
      popup.remove()
    }
  }, [map, plan, focus, theme])

  return (
    <div className="map">
      <div ref={container} className="map-canvas" />
      {map && plan && selected && (
        <WeatherLayer map={map} route={selected} departure={plan.departure} theme={theme} styleSeq={styleSeq} />
      )}
      <ul className="legend" aria-label="Risk levels">
        {RISK_LEVELS.map((level) => (
          <li key={level}>
            <i style={{ background: riskColor(level, theme) }} />
            <span>{RISK[level].label}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
