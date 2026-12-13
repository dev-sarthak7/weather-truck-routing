import type { Route } from '../api'
import { riskColor } from '../risk'
import type { Theme } from '../theme'

/**
 * The route drawn as a bar, mile by mile. Bars share one scale so routes compare
 * at a glance, and each checkpoint owns half the gap to its neighbours, matching
 * how the server counts risk miles.
 */
export default function RiskStrip({
  route,
  longestMiles,
  theme,
}: {
  route: Route
  longestMiles: number
  theme: Theme
}) {
  const marks = route.checkpoints
  const end = marks[marks.length - 1].mile

  return (
    <span className="strip" aria-hidden="true" style={{ width: `${(end / longestMiles) * 100}%` }}>
      {marks.map((checkpoint, i) => {
        const from = i > 0 ? (marks[i - 1].mile + checkpoint.mile) / 2 : 0
        const to = i < marks.length - 1 ? (checkpoint.mile + marks[i + 1].mile) / 2 : end
        return <i key={i} style={{ flexGrow: to - from, background: riskColor(checkpoint.risk, theme) }} />
      })}
    </span>
  )
}
