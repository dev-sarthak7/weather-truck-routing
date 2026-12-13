import type { Checkpoint, Hazard } from '../api'
import { formatTime } from '../format'
import { RISK, riskColor } from '../risk'
import type { Theme } from '../theme'

/** Popup content built with textContent, so API strings are never parsed as HTML. */
export function checkpointPopup(routeId: string, checkpoint: Checkpoint, theme: Theme = 'light'): HTMLElement {
  const root = document.createElement('div')
  root.className = 'cp-popup'

  const header = document.createElement('div')
  header.className = 'cp-popup-head'

  const title = document.createElement('strong')
  title.textContent = `Route ${routeId} · Mile ${Math.round(checkpoint.mile)}`

  const eta = document.createElement('span')
  eta.className = 'cp-popup-eta'
  eta.textContent = formatTime(checkpoint.eta)
  header.append(title, eta)

  const drivers = (Object.entries(checkpoint.hazards) as [Hazard, string][])
    .filter(([, level]) => level === checkpoint.risk && level !== 'LOW')
    .map(([hazard]) => hazard)
  const risk = RISK[checkpoint.risk]

  const riskLine = document.createElement('div')
  riskLine.className = 'cp-popup-risk'
  const dot = document.createElement('i')
  dot.style.background = riskColor(checkpoint.risk, theme)
  const riskText = document.createElement('span')
  riskText.textContent = `${risk.label} risk${drivers.length ? ` (${drivers.join(' & ')})` : ''}`
  riskLine.append(dot, riskText)

  const grid = document.createElement('dl')
  grid.className = 'cp-popup-grid'
  const addStat = (label: string, value: string) => {
    const dt = document.createElement('dt')
    dt.textContent = label
    const dd = document.createElement('dd')
    dd.textContent = value
    grid.append(dt, dd)
  }

  addStat('Wind', `${Math.round(checkpoint.wind_mph)} mph (gust ${Math.round(checkpoint.gust_mph)})`)
  addStat('Rain', `${checkpoint.rain_in.toFixed(2)} in/hr`)
  addStat('Snow', `${checkpoint.snow_in.toFixed(2)} in/hr`)
  addStat('Temp', `${checkpoint.temperature_f}°F`)

  root.append(header, riskLine, grid)
  return root
}
