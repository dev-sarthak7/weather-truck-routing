import type { Plan } from '../api'
import { formatDuration, formatTime } from '../format'

interface Props {
  plan: Plan
  selectedId: string
  onSelect: (id: string) => void
}

export default function RouteList({ plan, selectedId, onSelect }: Props) {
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
                {route.id === plan.recommended_route_id && <span className="recommended">Recommended</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
