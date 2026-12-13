import { Loader2, MapPin } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { suggestPlaces, type PlaceSuggestion } from '../api'

interface Props {
  value: string
  placeholder: string
  label: string
  anchorRef: RefObject<HTMLDivElement | null>
  onChange: (value: string) => void
}

export default function LocationInput({ value, placeholder, label, anchorRef, onChange }: Props) {
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [items, setItems] = useState<PlaceSuggestion[]>([])
  const [activeIndex, setActiveIndex] = useState(-1)
  const [dirty, setDirty] = useState(false)
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null)

  useEffect(() => {
    if (!dirty) return
    const trimmed = value.trim()
    if (trimmed.length < 2) {
      setItems([])
      setLoading(false)
      return
    }

    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setLoading(true)
      const results = await suggestPlaces(trimmed, controller.signal)
      if (controller.signal.aborted) return
      setItems(results)
      setActiveIndex(results.length > 0 ? 0 : -1)
      setLoading(false)
    }, 220)

    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [value, dirty])

  useEffect(() => {
    if (!open) return
    function syncPosition() {
      const rect = anchorRef.current?.getBoundingClientRect()
      if (!rect) return
      setCoords({
        top: rect.bottom + 8,
        left: rect.left,
        width: rect.width,
      })
    }
    syncPosition()
    window.addEventListener('resize', syncPosition)
    window.addEventListener('scroll', syncPosition, true)
    return () => {
      window.removeEventListener('resize', syncPosition)
      window.removeEventListener('scroll', syncPosition, true)
    }
  }, [open, anchorRef])

  function choose(item: PlaceSuggestion) {
    setDirty(false)
    setOpen(false)
    setItems([])
    setActiveIndex(-1)
    onChange(item.label)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!open || items.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((i) => (i + 1) % items.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((i) => (i <= 0 ? items.length - 1 : i - 1))
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault()
      choose(items[activeIndex])
    } else if (event.key === 'Escape') {
      setOpen(false)
    }
  }

  const showDropdown = open && dirty && value.trim().length >= 2 && coords !== null

  return (
    <label className="stop-field">
      <span className="sr-only">{label}</span>
      <input
        ref={inputRef}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showDropdown}
        aria-controls={showDropdown ? listId : undefined}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        required
        onChange={(e) => {
          setDirty(true)
          setOpen(true)
          onChange(e.target.value)
        }}
        onFocus={() => {
          if (dirty && value.trim().length >= 2) setOpen(true)
        }}
        onBlur={() => {
          setOpen(false)
        }}
        onKeyDown={handleKeyDown}
      />
      {loading && dirty && <Loader2 size={14} className="stop-spinner spin" aria-hidden="true" />}

      {showDropdown &&
        createPortal(
          <div
            id={listId}
            role="listbox"
            aria-label={`${label} suggestions`}
            className="glass-popover suggest-popover"
            style={{ top: coords.top, left: coords.left, width: coords.width }}
          >
            {loading && items.length === 0 ? (
              <div className="suggest-empty">Searching US locations…</div>
            ) : items.length === 0 ? (
              <div className="suggest-empty">No matching US cities or addresses</div>
            ) : (
              <ul className="suggest-list">
                {items.map((item, idx) => (
                  <li key={`${item.label}-${item.lat}-${item.lon}`}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={idx === activeIndex}
                      className={`suggest-item${idx === activeIndex ? ' is-active' : ''}`}
                      onMouseDown={(e) => {
                        e.preventDefault()
                        choose(item)
                      }}
                      onMouseEnter={() => setActiveIndex(idx)}
                    >
                      <span className="suggest-pin" aria-hidden="true">
                        <MapPin size={14} />
                      </span>
                      <span className="suggest-text">
                        <strong>{item.label}</strong>
                        <small>{item.subtitle}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>,
          document.body,
        )}
    </label>
  )
}
