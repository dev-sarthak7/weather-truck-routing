import { useState } from 'react'
import { planTrip, type Focus, type Plan, type TripRequest } from './api'
import CheckpointList from './components/CheckpointList'
import RouteList from './components/RouteList'
import RouteMap from './components/RouteMap'
import TripForm from './components/TripForm'

export default function App() {
  const [plan, setPlan] = useState<Plan | null>(null)
  const [selectedId, setSelectedId] = useState('A')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [focus, setFocus] = useState<Focus | null>(null)
  const selectedRoute = plan?.routes.find((route) => route.id === selectedId)

  function selectRoute(id: string) {
    setSelectedId(id)
    setFocus((current) => (current?.routeId === id ? current : null))
  }

  function focusCheckpoint(next: Focus | null) {
    if (next) setSelectedId(next.routeId)
    setFocus(next)
  }

  async function findRoutes(trip: TripRequest) {
    setBusy(true)
    setError('')
    setFocus(null)
    try {
      const result = await planTrip(trip)
      setPlan(result)
      setSelectedId(result.recommended_route_id ?? result.ranking[0])
    } catch (problem) {
      setPlan(null)
      setError((problem as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="app">
      <div className="panel">
        <h1>Truck route weather</h1>
        <TripForm busy={busy} onSubmit={findRoutes} />
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        {plan ? (
          <>
            <RouteList plan={plan} selectedId={selectedId} onSelect={selectRoute} />
            {selectedRoute && <CheckpointList route={selectedRoute} focus={focus} onFocus={focusCheckpoint} />}
          </>
        ) : (
          <p className="hint">Compare up to three truck routes by the weather you will meet along each one.</p>
        )}
      </div>
      <RouteMap
        plan={plan}
        selectedId={selectedId}
        focus={focus}
        onSelect={selectRoute}
        onFocus={focusCheckpoint}
      />
    </main>
  )
}
