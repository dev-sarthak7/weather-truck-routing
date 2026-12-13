import { Moon, Pencil, Route as RouteIcon, Sun } from 'lucide-react'
import { useState } from 'react'
import { planTrip, type Focus, type Plan, type TripRequest } from './api'
import CheckpointList from './components/CheckpointList'
import RouteList from './components/RouteList'
import RouteMap from './components/RouteMap'
import TripForm, { type TripDraft } from './components/TripForm'
import { formatTime, toLocalInput } from './format'
import { useTheme } from './theme'

export default function App() {
  const [theme, toggleTheme] = useTheme()
  const [draft, setDraft] = useState<TripDraft>(() => ({
    origin: 'Dallas, TX',
    destination: 'Denver, CO',
    departure: toLocalInput(new Date(Date.now() + 3_600_000)),
    load: '35000',
    interval: 25,
  }))
  const [plan, setPlan] = useState<Plan | null>(null)
  const [editingTrip, setEditingTrip] = useState(true)
  const [selectedId, setSelectedId] = useState('A')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [focus, setFocus] = useState<Focus | null>(null)

  const selectedRoute = plan?.routes.find((route) => route.id === selectedId)
  const showForm = !plan || editingTrip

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
      setEditingTrip(false)
    } catch (problem) {
      setPlan(null)
      setError((problem as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="app">
      <RouteMap
        plan={plan}
        selectedId={selectedId}
        focus={focus}
        theme={theme}
        onSelect={selectRoute}
        onFocus={focusCheckpoint}
      />

      <aside className="sheet" aria-label="Trip planner">
        <header className="sheet-header">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <RouteIcon size={16} strokeWidth={2.25} />
            </span>
            <h1>Truck Route Weather</h1>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </header>

        <div className="sheet-body">
          {showForm ? (
            <TripForm
              draft={draft}
              busy={busy}
              canCancel={Boolean(plan)}
              onChange={setDraft}
              onSubmit={findRoutes}
              onCancel={() => setEditingTrip(false)}
            />
          ) : (
            plan && (
              <button
                type="button"
                className="trip-pill"
                onClick={() => setEditingTrip(true)}
                aria-label="Edit trip parameters"
              >
                <span className="trip-pill-main">
                  <strong>
                    {plan.origin.label} → {plan.destination.label}
                  </strong>
                  <span>
                    {formatTime(plan.departure)} · {Number(draft.load || 0).toLocaleString()} lb · Every{' '}
                    {plan.interval_miles} mi
                  </span>
                </span>
                <span className="trip-pill-action">
                  <Pencil size={13} />
                  Edit
                </span>
              </button>
            )
          )}

          {error && (
            <p className="notice notice-error" role="alert">
              {error}
            </p>
          )}

          {plan ? (
            <div className="results">
              <RouteList plan={plan} selectedId={selectedId} theme={theme} onSelect={selectRoute} />
              {selectedRoute && (
                <CheckpointList route={selectedRoute} focus={focus} theme={theme} onFocus={focusCheckpoint} />
              )}
            </div>
          ) : (
            <p className="hint">
              Enter your route, departure time, and cargo weight to compare weather risk across up to three truck routes.
            </p>
          )}
        </div>
      </aside>
    </main>
  )
}
