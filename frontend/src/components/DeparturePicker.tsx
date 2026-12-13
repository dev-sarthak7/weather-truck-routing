import { CalendarClock, ChevronDown, Minus, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { timeZoneName, toLocalInput } from '../format'

interface Props {
  value: string // 'YYYY-MM-DDTHH:mm' in local time
  onChange: (next: string) => void
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

const dayFormatter = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
})

const monthYearFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
})

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

function roundToFiveMinutes(date: Date): Date {
  const ms = 5 * 60_000
  return new Date(Math.ceil(date.getTime() / ms) * ms)
}

export default function DeparturePicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number; width?: number } | null>(null)

  const selected = useMemo(() => {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? new Date(Date.now() + 3_600_000) : parsed
  }, [value])

  const today = startOfDay(new Date())
  const maxDay = addDays(today, 10)

  const calendarDays = useMemo(() => {
    const first = addDays(today, -today.getDay())
    const lastOffset = 6 - maxDay.getDay()
    const last = addDays(maxDay, lastOffset)
    const days: Date[] = []
    for (let d = new Date(first); d <= last; d = addDays(d, 1)) {
      days.push(new Date(d))
    }
    return days
  }, [today.getTime(), maxDay.getTime()])

  const monthHeading = useMemo(() => {
    const firstLabel = monthYearFormatter.format(today)
    const endLabel = monthYearFormatter.format(maxDay)
    return firstLabel === endLabel ? firstLabel : `${firstLabel.split(' ')[0]} – ${endLabel}`
  }, [today.getTime(), maxDay.getTime()])

  useEffect(() => {
    if (!open) return

    function syncPosition() {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      const desktop = window.innerWidth > 768
      if (desktop) {
        const popHeight = 392
        const top = Math.min(Math.max(16, rect.top - 96), window.innerHeight - popHeight - 16)
        const left = Math.min(rect.right + 28, window.innerWidth - 344)
        setPos({ top, left })
      } else {
        const width = Math.min(340, window.innerWidth - 24)
        const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))
        const top = Math.min(rect.bottom + 8, window.innerHeight - 400)
        setPos({ top: Math.max(12, top), left, width })
      }
    }

    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return
      setOpen(false)
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }

    syncPosition()
    window.addEventListener('resize', syncPosition)
    window.addEventListener('scroll', syncPosition, true)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('resize', syncPosition)
      window.removeEventListener('scroll', syncPosition, true)
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const hours24 = selected.getHours()
  const isPm = hours24 >= 12
  const hour12 = hours24 % 12 === 0 ? 12 : hours24 % 12
  const minutes = selected.getMinutes()

  function updateDate(next: Date) {
    const minValid = new Date(Date.now() + 60_000)
    const maxValid = new Date(Date.now() + 10 * 86_400_000 - 60_000)
    const clamped = next < minValid ? roundToFiveMinutes(new Date(Date.now() + 10 * 60_000)) : next > maxValid ? maxValid : next
    onChange(toLocalInput(clamped))
  }

  function pickDay(day: Date) {
    const next = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours24, minutes)
    updateDate(next)
  }

  function stepHour(delta: number) {
    const nextHour24 = (hours24 + delta + 24) % 24
    const next = new Date(selected)
    next.setHours(nextHour24)
    updateDate(next)
  }

  function stepMinute(delta: number) {
    const nextMin = (Math.floor(minutes / 5) * 5 + delta + 60) % 60
    const next = new Date(selected)
    next.setMinutes(nextMin)
    updateDate(next)
  }

  function setPeriod(pm: boolean) {
    if (pm === isPm) return
    const next = new Date(selected)
    next.setHours(pm ? (hours24 % 12) + 12 : hours24 % 12)
    updateDate(next)
  }

  function applyPreset(kind: 'soon' | 'plus1h' | 'tonight' | 'tomorrow6') {
    const now = new Date()
    if (kind === 'soon') {
      updateDate(roundToFiveMinutes(new Date(now.getTime() + 15 * 60_000)))
    } else if (kind === 'plus1h') {
      updateDate(roundToFiveMinutes(new Date(now.getTime() + 60 * 60_000)))
    } else if (kind === 'tonight') {
      const tonight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 20, 0)
      if (tonight <= now) tonight.setDate(tonight.getDate() + 1)
      updateDate(tonight)
    } else {
      const tom = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 6, 0)
      updateDate(tom)
    }
  }

  const formattedTime = selected.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const displayLabel = `${dayFormatter.format(selected)} · ${formattedTime}`

  return (
    <div className="field">
      <span className="field-label">
        <span>Departure</span>
        <small>{timeZoneName()}</small>
      </span>
      <button
        ref={triggerRef}
        type="button"
        className={`dt-trigger${open ? ' is-open' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="dt-trigger-left">
          <CalendarClock size={16} className="dt-icon" aria-hidden="true" />
          <span>{displayLabel}</span>
        </span>
        <ChevronDown size={15} className={`chevron${open ? ' is-open' : ''}`} aria-hidden="true" />
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Choose departure date and time"
            className="glass-popover dt-popover"
            style={{ top: pos.top, left: pos.left, width: pos.width ?? 324 }}
          >
            <div className="dt-head">
              <div>
                <strong>{dayFormatter.format(selected)}</strong>
                <span>
                  {formattedTime} {timeZoneName()}
                </span>
              </div>
              <button type="button" className="dt-done" onClick={() => setOpen(false)}>
                Done
              </button>
            </div>

            <div className="dt-presets" role="group" aria-label="Quick departure times">
              <button type="button" onClick={() => applyPreset('soon')}>
                In 15m
              </button>
              <button type="button" onClick={() => applyPreset('plus1h')}>
                +1 hr
              </button>
              <button type="button" onClick={() => applyPreset('tonight')}>
                8:00 PM
              </button>
              <button type="button" onClick={() => applyPreset('tomorrow6')}>
                Tom 6 AM
              </button>
            </div>

            <div className="dt-cal">
              <div className="dt-cal-title">{monthHeading}</div>
              <div className="dt-weekdays" aria-hidden="true">
                {WEEKDAYS.map((day) => (
                  <span key={day}>{day}</span>
                ))}
              </div>
              <div className="dt-days">
                {calendarDays.map((day) => {
                  const disabled = day < today || day > maxDay
                  const active = sameDay(day, selected)
                  const isToday = sameDay(day, today)
                  return (
                    <button
                      type="button"
                      key={day.toISOString()}
                      disabled={disabled}
                      aria-pressed={active}
                      className={`dt-day${active ? ' is-selected' : ''}${isToday ? ' is-today' : ''}`}
                      onClick={() => pickDay(day)}
                    >
                      {day.getDate()}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="dt-time">
              <div className="dt-stepper" aria-label="Hour">
                <button type="button" onClick={() => stepHour(-1)} aria-label="Previous hour">
                  <Minus size={13} />
                </button>
                <span>{String(hour12).padStart(2, '0')}</span>
                <button type="button" onClick={() => stepHour(1)} aria-label="Next hour">
                  <Plus size={13} />
                </button>
              </div>
              <span className="dt-colon" aria-hidden="true">
                :
              </span>
              <div className="dt-stepper" aria-label="Minutes">
                <button type="button" onClick={() => stepMinute(-5)} aria-label="Minus 5 minutes">
                  <Minus size={13} />
                </button>
                <span>{String(minutes).padStart(2, '0')}</span>
                <button type="button" onClick={() => stepMinute(5)} aria-label="Plus 5 minutes">
                  <Plus size={13} />
                </button>
              </div>
              <div className="dt-ampm" role="group" aria-label="AM or PM">
                <button type="button" aria-pressed={!isPm} onClick={() => setPeriod(false)}>
                  AM
                </button>
                <button type="button" aria-pressed={isPm} onClick={() => setPeriod(true)}>
                  PM
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
