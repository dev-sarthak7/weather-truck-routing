import type { Plan } from '../api'
import { formatDuration, formatTime } from '../format'
import { RISK } from '../risk'
import RiskStrip from './RiskStrip'

interface Props {
  plan: Plan
  selectedId: string
  onSelect: (id: string) => void
}

export default function RouteList({ plan, selectedId, onSelect }: Props) {
  const longestMiles = Math.max(...plan.routes.map((r) => r.checkpoints[r.checkpoints.length - 1].mile))

  return (
    <section aria-label="Route options">
      <h2>
        {plan.origin.label} to {plan.destination.label}
      </h2>
      {plan.warnings.map((warning) => (
        <p className="notice" key={warning}>
          {warning}
        </p>
      ))}
      {plan.reasons.length > 0 && <p className="reasons">{plan.reasons.join(' ')}</p>}
      <ul className="routes">
        {plan.routes.map((route) => (
          <li key={route.id}>
            <button type="button" aria-pressed={route.id === selectedId} onClick={() => onSelect(route.id)}>
              <span className="shield" aria-label={`Route ${route.id}`}>
                {route.id}
              </span>
              <span className="route-facts">
                <strong>{formatDuration(route.duration_hours)}</strong>
                <span>{Math.round(route.distance_miles)} mi</span>
                <span className="arrival">Arrives {formatTime(route.checkpoints[route.checkpoints.length - 1].eta)}</span>
                <RiskStrip route={route} longestMiles={longestMiles} />
                <span className="exposure">
                  {(
                    [
                      ['NO_TRAVEL', route.summary.no_travel_miles],
                      ['SEVERE', route.summary.severe_miles],
                      ['HIGH', route.summary.high_miles],
                    ] as const
                  )
                    .filter(([level, miles]) => level !== 'NO_TRAVEL' || miles > 0)
                    .map(([level, miles]) => (
                      <span key={level}>
                        <i style={{ background: RISK[level].color }} />
                        {RISK[level].label} {Math.round(miles)} mi
                      </span>
                    ))}
                </span>
                {route.id === plan.recommended_route_id && <span className="recommended">Recommended</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
