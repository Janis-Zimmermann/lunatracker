import { useEffect, useMemo, useState } from 'react'
import {
  addDays, eachDayOfInterval, endOfMonth, format, getDay, isSameMonth,
  parseISO, startOfMonth,
} from 'date-fns'
import { de } from 'date-fns/locale'
import {
  CalendarDays, Check, ChevronLeft, ChevronRight, Plus, Shield, Trash2, X,
} from 'lucide-react'
import {
  contraceptionTemplates, getActionButtonLabel, getActionPrompt, getDayInfo, getEventTypeForAction,
} from '../lib/contraceptionSchedule'
import { localDateString, todayLocal } from '../lib/cycleEngine'
import type {
  ContraceptionEvent, ContraceptionEventType, ContraceptionMethod,
} from '../lib/types'
import type { ContraceptionAction, ContraceptionTemplate } from '../lib/contraceptionSchedule'

type Props = {
  method: ContraceptionMethod | null
  events: ContraceptionEvent[]
  busy: boolean
  onSaveMethod: (template: ContraceptionTemplate, startDate: string, reminderTime: string) => Promise<boolean>
  onSaveEvent: (date: string, eventType: ContraceptionEventType) => void
  onDeleteEvent: (event: ContraceptionEvent) => void
  onUpdateMethod: (updates: Pick<ContraceptionMethod, 'start_date' | 'reminder_time'>) => void
}

type WizardStep = 'choose' | 'details'

const guidance = 'Packungsbeilage beachten oder Ärztin/Apotheke fragen.'

