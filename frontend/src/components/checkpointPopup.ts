import type { Checkpoint, Hazard } from '../api'
import { formatTime } from '../format'
import { RISK } from '../risk'

/** Popup content built with textContent, so API strings are never parsed as HTML. */
export function checkpointPopup(routeId: string, checkpoint: Checkpoint): HTMLElement {
  const root = document.createElement('div')
  const line = (tag: string, text: string) => {
    const element = document.createElement(tag)
    element.textContent = text
    root.append(element)
    return element
  }

  const drivers = (Object.entries(checkpoint.hazards) as [Hazard, string][])
    .filter(([, level]) => level === checkpoint.risk && level !== 'LOW')
    .map(([hazard]) => hazard)
  const risk = RISK[checkpoint.risk]

  line('strong', `Route ${routeId}, mile ${Math.round(checkpoint.mile)}`)
  line('p', `Arrives ${formatTime(checkpoint.eta)}`)
  line('p', `${risk.label} risk${drivers.length ? ` from ${drivers.join(' and ')}` : ''}`).style.color = risk.color
  line('p', `Wind ${Math.round(checkpoint.wind_mph)} mph, gusts ${Math.round(checkpoint.gust_mph)}`)
  line('p', `Rain ${checkpoint.rain_in.toFixed(2)} in/hr, snow ${checkpoint.snow_in.toFixed(2)} in/hr`)
  line('p', `${checkpoint.temperature_f}°F`)
  return root
}
