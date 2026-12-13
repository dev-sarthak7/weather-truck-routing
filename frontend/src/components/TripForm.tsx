import { useState, type FormEvent } from 'react'
import type { TripRequest } from '../api'
import { timeZoneName, toLocalInput } from '../format'

const INTERVALS = [10, 25, 50]

interface Props {
  busy: boolean
  onSubmit: (trip: TripRequest) => void
}

export default function TripForm({ busy, onSubmit }: Props) {
  const [origin, setOrigin] = useState('Dallas, TX')
  const [destination, setDestination] = useState('Denver, CO')
  const [departure, setDeparture] = useState(() => toLocalInput(new Date(Date.now() + 3_600_000)))
  const [load, setLoad] = useState('35000')
  const [interval, setInterval] = useState(25)

  function submit(event: FormEvent) {
    event.preventDefault()
    onSubmit({
      origin,
      destination,
      departure: new Date(departure).toISOString(),
      load_weight_lb: Number(load),
      interval_miles: interval,
    })
  }

  return (
    <form className="trip-form" onSubmit={submit}>
      <label>
        Origin
        <input value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="City or address" required />
      </label>
      <label>
        Destination
        <input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="City or address" required />
      </label>
      <label>
        <span>
          Departure <small>your time, {timeZoneName()}</small>
        </span>
        <input type="datetime-local" value={departure} onChange={(e) => setDeparture(e.target.value)} required />
      </label>
      <label>
        <span>
          Load weight <small>pounds of cargo</small>
        </span>
        <input type="number" min={0} max={60000} step={1} value={load} onChange={(e) => setLoad(e.target.value)} required />
      </label>
      <fieldset>
        <legend>Check weather every</legend>
        <div className="segmented">
          {INTERVALS.map((miles) => (
            <label key={miles}>
              <input type="radio" name="interval" checked={interval === miles} onChange={() => setInterval(miles)} />
              <span>{miles} mi</span>
            </label>
          ))}
        </div>
      </fieldset>
      <button type="submit" disabled={busy}>
        {busy ? 'Finding routes…' : 'Find routes'}
      </button>
    </form>
  )
}
