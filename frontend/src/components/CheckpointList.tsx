import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import type { Focus, Route } from '../api'
import { formatTime, timeZoneName } from '../format'
import { RISK, riskColor } from '../risk'
import type { Theme } from '../theme'

interface Props {
  route: Route
  focus: Focus | null
  theme: Theme
  onFocus: (focus: Focus) => void
}

export default function CheckpointList({ route, focus, theme, onFocus }: Props) {
  const [open, setOpen] = useState(false)
  const [alertsOnly, setAlertsOnly] = useState(false)

  const elevatedCount = route.checkpoints.filter((c) => c.risk !== 'LOW').length
  const showAlertsOnly = alertsOnly && elevatedCount > 0

  const items = route.checkpoints
    .map((checkpoint, index) => ({ checkpoint, index }))
    .filter(({ checkpoint }) => !showAlertsOnly || checkpoint.risk !== 'LOW')

  return (
    <section className="checkpoints" aria-label={`Route ${route.id} checkpoints`}>
      <button
        type="button"
        className="checkpoints-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="checkpoints-title">
          <strong>Route {route.id} checkpoints</strong>
          <span className="section-meta">{route.checkpoints.length}</span>
        </span>
        <ChevronDown size={16} className={`chevron${open ? ' is-open' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <div className="checkpoints-body">
          <div className="checkpoints-toolbar">
            <p className="checkpoints-tz">Times in {timeZoneName()}</p>
            {elevatedCount > 0 && (
              <div className="mini-segmented" role="group" aria-label="Filter checkpoints">
                <button
                  type="button"
                  aria-pressed={!alertsOnly}
                  onClick={() => setAlertsOnly(false)}
                >
                  All
                </button>
                <button
                  type="button"
                  aria-pressed={alertsOnly}
                  onClick={() => setAlertsOnly(true)}
                >
                  Alerts ({elevatedCount})
                </button>
              </div>
            )}
          </div>

          <ol className="checkpoint-list">
            {items.map(({ checkpoint, index }) => {
              const active = focus?.routeId === route.id && focus.index === index
              return (
                <li key={index}>
                  <button
                    type="button"
                    className={`checkpoint-row${active ? ' is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => onFocus({ routeId: route.id, index })}
                  >
                    <span className="cp-mile">Mi {Math.round(checkpoint.mile)}</span>
                    <span className="cp-eta">{formatTime(checkpoint.eta)}</span>
                    <span className="cp-level">
                      <i style={{ background: riskColor(checkpoint.risk, theme) }} />
                      {RISK[checkpoint.risk].label}
                    </span>
                    <span className="cp-wind">{Math.round(checkpoint.wind_mph)} mph</span>
                  </button>
                </li>
              )
            })}
          </ol>
        </div>
      )}
    </section>
  )
}