export default function ContraceptionPage({ method, events, busy, onSaveMethod, onSaveEvent, onDeleteEvent, onUpdateMethod }: Props) {
  const [wizardOpen, setWizardOpen] = useState(!method)
  const [wizardStep, setWizardStep] = useState<WizardStep>('choose')
  const [wizardTemplate, setWizardTemplate] = useState<ContraceptionTemplate | null>(null)
  const [startDateDraft, setStartDateDraft] = useState(todayLocal())
  const [reminderDraft, setReminderDraft] = useState('20:00')
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsStartDate, setSettingsStartDate] = useState(method?.start_date ?? todayLocal())
  const [settingsReminder, setSettingsReminder] = useState(method?.reminder_time?.slice(0, 5) || '20:00')

  useEffect(() => {
    if (!method) return
    setSettingsStartDate(method.start_date)
    setSettingsReminder(method.reminder_time?.slice(0, 5) || '20:00')
  }, [method?.id, method?.start_date, method?.reminder_time])

  const today = todayLocal()
  const relevantEvents = useMemo(
    () => method
      ? events.filter((event) => event.method_id === method.id)
        .sort((a, b) => b.event_date.localeCompare(a.event_date) || (b.occurred_at ?? '').localeCompare(a.occurred_at ?? ''))
      : [],
    [events, method],
  )
  const eventByDate = useMemo(() => new Map([...relevantEvents].reverse().map((event) => [event.event_date, event])), [relevantEvents])
  const todayInfo = method ? getDayInfo(method, today) : null
  const todayEvent = eventByDate.get(today) ?? null
  const days = useMemo(() => {
    const first = startOfMonth(month)
    const last = endOfMonth(month)
    const offset = (getDay(first) + 6) % 7
    const start = addDays(first, -offset)
    const trailing = (7 - ((offset + last.getDate()) % 7)) % 7
    return eachDayOfInterval({ start, end: addDays(last, trailing) })
  }, [month])

  function beginMethodChange() {
    setWizardTemplate(null)
    setWizardStep('choose')
    setStartDateDraft(today)
    setReminderDraft(method?.reminder_time?.slice(0, 5) || '20:00')
    setWizardOpen(true)
  }

  async function submitMethod(): Promise<boolean> {
    if (!wizardTemplate) return false
    const saved = await onSaveMethod(wizardTemplate, startDateDraft, reminderDraft)
    if (saved) setWizardOpen(false)
    return saved
  }

  function recordSelectedDay(action: ContraceptionAction | 'missed') {
    if (!method || !selectedDate) return
    const eventType = action === 'missed' ? 'missed' : getEventTypeForAction(action)
    onSaveEvent(selectedDate, eventType)
    setSelectedDate(null)
  }

  function confirmDelete(event: ContraceptionEvent) {
    if (!window.confirm('Diesen Eintrag löschen?')) return
    onDeleteEvent(event)
    setSelectedDate(null)
  }

  if (wizardOpen) {
    return (
      <section className="contraception-wizard">
        <div className="wizard-brand"><div className="brand-mark"><Shield size={22} /></div><strong>Verhütung</strong></div>
        {wizardStep === 'choose' ? (
          <>
            <div className="eyebrow">SCHRITT 1 VON 2</div>
            <h1>Welche Methode nutzt du?</h1>
            <div className="method-choice-grid">
              {contraceptionTemplates.map((template) => (
                <button
                  type="button"
                  key={template.method_type}
                  className={wizardTemplate?.method_type === template.method_type ? 'method-choice selected' : 'method-choice'}
                  onClick={() => { setWizardTemplate(template); setWizardStep('details') }}
                >
                  <span className="method-choice-icon"><Shield size={21} /></span>
                  <strong>{template.name}</strong>
                  {template.method_type === 'patch' || template.method_type === 'ring'
                    ? <small>3 Wochen + 1 Woche Pause</small>
                    : null}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="wizard-details">
            <button type="button" className="wizard-back" onClick={() => setWizardStep('choose')}><ChevronLeft size={17} /> Zur Auswahl</button>
            <div className="eyebrow">SCHRITT 2 VON 2</div>
            <h1>Wann hast du begonnen?</h1>
            <p className="wizard-selected-method">{wizardTemplate?.name}</p>
            <label className="wizard-field">Startdatum
              <input type="date" value={startDateDraft} onChange={(event) => setStartDateDraft(event.target.value)} required />
            </label>
            <label className="wizard-field">Erinnerung (optional)
              <input type="time" value={reminderDraft} onChange={(event) => setReminderDraft(event.target.value)} />
            </label>
            <button type="button" className="button button-primary full-width wizard-submit" disabled={busy || !startDateDraft} onClick={submitMethod}>
              {busy ? 'Speichert …' : 'Speichern'}
            </button>
          </div>
        )}
      </section>
    )
  }

  if (!method || !todayInfo) return null

  const activeMethod = method
  const activeInfo = todayInfo
  const todayActionText = getActionPrompt(activeMethod, activeInfo)
  const todayButtonText = activeInfo.action ? getActionButtonLabel(activeMethod, activeInfo) : ''
  const isPill = activeMethod.method_type === 'pill_21_7' || activeMethod.method_type === 'pill_continuous'
  const todayUnitText = activeInfo.unitNumber && activeInfo.unitsTotal
    ? `${isPill ? 'Pille' : activeMethod.name} ${activeInfo.unitNumber} von ${activeInfo.unitsTotal}`
    : ''

  function getDayHeading(date: string): string {
    const info = getDayInfo(activeMethod, date)
    if (info.action) return getActionPrompt(activeMethod, info)
    if (info.phase === 'break') {
      const next = info.nextActionDate ? format(parseISO(info.nextActionDate), 'EEE d.MM.', { locale: de }) : ''
      return `Pausenwoche Tag ${info.breakDay} von ${activeMethod.break_days} – heute nichts zu tun${next ? `. Nächstes ${nextMethodLabel(activeMethod)} am ${capitalize(next)}` : ''}`
    }
    if (info.phase === 'active' && activeMethod.method_type === 'patch' && info.unitNumber && info.unitsTotal) {
      const next = info.nextActionDate ? format(parseISO(info.nextActionDate), 'EEE d.MM.', { locale: de }) : ''
      return `Pflaster ${info.unitNumber} von ${info.unitsTotal} trägst du${next ? ` – nächster Wechsel ${capitalize(next)}` : ''}`
    }
    if (info.phase === 'active' && activeMethod.method_type === 'ring') {
      return info.nextActionDate
        ? `Ring drin – Entfernen am ${capitalize(format(parseISO(info.nextActionDate), 'EEE d.MM.', { locale: de }))}`
        : 'Ring eingesetzt'
    }
    if (info.phase === 'active' && isPill) return info.unitNumber && info.unitsTotal
      ? `Pille ${info.unitNumber} von ${info.unitsTotal}`
      : 'Pille nehmen'
    return date < activeMethod.start_date ? `Beginn am ${activeMethod.start_date}` : 'Nichts zu tun'
  }

  const todayIsBreak = activeInfo.phase === 'break'
  const todayHasTask = activeInfo.action !== null
  const history = relevantEvents.slice(0, 14)

  return (
    <>
      <section className={`today-status-card${todayEvent?.event_type !== 'missed' && todayEvent ? ' done' : ''}${todayIsBreak ? ' pause' : ''}`}>
        <div className="today-status-heading"><span className="eyebrow">HEUTE</span><span className="today-date">{format(parseISO(today), 'EEEE, d. MMMM', { locale: de })}</span></div>
        {todayEvent ? (
          <>
            <div className="today-result">
              <span className={todayEvent.event_type === 'missed' ? 'result-icon missed' : 'result-icon'}>{todayEvent.event_type === 'missed' ? '!' : <Check size={24} />}</span>
              <div><h1>{todayEvent.event_type === 'missed' ? 'Als vergessen eingetragen' : `Heute erledigt${formatTime(todayEvent.occurred_at) ? ` um ${formatTime(todayEvent.occurred_at)}` : ''}`}</h1>
                {todayEvent.event_type === 'missed' && <p>{guidance}</p>}</div>
            </div>
            <button type="button" className="undo-link" onClick={() => onDeleteEvent(todayEvent)} disabled={busy}>Rückgängig</button>
          </>
        ) : (
          <>
            <h1>{todayActionText || statusForNoAction(activeMethod, activeInfo, today)}</h1>
            {todayUnitText && todayHasTask && <p className="today-unit">{todayUnitText}</p>}
            {!todayHasTask && activeInfo.phase === 'break' && activeInfo.nextActionDate && (
              <p className="today-next-action">Nächstes {nextMethodLabel(activeMethod)} am {capitalize(format(parseISO(activeInfo.nextActionDate), 'EEE d.MM.', { locale: de }))}</p>
            )}
            {todayHasTask && (
              <div className="today-actions">
                <button type="button" className="button today-main-button" onClick={() => activeInfo.action && onSaveEvent(today, getEventTypeForAction(activeInfo.action))} disabled={busy}>
                  <Check size={21} />{todayButtonText}
                </button>
                <button type="button" className="button today-missed-button" onClick={() => onSaveEvent(today, 'missed')} disabled={busy}>Vergessen</button>
              </div>
            )}
          </>
        )}
      </section>

      <section className="panel schedule-calendar">
        <div className="schedule-heading">
          <div><h2>Kalender</h2><p>Tippe auf einen Tag für Details.</p></div>
          <div className="month-controls">
            <button type="button" className="icon-button" onClick={() => setMonth(addDays(month, -1))} aria-label="Vorheriger Monat"><ChevronLeft size={20} /></button>
            <strong>{format(month, 'MMMM yyyy', { locale: de })}</strong>
            <button type="button" className="icon-button" onClick={() => setMonth(addDays(month, 32))} aria-label="Nächster Monat"><ChevronRight size={20} /></button>
          </div>
        </div>
        <div className="calendar-grid weekdays">{['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((day) => <span key={day}>{day}</span>)}</div>
        <div className="calendar-grid schedule-days">
          {days.map((day) => {
            const date = localDateString(day)
            const info = getDayInfo(activeMethod, date)
            const event = eventByDate.get(date)
            const classes = ['calendar-day', 'schedule-day']
            if (!isSameMonth(day, month)) classes.push('outside')
            if (info.phase === 'break') classes.push('break-day')
            if (date === today) classes.push('today-outline')
            if (event?.event_type === 'missed') classes.push('event-missed')
            if (event && event.event_type !== 'missed') classes.push('event-done')
            return (
              <button type="button" className={classes.join(' ')} key={date} onClick={() => setSelectedDate(date)} aria-label={`${format(day, 'd. MMMM yyyy', { locale: de })}${info.action ? `, ${getActionPrompt(activeMethod, info)}` : ''}`}>
                <span>{format(day, 'd')}</span>
                {event?.event_type === 'missed' && <i className="schedule-dot missed-dot" />}
                {event && event.event_type !== 'missed' && <Check className="calendar-check" size={13} />}
                {!event && info.action && <i className="schedule-dot action-dot" />}
              </button>
            )
          })}
        </div>
        <div className="schedule-legend">
          <span><i className="schedule-dot action-dot" />Aktion</span>
          <span><i className="legend-swatch pause-swatch" />Pause</span>
          <span><Check size={13} className="legend-check" />Erledigt</span>
          <span><i className="schedule-dot missed-dot" />Vergessen</span>
        </div>
      </section>

      <section className="panel schedule-history">
        <div className="schedule-heading"><div><h2>Verlauf</h2><p>Letzte 14 Einträge</p></div></div>
        {history.length ? (
          <div className="schedule-history-list">
            {history.map((event) => (
              <HistoryRow key={event.id} event={event} onDelete={() => {
                if (window.confirm('Diesen Eintrag löschen?')) onDeleteEvent(event)
              }} busy={busy} />
            ))}
          </div>
        ) : <p className="history-empty">Noch keine Einträge.</p>}
      </section>

      <section className="panel method-settings">
        <button type="button" className="method-change-button" onClick={beginMethodChange}><Plus size={19} /> Methode ändern</button>
        <details open={settingsOpen} onToggle={(event) => setSettingsOpen(event.currentTarget.open)}>
          <summary><CalendarDays size={18} /> Startdatum & Erinnerung</summary>
          <form onSubmit={(event) => { event.preventDefault(); onUpdateMethod({ start_date: settingsStartDate, reminder_time: settingsReminder || null }) }}>
            <label className="wizard-field">Startdatum<input type="date" value={settingsStartDate} onChange={(event) => setSettingsStartDate(event.target.value)} required /></label>
            <label className="wizard-field">Erinnerungszeit<input type="time" value={settingsReminder} onChange={(event) => setSettingsReminder(event.target.value)} /></label>
            <button className="button button-secondary full-width" disabled={busy}>Änderungen speichern</button>
          </form>
        </details>
      </section>

      <p className="app-disclaimer">Keine Verhütungsmethode und kein medizinisches Produkt.</p>

      {wizardOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setWizardOpen(false) }}>
          <section className="method-change-modal">
            <div className="modal-heading"><div><span className="eyebrow">METHODE ÄNDERN</span><h2>{wizardStep === 'choose' ? 'Welche Methode nutzt du?' : 'Wann hast du begonnen?'}</h2></div><button type="button" className="icon-button" onClick={() => setWizardOpen(false)} aria-label="Schliessen"><X size={20} /></button></div>
            {wizardStep === 'choose' ? (
              <div className="method-change-options">{contraceptionTemplates.map((template) => <button key={template.method_type} className={wizardTemplate?.method_type === template.method_type ? 'method-choice selected' : 'method-choice'} onClick={() => { setWizardTemplate(template); setWizardStep('details') }}><strong>{template.name}</strong></button>)}</div>
            ) : (
              <>
                <button type="button" className="wizard-back" onClick={() => setWizardStep('choose')}><ChevronLeft size={17} /> Zur Auswahl</button>
                <p className="wizard-selected-method">{wizardTemplate?.name}</p>
                <label className="wizard-field">Startdatum<input type="date" value={startDateDraft} onChange={(event) => setStartDateDraft(event.target.value)} required /></label>
                <label className="wizard-field">Erinnerung (optional)<input type="time" value={reminderDraft} onChange={(event) => setReminderDraft(event.target.value)} /></label>
                <button type="button" className="button button-primary full-width wizard-submit" disabled={busy || !wizardTemplate} onClick={submitMethod}>{busy ? 'Speichert …' : 'Methode speichern'}</button>
              </>
            )}
          </section>
        </div>
      )}

      {selectedDate && (
        <div className="sheet-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedDate(null) }}>
          <section className="day-sheet" role="dialog" aria-modal="true" aria-labelledby="day-sheet-title">
            <div className="sheet-handle" />
            <div className="sheet-heading"><div><span className="eyebrow">TAGESEINTRAG</span><h2 id="day-sheet-title">{format(parseISO(selectedDate), 'EEEE, d. MMMM', { locale: de })}</h2></div><button type="button" className="icon-button" onClick={() => setSelectedDate(null)} aria-label="Schliessen"><X size={19} /></button></div>
            <p className="sheet-plan">{getDayHeading(selectedDate)}</p>
            {eventByDate.has(selectedDate) ? (
              <>
                <div className={`sheet-event${eventByDate.get(selectedDate)?.event_type === 'missed' ? ' missed' : ''}`}>
                  {eventByDate.get(selectedDate)?.event_type === 'missed' ? 'Als vergessen eingetragen' : `Erledigt${formatTime(eventByDate.get(selectedDate)?.occurred_at) ? ` um ${formatTime(eventByDate.get(selectedDate)?.occurred_at)}` : ''}`}
                </div>
                {(eventByDate.get(selectedDate)?.event_type === 'missed' || selectedDate < today) && <p className="neutral-guidance">{guidance}</p>}
                <button type="button" className="button button-danger full-width sheet-action" onClick={() => {
                  const event = eventByDate.get(selectedDate)
                  if (event) confirmDelete(event)
                }} disabled={busy}><Trash2 size={17} /> Eintrag löschen</button>
              </>
            ) : getDayInfo(activeMethod, selectedDate).action ? (
              <div className="sheet-actions">
                <button type="button" className="button button-primary full-width sheet-action" onClick={() => {
                  const action = getDayInfo(activeMethod, selectedDate).action
                  if (action) recordSelectedDay(action)
                }} disabled={busy}><Check size={18} /> Als erledigt eintragen</button>
                <button type="button" className="button button-secondary full-width sheet-action" onClick={() => recordSelectedDay('missed')} disabled={busy}>Als vergessen eintragen</button>
                {selectedDate < today && <p className="neutral-guidance">{guidance}</p>}
              </div>
            ) : <p className="sheet-no-action">An diesem Tag ist keine Aktion geplant.</p>}
          </section>
        </div>
      )}
    </>
  )
}

function HistoryRow({ event, onDelete, busy }: { event: ContraceptionEvent; onDelete: () => void; busy: boolean }) {
  const missed = event.event_type === 'missed'
  const label = event.notes || (event.event_type === 'taken' ? 'Pille genommen'
    : event.event_type === 'changed' ? 'Gewechselt'
      : missed ? 'Vergessen' : 'Eintrag')

  return (
    <div className="schedule-event-row">
      <span className={missed ? 'schedule-event-icon missed' : 'schedule-event-icon'}>{missed ? '!' : <Check size={17} />}</span>
      <div className="schedule-event-copy"><strong>{label}</strong><small>{format(parseISO(event.event_date), 'EEE, d. MMM', { locale: de })}{formatTime(event.occurred_at) ? ` · ${formatTime(event.occurred_at)}` : ''}</small></div>
      <button type="button" className="delete-event-button" onClick={onDelete} disabled={busy} aria-label={`${label} löschen`}><Trash2 size={17} /></button>
    </div>
  )
}

function formatTime(timestamp: string | null | undefined): string {
  if (!timestamp) return ''
  const parsed = parseISO(timestamp)
  return Number.isNaN(parsed.getTime()) ? '' : format(parsed, 'HH:mm')
}

function statusForNoAction(method: ContraceptionMethod, info: ReturnType<typeof getDayInfo>, date: string): string {
  if (date < method.start_date) return `Startet am ${format(parseISO(method.start_date), 'd. MMMM', { locale: de })}`
  if (info.phase === 'none') return 'Nichts zu tun'
  if (info.phase === 'break') return `Pausenwoche Tag ${info.breakDay} von ${method.break_days} – heute nichts zu tun`
  if (method.method_type === 'patch' && info.unitNumber && info.unitsTotal) {
    const next = info.nextActionDate ? capitalize(format(parseISO(info.nextActionDate), 'EEE d.MM.', { locale: de })) : ''
    return `Pflaster ${info.unitNumber} von ${info.unitsTotal} trägst du${next ? ` – nächster Wechsel ${next}` : ''}`
  }
  if (method.method_type === 'ring' && info.nextActionDate) {
    return `Ring drin – Entfernen am ${capitalize(format(parseISO(info.nextActionDate), 'EEE d.MM.', { locale: de }))}`
  }
  return method.name === 'Spritze' || method.name === 'Implantat' || method.name.includes('Spirale')
    ? 'Nichts zu tun'
    : 'Heute nichts zu tun'
}

function nextMethodLabel(method: ContraceptionMethod): string {
  if (method.method_type === 'patch') return 'Pflaster'
  if (method.method_type === 'ring') return 'Ring'
  return 'Pille'
}

function capitalize(value: string): string {
  return value.charAt(0).toLocaleUpperCase('de') + value.slice(1)
}
