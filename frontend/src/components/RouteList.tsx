import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import type { Plan } from '../api'
import { formatDuration, formatTime } from '../format'
import { RISK, riskColor } from '../risk'
import type { Theme } from '../theme'
import RiskStrip from './RiskStrip'

interface Props {
  plan: Plan
  selectedId: string
  theme: Theme
  onSelect: (id: string) => void
}

export default function RouteList({ plan, selectedId, theme, onSelect }: Props) {
  const longestMiles = Math.max(...plan.routes.map((r) => r.checkpoints[r.checkpoints.length - 1].mile))
  const hasRecommendation = Boolean(plan.recommended_route_id)

  return (
    <section className="routes-section" aria-label="Route options">
      <div className="section-head">
        <h2>Routes</h2>
        <span className="section-meta">{plan.routes.length} {plan.routes.length === 1 ? 'option' : 'options'}</span>
      </div>

      {plan.warnings.map((warning) => (
        <div className="notice notice-warn" role="alert" key={warning}>
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{warning}</span>
        </div>
      ))}

      {plan.reasons.length > 0 && (
        <div className={`reason-box ${hasRecommendation ? 'is-good' : 'is-warn'}`}>
          {hasRecommendation ? (
            <CheckCircle2 size={15} aria-hidden="true" />
          ) : (
            <AlertTriangle size={15} aria-hidden="true" />
          )}
          <p>{plan.reasons.join(' ')}</p>
        </div>
      )}

      <ul className="routes">
        {plan.routes.map((route) => {
          const isSelected = route.id === selectedId
          const isRecommended = route.id === plan.recommended_route_id
          const hazards = (
            [
              ['NO_TRAVEL', route.summary.no_travel_miles],
              ['SEVERE', route.summary.severe_miles],
              ['HIGH', route.summary.high_miles],
            ] as const
          ).filter(([, miles]) => miles > 0)

          return (
            <li key={route.id}>
              <button
                type="button"
                className={`route-card${isSelected ? ' is-selected' : ''}`}
                aria-pressed={isSelected}
                onClick={() => onSelect(route.id)}
              >
                <span className={`shield${isSelected ? ' is-selected' : ''}`} aria-label={`Route ${route.id}`}>
                  {route.id}
                </span>

                <span className="route-facts">
                  <span className="route-top">
                    <span className="route-metrics">
                      <strong>{formatDuration(route.duration_hours)}</strong>
                      <span className="route-dist">{Math.round(route.distance_miles)} mi</span>
                    </span>
                    {isRecommended && <span className="badge-recommended">Recommended</span>}
                  </span>

                  <span className="arrival">
                    Arrives {formatTime(route.checkpoints[route.checkpoints.length - 1].eta)}
                  </span>

                  <RiskStrip route={route} longestMiles={longestMiles} theme={theme} />

                  <span className="exposure">
                    {hazards.length > 0 ? (
                      hazards.map(([level, miles]) => (
                        <span key={level} className="exposure-pill">
                          <i style={{ background: riskColor(level, theme) }} />
                          {RISK[level].label} {Math.round(miles)} mi
                        </span>
                      ))
                    ) : (
                      <span className="exposure-pill is-calm">
                        <i style={{ background: riskColor('LOW', theme) }} />
                        No severe or high risk
                      </span>
                    )}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
