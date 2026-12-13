import { ArrowUpDown, Loader2 } from 'lucide-react'
import { useRef, type FormEvent } from 'react'
import type { TripRequest } from '../api'
import DeparturePicker from './DeparturePicker'
import LocationInput from './LocationInput'

const INTERVALS = [10, 25, 50]

export interface TripDraft {
  origin: string
  destination: string
  departure: string
  load: string
  interval: number
}

interface Props {
  draft: TripDraft
  busy: boolean
  canCancel: boolean
  onChange: (next: TripDraft) => void
  onSubmit: (trip: TripRequest) => void
  onCancel: () => void
}

export default function TripForm({ draft, busy, canCancel, onChange, onSubmit, onCancel }: Props) {
  const stopsRef = useRef<HTMLDivElement>(null)

  function submit(event: FormEvent) {
    event.preventDefault()
    onSubmit({
      origin: draft.origin,
      destination: draft.destination,
      departure: new Date(draft.departure).toISOString(),
      load_weight_lb: Number(draft.load),
      interval_miles: draft.interval,
    })
  }

  function swapStops() {
    onChange({
      ...draft,
      origin: draft.destination,
      destination: draft.origin,
    })
  }

  return (
    <form className="trip-form" onSubmit={submit}>
      <div className="stops-group" ref={stopsRef}>
        <div className="stops-rail" aria-hidden="true">
          <span className="stop-dot stop-origin" />
          <span className="stop-line" />
          <span className="stop-dot stop-dest" />
        </div>
        <div className="stops-inputs">
          <LocationInput
            label="Origin"
            placeholder="Origin city or address"
            value={draft.origin}
            anchorRef={stopsRef}
            onChange={(origin) => onChange({ ...draft, origin })}
          />
          <div className="stops-divider" />
          <LocationInput
            label="Destination"
            placeholder="Destination city or address"
            value={draft.destination}
            anchorRef={stopsRef}
            onChange={(destination) => onChange({ ...draft, destination })}
          />
        </div>
        <button
          type="button"
          className="swap-btn"
          onClick={swapStops}
          aria-label="Swap origin and destination"
          title="Swap origin and destination"
        >
          <ArrowUpDown size={14} />
        </button>
      </div>

      <div className="field-group">
        <DeparturePicker
          value={draft.departure}
          onChange={(departure) => onChange({ ...draft, departure })}
        />

        <label className="field">
          <span className="field-label">
            <span>Load weight</span>
            <small>cargo only</small>
          </span>
          <span className="input-suffix">
            <input
              type="number"
              min={0}
              max={60000}
              step={1}
              value={draft.load}
              onChange={(e) => onChange({ ...draft, load: e.target.value })}
              required
            />
            <span aria-hidden="true">lb</span>
          </span>
        </label>
      </div>

      <fieldset className="field">
        <legend className="field-label">Check weather every</legend>
        <div className="segmented">
          {INTERVALS.map((miles) => (
            <label key={miles}>
              <input
                type="radio"
                name="interval"
                checked={draft.interval === miles}
                onChange={() => onChange({ ...draft, interval: miles })}
              />
              <span>{miles} mi</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="form-actions">
        {canCancel && (
          <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        )}
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy && <Loader2 size={16} className="spin" aria-hidden="true" />}
          {busy ? 'Finding routes…' : canCancel ? 'Update routes' : 'Find routes'}
        </button>
      </div>
    </form>
  )
}
