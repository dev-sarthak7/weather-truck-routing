import type { Focus, Route } from '../api'
import { formatTime, timeZoneName } from '../format'
import { RISK } from '../risk'

interface Props {
  route: Route
  focus: Focus | null
  onFocus: (focus: Focus) => void
}

export default function CheckpointList({ route, focus, onFocus }: Props) {
  return (
    <details className="checkpoints">
      <summary>
        Route {route.id} checkpoints and arrival times ({route.checkpoints.length})
      </summary>
      <p>Times are in {timeZoneName()}. Choose a checkpoint to see it on the map.</p>
      <ol>
        {route.checkpoints.map((checkpoint, index) => (
          <li key={index}>
            <button
              type="button"
              aria-pressed={focus?.routeId === route.id && focus.index === index}
              onClick={() => onFocus({ routeId: route.id, index })}
            >
              <span>Mile {Math.round(checkpoint.mile)}</span>
              <span>{formatTime(checkpoint.eta)}</span>
              <span className="level">
                <i style={{ background: RISK[checkpoint.risk].color }} />
                {RISK[checkpoint.risk].label}
              </span>
              <span>{Math.round(checkpoint.wind_mph)} mph</span>
            </button>
          </li>
        ))}
      </ol>
    </details>
  )
}
