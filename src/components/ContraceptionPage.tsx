import { useEffect, useMemo, useRef, useState } from 'react'
import type { TouchEvent } from 'react'
import {
  addDays, differenceInCalendarDays, format, parseISO,
} from 'date-fns'
import { de } from 'date-fns/locale'
import {
  Check, ChevronLeft, Plus, Shield, Trash2,
} from 'lucide-react'
import {
  contraceptionTemplates, getActionButtonLabel, getActionPrompt, getDayInfo, getEventTypeForAction,
} from '../lib/contraceptionSchedule'
import { localDateString, todayLocal } from '../lib/cycleEngine'
import type {
  ContraceptionEvent, ContraceptionEventType, ContraceptionMethod,
} from '../lib/types'
import type { ContraceptionAction, ContraceptionTemplate } from '../lib/contraceptionSchedule'
import BottomSheet from './BottomSheet'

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
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<ContraceptionEvent | null>(null)
  const [swipedEvent, setSwipedEvent] = useState<string | null>(null)
  const [settingsStartDate, setSettingsStartDate] = useState(method?.start_date ?? todayLocal())
  const [settingsReminder, setSettingsReminder] = useState(method?.reminder_time?.slice(0, 5) || '20:00')
  const historyTouch = useRef<{ id: string; x: number } | null>(null)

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
  const scheduleLength = method?.unit_days && method.units_per_cycle
    ? method.unit_days * method.units_per_cycle + (method.break_days ?? 0)
    : 28
  const elapsedDays = method ? Math.max(0, differenceInCalendarDays(parseISO(today), parseISO(method.start_date))) : 0
  const currentCycleStart = method
    ? addDays(parseISO(method.start_date), Math.floor(elapsedDays / Math.max(1, scheduleLength)) * Math.max(1, scheduleLength))
    : parseISO(today)
  const cycleDays = useMemo(() => Array.from({ length: 28 }, (_, index) => addDays(currentCycleStart, index)), [currentCycleStart])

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
  }

  function onHistoryTouchStart(event: TouchEvent<HTMLDivElement>, id: string) {
    historyTouch.current = { id, x: event.touches[0].clientX }
  }

  function onHistoryTouchEnd(event: TouchEvent<HTMLDivElement>) {
    if (!historyTouch.current) return
    if (historyTouch.current.x - event.changedTouches[0].clientX > 45) setSwipedEvent(historyTouch.current.id)
    historyTouch.current = null
  }

  if (wizardOpen && !method) {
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
                  onClick={() => setWizardTemplate(template)}
                >
                  <span className="method-choice-icon"><Shield size={21} /></span>
                  <strong>{template.name}</strong>
                  {template.method_type === 'patch' || template.method_type === 'ring'
                    ? <small>3 Wochen + 1 Woche Pause</small>
                    : null}
                </button>
              ))}
            </div>
            <div className="wizard-footer"><button type="button" className="button button-primary full-width wizard-submit" disabled={!wizardTemplate} onClick={() => setWizardStep('details')}>Weiter</button></div>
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
            <div className="wizard-footer"><button type="button" className="button button-primary full-width wizard-submit" disabled={busy || !startDateDraft} onClick={submitMethod}>
              {busy ? 'Speichert …' : 'Speichern'}
            </button></div>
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
  const countdownDays = activeInfo.nextActionDate
    ? differenceInCalendarDays(parseISO(activeInfo.nextActionDate), parseISO(today))
    : null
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
            {!todayHasTask && countdownDays !== null && countdownDays > 0 && <p className="today-next-action">Nächste Aktion in {countdownDays} {countdownDays === 1 ? 'Tag' : 'Tagen'}</p>}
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

      <section className="native-card schedule-calendar">
        <div className="schedule-heading"><div><h2>Aktueller Zyklus</h2><p>Tippe auf einen Tag für Details.</p></div></div>
        <div className="calendar-grid weekdays">{['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((day) => <span key={day}>{day}</span>)}</div>
        <div className="contraception-cycle-grid">
          {cycleDays.map((day) => {
            const date = localDateString(day)
            const info = getDayInfo(activeMethod, date)
            const event = eventByDate.get(date)
            const classes = ['cycle-calendar-day']
            if (info.phase === 'break') classes.push('break-day')
            if (date === today) classes.push('today-outline')
            if (event?.event_type === 'missed') classes.push('event-missed')
            else if (event) classes.push('event-done')
            const unitLabel = info.phase === 'break' ? 'Pause' : info.unitNumber
              ? activeMethod.method_type === 'patch' ? `P${info.unitNumber}` : `${info.unitNumber}`
              : '·'
            return (
              <button type="button" className={classes.join(' ')} key={date} onClick={() => setSelectedDate(date)} aria-label={`${format(day, 'EEEE, d. MMMM', { locale: de })}${info.action ? `, ${getActionPrompt(activeMethod, info)}` : ''}`}>
                <span>{format(day, 'd')}</span><small>{unitLabel}</small>
                {event?.event_type === 'missed' ? <i className="cycle-calendar-dot missed" /> : event ? <Check className="calendar-check" size={12} /> : info.action ? <i className="cycle-calendar-dot action" /> : null}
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
              <div
                key={event.id}
                className={`event-swipe${swipedEvent === event.id ? ' revealed' : ''}`}
                onTouchStart={(touchEvent) => onHistoryTouchStart(touchEvent, event.id)}
                onTouchEnd={onHistoryTouchEnd}
              >
                <HistoryRow event={event} />
                <button type="button" className="swipe-delete-button" onClick={() => setPendingDelete(event)} aria-label="Eintrag löschen"><Trash2 size={18} /></button>
              </div>
            ))}
          </div>
        ) : <p className="history-empty">Noch keine Einträge.</p>}
      </section>

      <section className="panel method-settings">
        <button type="button" className="method-change-button" onClick={beginMethodChange}><Plus size={19} /> Methode ändern</button>
        <details>
          <summary>Startdatum & Erinnerung</summary>
          <form onSubmit={(event) => { event.preventDefault(); onUpdateMethod({ start_date: settingsStartDate, reminder_time: settingsReminder || null }) }}>
            <label className="wizard-field">Startdatum<input type="date" value={settingsStartDate} onChange={(event) => setSettingsStartDate(event.target.value)} required /></label>
            <label className="wizard-field">Erinnerungszeit<input type="time" value={settingsReminder} onChange={(event) => setSettingsReminder(event.target.value)} /></label>
            <button className="button button-secondary full-width" disabled={busy}>Änderungen speichern</button>
          </form>
        </details>
      </section>

      <BottomSheet title={wizardStep === 'choose' ? 'Methode ändern' : 'Wann hast du begonnen?'} eyebrow="VERHÜTUNG" open={wizardOpen && Boolean(method)} onClose={() => setWizardOpen(false)} className="method-change-sheet">
        {wizardStep === 'choose' ? (
          <>
            <div className="method-change-options">{contraceptionTemplates.map((template) => (
              <button type="button" key={template.method_type} className={wizardTemplate?.method_type === template.method_type ? 'method-choice selected' : 'method-choice'} onClick={() => setWizardTemplate(template)}>
                <strong>{template.name}</strong>
              </button>
            ))}</div>
            <button type="button" className="button button-primary full-width sheet-action" disabled={!wizardTemplate} onClick={() => setWizardStep('details')}>Weiter</button>
          </>
        ) : (
          <>
            <button type="button" className="wizard-back" onClick={() => setWizardStep('choose')}><ChevronLeft size={17} /> Zur Auswahl</button>
            <p className="wizard-selected-method">{wizardTemplate?.name}</p>
            <label className="wizard-field">Startdatum<input type="date" value={startDateDraft} onChange={(event) => setStartDateDraft(event.target.value)} required /></label>
            <label className="wizard-field">Erinnerung (optional)<input type="time" value={reminderDraft} onChange={(event) => setReminderDraft(event.target.value)} /></label>
            <button type="button" className="button button-primary full-width sheet-action" disabled={busy || !wizardTemplate} onClick={submitMethod}>{busy ? 'Speichert …' : 'Methode speichern'}</button>
          </>
        )}
      </BottomSheet>

      {selectedDate && (
        <BottomSheet title={format(parseISO(selectedDate), 'EEEE, d. MMMM', { locale: de })} eyebrow="VERHÜTUNG" open onClose={() => setSelectedDate(null)} className="day-edit-sheet">
          <p className="sheet-plan">{getDayHeading(selectedDate)}</p>
          {eventByDate.has(selectedDate) ? (
            <>
              <div className={`sheet-event${eventByDate.get(selectedDate)?.event_type === 'missed' ? ' missed' : ''}`}>
                {eventByDate.get(selectedDate)?.event_type === 'missed' ? 'Als vergessen eingetragen' : `Erledigt${formatTime(eventByDate.get(selectedDate)?.occurred_at) ? ` um ${formatTime(eventByDate.get(selectedDate)?.occurred_at)}` : ''}`}
              </div>
              {(eventByDate.get(selectedDate)?.event_type === 'missed' || selectedDate < today) && <p className="neutral-guidance">{guidance}</p>}
              <button type="button" className="button button-danger full-width sheet-action" onClick={() => setPendingDelete(eventByDate.get(selectedDate) ?? null)} disabled={busy}><Trash2 size={17} /> Eintrag löschen</button>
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
        </BottomSheet>
      )}
      <BottomSheet title="Eintrag löschen?" open={Boolean(pendingDelete)} onClose={() => setPendingDelete(null)} className="confirm-sheet">
        <p>Der Verhütungseintrag vom {pendingDelete ? format(parseISO(pendingDelete.event_date), 'd. MMMM', { locale: de }) : ''} wird entfernt.</p>
        <div className="sheet-actions">
          <button type="button" className="button button-danger full-width sheet-action" disabled={busy || !pendingDelete} onClick={() => {
            if (pendingDelete) onDeleteEvent(pendingDelete)
            setPendingDelete(null)
            setSelectedDate(null)
          }}>Eintrag löschen</button>
          <button type="button" className="button button-secondary full-width sheet-action" onClick={() => setPendingDelete(null)}>Abbrechen</button>
        </div>
      </BottomSheet>
    </>
  )
}

function HistoryRow({ event }: { event: ContraceptionEvent }) {
  const missed = event.event_type === 'missed'
  const label = event.notes || (event.event_type === 'taken' ? 'Pille genommen'
    : event.event_type === 'changed' ? 'Gewechselt'
      : missed ? 'Vergessen' : 'Eintrag')

  return (
    <div className="schedule-event-row">
      <span className={missed ? 'schedule-event-icon missed' : 'schedule-event-icon'}>{missed ? '!' : <Check size={17} />}</span>
      <div className="schedule-event-copy"><strong>{label}</strong><small>{format(parseISO(event.event_date), 'EEE, d. MMM', { locale: de })}{formatTime(event.occurred_at) ? ` · ${formatTime(event.occurred_at)}` : ''}</small></div>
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
