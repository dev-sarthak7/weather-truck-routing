import type { FeatureCollection, LineString, Point } from 'geojson'
import maplibregl, { type GeoJSONSource } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import type { Focus, Plan } from '../api'
import { RISK, RISK_LEVELS } from '../risk'
import { checkpointPopup } from './checkpointPopup'
import WeatherLayer from './WeatherLayer'

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'
const SELECTED = '#0b4f9c'
const UNSELECTED = '#8c979f'
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

interface Props {
  plan: Plan | null
  selectedId: string
  focus: Focus | null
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

function checkpointFeatures(plan: Plan, selectedId: string): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: plan.routes.flatMap((route) =>
      route.checkpoints.map((checkpoint, index) => ({
        type: 'Feature' as const,
        properties: {
          route: route.id,
          index,
          selected: route.id === selectedId,
          color: RISK[checkpoint.risk].color,
          // draw the selected route, then the worse risk, on top
          order: (route.id === selectedId ? 10 : 0) + RISK_LEVELS.indexOf(checkpoint.risk),
        },
        geometry: { type: 'Point' as const, coordinates: [checkpoint.lon, checkpoint.lat] },
      })),
    ),
  }
}

function addLayers(map: maplibregl.Map) {
  map.addSource('routes', { type: 'geojson', data: EMPTY })
  map.addSource('checkpoints', { type: 'geojson', data: EMPTY })
  const layout = {
    'line-join': 'round' as const,
    'line-cap': 'round' as const,
    'line-sort-key': ['case', ['get', 'selected'], 1, 0] as maplibregl.ExpressionSpecification,
  }
  map.addLayer({
    id: 'route-line',
    type: 'line',
    source: 'routes',
    layout,
    paint: {
      'line-color': ['case', ['get', 'selected'], SELECTED, UNSELECTED],
      'line-width': ['case', ['get', 'selected'], 5, 3],
    },
  })
  // wide invisible line so routes are easy to click
  map.addLayer({ id: 'route-hit', type: 'line', source: 'routes', paint: { 'line-width': 16, 'line-opacity': 0 } })
  map.addLayer({
    id: 'checkpoints',
    type: 'circle',
    source: 'checkpoints',
    layout: { 'circle-sort-key': ['get', 'order'] },
    paint: {
      'circle-color': ['get', 'color'],
      // smaller when zoomed out, so 10 mile spacing does not merge into a blob
      'circle-radius': [
        'interpolate', ['linear'], ['zoom'],
        4, ['case', ['get', 'selected'], 4, 2.5],
        8, ['case', ['get', 'selected'], 8, 5],
      ],
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': ['case', ['get', 'selected'], 1.5, 1],
    },
  })
}

export default function RouteMap({ plan, selectedId, focus, onSelect, onFocus }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<maplibregl.Map | null>(null) // set once the style has loaded
  const selected = plan?.routes.find((route) => route.id === selectedId)

  // Map event handlers are registered once, so they read the latest props from here.
  const latest = useRef({ onSelect, onFocus })
  useEffect(() => {
    latest.current = { onSelect, onFocus }
  }, [onSelect, onFocus])

  useEffect(() => {
    const map = new maplibregl.Map({
      container: container.current!,
      style: STYLE_URL,
      center: [-98.5, 39],
      zoom: 3.6,
      attributionControl: { customAttribution: 'Routes by TomTom, weather by Open-Meteo' },
    })
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')

    map.on('load', () => {
      addLayers(map)
      setMap(map)
    })
    map.on('click', 'route-hit', (event) => latest.current.onSelect(String(event.features![0].properties.id)))
    map.on('click', 'checkpoints', (event) => {
      const { route, index } = event.features![0].properties
      latest.current.onFocus({ routeId: String(route), index: Number(index) })
    })
    for (const layer of ['route-hit', 'checkpoints']) {
      map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'))
      map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''))
    }

    return () => {
      setMap(null)
      map.remove()
    }
  }, [])

  // Selection only swaps the data; the map itself is never rebuilt.
  useEffect(() => {
    if (!map) return
    map.getSource<GeoJSONSource>('routes')!.setData(plan ? routeFeatures(plan, selectedId) : EMPTY)
    map.getSource<GeoJSONSource>('checkpoints')!.setData(plan ? checkpointFeatures(plan, selectedId) : EMPTY)
  }, [map, plan, selectedId])

  useEffect(() => {
    if (!map || !plan) return

    const bounds = new maplibregl.LngLatBounds()
    plan.routes.forEach((route) => route.geometry.forEach((point) => bounds.extend(point)))
    // the extra space at the top keeps routes clear of the weather controls
    map.fitBounds(bounds, { padding: { top: 215, right: 56, bottom: 72, left: 56 }, duration: 700 })

    const markers = [plan.origin, plan.destination].map((place, i) => {
      const element = document.createElement('div')
      element.className = 'endpoint'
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
    const popup = new maplibregl.Popup({ offset: 10, maxWidth: '260px', closeOnClick: false })
      .setLngLat(position)
      .setDOMContent(checkpointPopup(route.id, checkpoint))
      .addTo(map)
    const close = () => latest.current.onFocus(null)
    popup.on('close', close)
    if (!map.getBounds().contains(position)) map.easeTo({ center: position })

    return () => {
      popup.off('close', close)
      popup.remove()
    }
  }, [map, plan, focus])

  return (
    <div className="map">
      <div ref={container} className="map-canvas" />
      {map && plan && selected && <WeatherLayer map={map} route={selected} departure={plan.departure} />}
      <ul className="legend" aria-label="Risk levels">
        {RISK_LEVELS.map((level) => (
          <li key={level}>
            <i style={{ background: RISK[level].color }} />
            {RISK[level].label}
          </li>
        ))}
      </ul>
    </div>
  )
}
