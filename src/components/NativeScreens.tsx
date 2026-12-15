import { useMemo, useRef, useState } from 'react'
import type { Dispatch, FormEvent, ReactNode, SetStateAction, TouchEvent } from 'react'
import {
  Activity, CalendarDays, Check, ChevronLeft, ChevronRight, CircleHelp, Droplets,
  Heart, LogOut, Plus, Shield, Sparkles, Trash2, UserRound,
} from 'lucide-react'
import {
  addDays, differenceInCalendarDays, endOfMonth, format, getDay, isSameMonth,
  parseISO, startOfMonth,
} from 'date-fns'
import { de } from 'date-fns/locale'
import {
  getActionPrompt, getDayInfo, getEventTypeForAction, getNextBreakWindow,
} from '../lib/contraceptionSchedule'
import { getCalendarRange, localDateString } from '../lib/cycleEngine'
import type { CycleStats } from '../lib/cycleEngine'
import type {
  ContraceptionEvent, ContraceptionEventType, ContraceptionMethod, DailyLog, Period,
} from '../lib/types'
import type { LogDraft } from './NativeTypes'
import BottomSheet from './BottomSheet'
import PushReminderSettings from './PushReminderSettings'

type CommonProps = {
  today: string
  periods: Period[]
  stats: CycleStats
  method: ContraceptionMethod | null
  events: ContraceptionEvent[]
  expectedBleed: { start: string; end: string } | null
  fertileWindow: { start: string; end: string } | null
}

type TodayProps = Omit<CommonProps, 'expectedBleed' | 'fertileWindow'> & {
  name: string
  periodNow: Period | null
  todayLog: DailyLog | null
  busy: boolean
  readOnly?: boolean
  partnerName?: string
  shareCycle?: boolean
  shareLogs?: boolean
  shareContraception?: boolean
  onPeriod: () => void
  onOpenDay: (date: string) => void
  onSaveEvent: (date: string, type: ContraceptionEventType) => void
  onDeleteEvent: (event: ContraceptionEvent) => void
  onNavigate: (tab: 'Kalender' | 'Verhütung') => void
}

export function TodayScreen({
  today, periods, stats, method, events, name, periodNow, todayLog,
  busy, readOnly = false, partnerName = '', shareCycle = true, shareLogs = true, shareContraception = true,
  onPeriod, onOpenDay, onSaveEvent, onDeleteEvent, onNavigate,
}: TodayProps) {
  const date = parseISO(today)
  const methodInfo = method ? getDayInfo(method, today) : null
  const event = method ? events.find((item) => item.method_id === method.id && item.event_date === today) ?? null : null
  const cycleLength = Math.max(1, Math.round(stats.averageCycleLength ?? 28))
  const cycleProgress = Math.min(1, Math.max(0, (stats.cycleDay ?? 0) / cycleLength))
  const expectedBreakStart = method?.is_hormonal ? getNextBreakWindow(method, today)?.start ?? null : null
  const nextPeriodDate = expectedBreakStart ?? stats.nextPeriodDate
  const daysUntilNextPeriod = nextPeriodDate ? differenceInCalendarDays(parseISO(nextPeriodDate), date) : null
  const forecastDay = methodInfo?.phase === 'break'
    ? `Pausenwoche Tag ${methodInfo.breakDay}/${method?.break_days ?? 0}`
    : periodNow ? `Periode · Tag ${differenceInCalendarDays(parseISO(today), parseISO(periodNow.start_date)) + 1}`
      : daysUntilNextPeriod === null ? 'Noch keine Prognose'
        : daysUntilNextPeriod <= 0 ? 'Periode erwartet'
          : `Periode in ${daysUntilNextPeriod} Tagen`
  const taskOpen = Boolean(methodInfo?.action && !event)
  const nextDays = Array.from({ length: 7 }, (_, index) => {
    const day = addDays(date, index)
    const dayString = localDateString(day)
    const period = periods.some((item) => dayString >= item.start_date && dayString <= (item.end_date ?? today))
    const predicted = stats.nextPeriodDate && stats.averagePeriodLength
      ? dayString >= stats.nextPeriodDate && dayString <= localDateString(addDays(parseISO(stats.nextPeriodDate), Math.max(1, Math.round(stats.averagePeriodLength)) - 1))
      : false
    const pause = Boolean(method && getDayInfo(method, dayString).phase === 'break')
    const action = Boolean(method && getDayInfo(method, dayString).action)
    return { day, dayString, period, predicted, pause, action }
  })

  return (
    <div className="native-screen today-screen">
      {readOnly && <PartnerViewBadge name={partnerName} />}
      <div className="screen-date">{format(date, 'EEEE, d. MMMM', { locale: de })}</div>
      {shareCycle && <section className="native-card next-period-card">
        <span className="eyebrow">NÄCHSTE PERIODE</span>
        <strong>{methodInfo?.phase === 'break'
          ? `Pausenwoche Tag ${methodInfo.breakDay}/${method?.break_days ?? 0}`
          : periodNow
            ? `Periode Tag ${differenceInCalendarDays(date, parseISO(periodNow.start_date)) + 1}`
            : daysUntilNextPeriod === null ? 'Noch keine Prognose'
              : daysUntilNextPeriod <= 0 ? 'Heute erwartet'
                : `in ${daysUntilNextPeriod} Tagen`}</strong>
        {nextPeriodDate && methodInfo?.phase !== 'break' && !periodNow
          && <small>{format(parseISO(nextPeriodDate), 'EEE d. MMM', { locale: de })}</small>}
      </section>}
      {shareCycle ? <section className="cycle-overview">
        <div className="cycle-greeting">{name ? `Hallo, ${name}` : 'Dein Zyklus heute'}</div>
        <div className={`cycle-ring${methodInfo?.phase === 'break' ? ' ring-break' : ''}`}>
          <svg viewBox="0 0 180 180" aria-hidden="true">
            <circle className="ring-track" cx="90" cy="90" r="77" />
            <circle className="ring-progress" cx="90" cy="90" r="77" style={{ strokeDashoffset: `${484 - cycleProgress * 484}` }} />
            <circle className="ring-today-dot" cx="90" cy="13" r="5" style={{ transform: `rotate(${cycleProgress * 360}deg)`, transformOrigin: '90px 90px' }} />
          </svg>
          <div className="ring-center">
            <strong>{stats.cycleDay ? `Tag ${stats.cycleDay}` : '–'}</strong>
            <span>{forecastDay}</span>
          </div>
        </div>
        <button type="button" className="text-link cycle-detail-link" onClick={() => onNavigate('Kalender')}>
          Ø {stats.averageCycleLength ? `${Math.round(stats.averageCycleLength)} Tage` : '–'} Zyklus <ChevronRight size={14} />
        </button>
      </section> : <NotSharedCard title="Periode & Prognose" />}

      {shareContraception ? <section className={`today-task-card${event && event.event_type !== 'missed' ? ' task-done' : ''}${event?.event_type === 'missed' ? ' task-missed' : ''}`}>
        <div className="task-card-heading">
          <span className="task-card-dot" />
          <span>{taskOpen ? 'Heute zu tun' : 'Nächste Verhütung'}</span>
          {method && !readOnly && <button type="button" className="task-method-link" onClick={() => onNavigate('Verhütung')}>{method.name}</button>}
        </div>
        {event ? (
          <div className="task-result">
            {event.event_type === 'missed' ? <span className="missed-result-mark">!</span> : <Check size={19} />}
            <div>
              <strong>{`${readOnly ? `${partnerName}: ` : ''}${event.event_type === 'missed' ? 'Als vergessen eingetragen' : `Erledigt${formatTime(event.occurred_at) ? ` um ${formatTime(event.occurred_at)}` : ''}`}`}</strong>
              {event.event_type === 'missed' && <small>Packungsbeilage beachten oder Ärztin/Apotheke fragen.</small>}
            </div>
            {!readOnly && <button type="button" className="text-link" onClick={() => onDeleteEvent(event)} disabled={busy}>Rückgängig</button>}
          </div>
        ) : methodInfo?.action && method ? (
          <>
            <strong className="task-title">{readOnly
              ? `${partnerName}: ${getActionPrompt(method, methodInfo)} – noch offen`
              : getActionPrompt(method, methodInfo).replace(/^Heute\s+/, '')}</strong>
            {!readOnly && <div className="task-action-row">
              <button type="button" className="button button-primary task-complete" disabled={busy} onClick={() => onSaveEvent(today, getEventTypeForAction(methodInfo.action!))}>
                <Check size={18} /> Erledigt
              </button>
              <button type="button" className="text-link task-forgot" disabled={busy} onClick={() => onSaveEvent(today, 'missed')}>Vergessen</button>
            </div>}
          </>
        ) : (
          <div className="no-task-copy">
            <strong>{`${readOnly ? `${partnerName}: ` : ''}${methodInfo?.phase === 'break' ? `Pausenwoche · Tag ${methodInfo.breakDay}/${method?.break_days ?? 0}` : method ? 'Heute nichts zu tun' : 'Keine Methode eingetragen'}`}</strong>
            {methodInfo?.nextActionDate && <small>Nächste Aktion am {format(parseISO(methodInfo.nextActionDate), 'd. MMM', { locale: de })}</small>}
          </div>
        )}
      </section> : <NotSharedCard title="Verhütung" />}

      {readOnly && shareLogs && <ReadOnlyLogCard log={todayLog} />}
      {readOnly && !shareLogs && <NotSharedCard title="Stimmung & Symptome" />}
      {!readOnly && <div className="quick-actions">
        <button type="button" className="quick-action" onClick={onPeriod}>
          <span className="quick-action-icon rose"><Droplets size={20} /></span>
          <small>{periodNow ? 'Periode endet' : 'Periode startet'}</small>
        </button>
        <button type="button" className="quick-action" onClick={() => onOpenDay(today)}>
          <span className="quick-action-icon lilac"><Heart size={20} /></span>
          <small>{todayLog ? 'Eintrag ansehen' : "Wie geht's dir?"}</small>
        </button>
        <button type="button" className="quick-action" onClick={() => onNavigate('Kalender')}>
          <span className="quick-action-icon peach"><CalendarDays size={20} /></span>
          <small>Kalender</small>
        </button>
      </div>}

      {shareCycle && !readOnly && <section className="week-preview">
        <div className="week-preview-heading"><strong>Nächste 7 Tage</strong><button type="button" className="text-link" onClick={() => onNavigate('Kalender')}>Kalender <ChevronRight size={14} /></button></div>
        <div className="week-strip">
          {nextDays.map(({ day, dayString, period, predicted, pause, action }, index) => (
            <button type="button" key={dayString} className={`week-day${index === 0 ? ' is-today' : ''}`} onClick={() => onOpenDay(dayString)} aria-label={format(day, 'EEEE, d. MMMM', { locale: de })}>
              <span>{index === 0 ? 'Heute' : format(day, 'EEEEE', { locale: de })}</span>
              <strong>{format(day, 'd')}</strong>
              <i className={period || predicted || pause ? 'week-dot week-dot-rose' : action ? 'week-dot week-dot-action' : 'week-dot'} />
            </button>
          ))}
        </div>
      </section>}
    </div>
  )
}

type CalendarProps = CommonProps & {
  month: Date
  setMonth: (month: Date) => void
  rangeFrom: string
  rangeTo: string
  logs: DailyLog[]
  onSelectDate: (date: string) => void
  readOnly?: boolean
  partnerName?: string
  shareCycle?: boolean
  shareLogs?: boolean
  shareContraception?: boolean
}

export function CalendarScreen({
  today, periods, stats, method, events, expectedBleed, fertileWindow, month, setMonth, rangeFrom, rangeTo, logs, onSelectDate,
  readOnly = false, partnerName = '', shareCycle = true, shareLogs = true, shareContraception = true,
}: CalendarProps) {
  const touchStart = useRef<number | null>(null)
  const calendarDays = useMemo(() => {
    const first = startOfMonth(month)
    const last = endOfMonth(month)
    const offset = (getDay(first) + 6) % 7
    const start = addDays(first, -offset)
    const trailing = (7 - ((offset + last.getDate()) % 7)) % 7
    return getCalendarRange(localDateString(start), localDateString(addDays(last, trailing))).map((date) => parseISO(date))
  }, [month])
  const firstAllowedMonth = startOfMonth(parseISO(rangeFrom))
  const lastAllowedMonth = startOfMonth(parseISO(rangeTo))
  const canPreviousMonth = startOfMonth(month) > firstAllowedMonth
  const canNextMonth = startOfMonth(month) < lastAllowedMonth
  const logDates = new Set((shareLogs ? logs : []).map((log) => log.log_date))
  const eventByDate = new Map((shareContraception ? events : []).map((event) => [event.event_date, event]))
  const periodEstimate = method?.is_hormonal ? expectedBleed?.start ?? null : stats.nextPeriodDate
  const nextEstimate = periodEstimate && stats.averageCycleLength
    ? localDateString(addDays(parseISO(periodEstimate), Math.round(stats.averageCycleLength)))
    : null
  const predictedEnd = shareCycle && !method?.is_hormonal && stats.nextPeriodDate && stats.averagePeriodLength
    ? localDateString(addDays(parseISO(stats.nextPeriodDate), Math.max(1, Math.round(stats.averagePeriodLength)) - 1))
    : stats.nextPeriodDate

  function endSwipe(event: TouchEvent<HTMLElement>) {
    if (touchStart.current === null) return
    const delta = event.changedTouches[0].clientX - touchStart.current
    touchStart.current = null
    if (Math.abs(delta) > 60) {
      const target = startOfMonth(addDays(month, delta > 0 ? -1 : 32))
      if (target >= firstAllowedMonth && target <= lastAllowedMonth) setMonth(target)
    }
  }

  return (
    <div className="native-screen calendar-screen">
      {readOnly && <PartnerViewBadge name={partnerName} />}
      {readOnly && !shareCycle && <NotSharedCard title="Periode & Prognose" />}
      {readOnly && !shareContraception && <NotSharedCard title="Verhütung" />}
      {readOnly && !shareLogs && <NotSharedCard title="Stimmung & Symptome" />}
      {shareCycle && periodEstimate && <p className="calendar-estimate">
        Nächste Periode ca. {format(parseISO(periodEstimate), 'd. MMM', { locale: de })}
        {nextEstimate ? ` · danach ca. ${format(parseISO(nextEstimate), 'd. MMM', { locale: de })}` : ''}
      </p>}
      <div className="calendar-month-row">
        <div><div className="screen-date">Dein Zyklus im Überblick</div><h2>{format(month, 'MMMM yyyy', { locale: de })}</h2></div>
        <div className="month-controls">
          <button type="button" className="icon-button" onClick={() => canPreviousMonth && setMonth(startOfMonth(addDays(month, -1)))} aria-label="Vorheriger Monat" disabled={!canPreviousMonth}><ChevronLeft size={20} /></button>
          <button type="button" className="icon-button" onClick={() => canNextMonth && setMonth(startOfMonth(addDays(month, 32)))} aria-label="Nächster Monat" disabled={!canNextMonth}><ChevronRight size={20} /></button>
        </div>
      </div>
      <section className="native-card calendar-card" onTouchStart={(event) => { touchStart.current = event.touches[0].clientX }} onTouchEnd={endSwipe}>
        <div className="calendar-grid weekdays">{['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((day) => <span key={day}>{day}</span>)}</div>
        <div className="calendar-grid native-calendar-grid">
          {calendarDays.map((day) => {
            const date = localDateString(day)
            const withinRange = date >= rangeFrom && date <= rangeTo
            const period = shareCycle && periods.some((item) => date >= item.start_date && date <= (item.end_date ?? today))
            const prediction = Boolean(shareCycle && !method?.is_hormonal && stats.nextPeriodDate && predictedEnd && date >= stats.nextPeriodDate && date <= predictedEnd)
            const pause = Boolean(shareContraception && expectedBleed && date >= expectedBleed.start && date <= expectedBleed.end)
            const fertile = Boolean(shareCycle && fertileWindow && date >= fertileWindow.start && date <= fertileWindow.end)
            const event = eventByDate.get(date)
            const action = Boolean(shareContraception && method && getDayInfo(method, date).action)
            const classes = ['calendar-day', 'native-calendar-day']
            if (!isSameMonth(day, month)) classes.push('outside')
            if (period) classes.push('period-day')
            else if (prediction || pause) classes.push('predicted-day')
            if (fertile && !period && !prediction && !pause) classes.push('fertile-day')
            if (date === today) classes.push('today-outline')
            if (event?.event_type === 'missed') classes.push('event-missed')
            else if (event) classes.push('event-done')
            return (
              <button type="button" key={date} className={classes.join(' ')} onClick={() => onSelectDate(date)} disabled={!withinRange} aria-label={`${format(day, 'd. MMMM yyyy', { locale: de })}${period ? ', Periode' : ''}`}>
                <span>{format(day, 'd')}</span>
                {event?.event_type === 'missed' ? <i className="calendar-status missed" /> : event ? <Check className="calendar-check" size={13} /> : action ? <i className="calendar-status action" /> : logDates.has(date) ? <i className="calendar-status logged" /> : null}
                {(prediction || pause) && !period && <i className="calendar-status forecast" />}
              </button>
            )
          })}
        </div>
        <div className="calendar-legend">
          {shareCycle && <><span><i className="legend-dot period-dot" />Periode</span><span><i className="legend-dot forecast-dot" />Erwartet</span></>}
          {shareContraception && <span><i className="legend-dot action-dot" />Aktion</span>}
          {shareContraception && <span><Check size={13} className="legend-check" />Erledigt</span>}
          {shareContraception && <span><i className="legend-dot missed-dot" />Vergessen</span>}
        </div>
      </section>
      {shareCycle && <section className="native-card cycle-stats-card">
        <div className="cycle-stat"><span><Activity size={17} />Ø Zykluslänge</span><strong>{stats.averageCycleLength ? `${Math.round(stats.averageCycleLength)} Tage` : '–'}</strong></div>
        <div className="cycle-stat"><span><Droplets size={17} />Ø Periodenlänge</span><strong>{stats.averagePeriodLength ? `${Math.round(stats.averagePeriodLength)} Tage` : '–'}</strong></div>
        <p><CircleHelp size={14} /> Prognosen sind Schätzungen.</p>
      </section>}
    </div>
  )
}

type MoreProps = {
  name: string
  email: string
  averageCycleLength: number | null
  averagePeriodLength: number | null
  onProfile: () => void
  onMethod: () => void
  onInstall: () => void
  onPartner: () => void
  onLogout: () => void
  onDelete: () => void
  userId: string
  partnerDetail: string
}

export function MoreScreen({
  name, email, averageCycleLength, averagePeriodLength, onProfile, onMethod, onInstall, onPartner, onLogout, onDelete, userId, partnerDetail,
}: MoreProps) {
  return (
    <div className="native-screen more-screen">
      <section className="more-profile-card" role="button" tabIndex={0} onClick={onProfile} onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onProfile()
      }}>
        <div className="more-avatar"><UserRound size={23} /></div>
        <div><strong>{name || 'Dein Profil'}</strong><small>{email}</small></div>
        <ChevronRight size={19} />
      </section>
      <SettingsGroup title="DEINE APP">
        <SettingsRow icon={Shield} title="Verhütungsmethode" detail="Methode und Erinnerungszeit" onClick={onMethod} />
        <div className="settings-row settings-row-static">
          <span className="settings-row-icon"><Activity size={18} /></span>
          <span className="settings-row-copy"><strong>Zykluseinstellungen</strong><small>Ø {averageCycleLength ? `${Math.round(averageCycleLength)} Tage` : 'Zyklus noch nicht erfasst'} · Periode {averagePeriodLength ? `${Math.round(averagePeriodLength)} Tage` : '–'}</small></span>
        </div>
        <SettingsRow icon={Sparkles} title="App installieren" detail="Zum Home-Bildschirm hinzufügen" onClick={onInstall} />
      </SettingsGroup>
      <SettingsGroup title="ERINNERUNGEN">
        <div className="settings-row settings-row-push"><span className="settings-row-icon"><CalendarDays size={18} /></span><div className="settings-row-copy"><strong>Push-Erinnerungen</strong></div></div>
        <div className="settings-push-content"><PushReminderSettings userId={userId} /></div>
      </SettingsGroup>
      <SettingsGroup title="TEILEN">
        <SettingsRow icon={UserRound} title="Partner" detail={partnerDetail} onClick={onPartner} />
      </SettingsGroup>
      <SettingsGroup title="KONTO">
        <SettingsRow icon={LogOut} title="Abmelden" onClick={onLogout} />
        <SettingsRow icon={Trash2} title="Konto & Daten löschen" danger onClick={onDelete} />
      </SettingsGroup>
      <p className="more-disclaimer"><Heart size={14} /> Keine Verhütungsmethode und kein medizinisches Produkt.</p>
    </div>
  )
}

function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return <section className="settings-group"><h2>{title}</h2><div className="settings-group-card">{children}</div></section>
}

function SettingsRow({
  icon: Icon, title, detail, danger = false, onClick,
}: {
  icon: typeof ChevronRight
  title: string
  detail?: string
  danger?: boolean
  onClick: () => void
}) {
  return (
    <button type="button" className={`settings-row${danger ? ' danger' : ''}`} onClick={onClick}>
      <span className="settings-row-icon"><Icon size={18} /></span>
      <span className="settings-row-copy"><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
      <ChevronRight size={18} className="settings-chevron" />
    </button>
  )
}

export function PartnerViewBadge({ name }: { name: string }) {
  return <div className="partner-view-badge"><UserRound size={14} /> Ansicht von {name || 'Partner'}</div>
}

function NotSharedCard({ title }: { title: string }) {
  return <div className="not-shared-card"><span>{title}</span><strong>Nicht geteilt</strong></div>
}

function ReadOnlyLogCard({ log }: { log: DailyLog | null }) {
  const details = log ? [
    log.flow ? `Stärke: ${log.flow}` : null,
    `Schmerzen: ${log.pain_level}/10`,
    log.mood,
    ...(log.symptoms ?? []),
    log.note,
  ].filter(Boolean) : []
  return (
    <section className="native-card read-only-log-card">
      <strong>Stimmung & Symptome</strong>
      <p>{details.length ? details.join(' · ') : 'Kein Eintrag für heute.'}</p>
    </section>
  )
}

type PartnerDaySheetProps = {
  date: string
  period: Period | null
  log: DailyLog | null
  method: ContraceptionMethod | null
  event: ContraceptionEvent | null
  shareCycle: boolean
  shareLogs: boolean
  shareContraception: boolean
  onClose: () => void
}

export function PartnerDaySheet({
  date, period, log, method, event, shareCycle, shareLogs, shareContraception, onClose,
}: PartnerDaySheetProps) {
  const info = method ? getDayInfo(method, date) : null
  const planned = method && info?.action
    ? getActionPrompt(method, info)
    : info?.phase === 'break'
      ? `Pausenwoche · Tag ${info.breakDay}/${method?.break_days ?? 0}`
      : 'Heute nichts zu tun.'

  return (
    <BottomSheet title={format(parseISO(date), 'EEEE, d. MMMM', { locale: de })} eyebrow="PARTNERANSICHT" open onClose={onClose} className="partner-day-sheet">
      {shareCycle ? (
        <section className="sheet-section">
          <h3>Periode</h3>
          <p>{period ? period.end_date ? 'Periode erfasst' : 'Periode läuft' : 'Keine Periode erfasst'}</p>
        </section>
      ) : <NotSharedCard title="Periode & Prognose" />}
      {shareLogs ? (
        <section className="sheet-section partner-day-log">
          <h3>Stimmung & Symptome</h3>
          {log ? (
            <dl>
              {log.flow && <div><dt>Stärke</dt><dd>{log.flow}</dd></div>}
              <div><dt>Schmerzen</dt><dd>{log.pain_level}/10</dd></div>
              {log.mood && <div><dt>Stimmung</dt><dd>{log.mood}</dd></div>}
              {log.symptoms?.length > 0 && <div><dt>Symptome</dt><dd>{log.symptoms.join(' · ')}</dd></div>}
              {log.note && <div><dt>Notiz</dt><dd>{log.note}</dd></div>}
            </dl>
          ) : <p>Kein Eintrag an diesem Tag.</p>}
        </section>
      ) : <NotSharedCard title="Stimmung & Symptome" />}
      {shareContraception ? (
        <section className="sheet-section">
          <h3>Verhütung</h3>
          <p className="sheet-plan">{planned}</p>
          {event && <p>{event.event_type === 'missed' ? 'Als vergessen eingetragen' : `Erledigt${formatTime(event.occurred_at) ? ` um ${formatTime(event.occurred_at)}` : ''}`}</p>}
        </section>
      ) : <NotSharedCard title="Verhütung" />}
    </BottomSheet>
  )
}

type DaySheetProps = {
  date: string
  today: string
  method: ContraceptionMethod | null
  period: Period | null
  log: DailyLog | null
  event: ContraceptionEvent | null
  draft: LogDraft
  busy: boolean
  onDraftChange: Dispatch<SetStateAction<LogDraft>>
  onSaveLog: () => void
  onStartPeriod: () => void
  onEndPeriod: () => void
  onSaveEvent: (date: string, type: ContraceptionEventType) => void
  onDeleteEvent: (event: ContraceptionEvent) => void
  onClose: () => void
}

export function CycleDaySheet({
  date, today, method, period, log, event, draft, busy, onDraftChange, onSaveLog,
  onStartPeriod, onEndPeriod, onSaveEvent, onDeleteEvent, onClose,
}: DaySheetProps) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const info = method ? getDayInfo(method, date) : null
  const planned = method && info?.action ? getActionPrompt(method, info) : 'An diesem Tag ist keine Verhütungsaktion geplant.'

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSaveLog()
  }

  return (
    <>
      <BottomSheet title={format(parseISO(date), 'EEEE, d. MMMM', { locale: de })} eyebrow="TAG" open onClose={onClose} className="day-edit-sheet">
        <section className="sheet-section">
          <h3>Periode</h3>
          {period ? (
            <div className="period-sheet-status"><Droplets size={18} />{period.end_date ? 'Periode erfasst' : 'Periode läuft'}{!period.end_date && <button type="button" className="text-link" onClick={onEndPeriod} disabled={busy}>Periode endet</button>}</div>
          ) : <button type="button" className="button button-secondary full-width sheet-action" onClick={onStartPeriod} disabled={busy}><Plus size={17} /> Periode startet</button>}
        </section>
        <form className="day-log-form" onSubmit={save}>
          <h3>Wie geht's dir?</h3>
          <fieldset><legend>Stärke</legend><div className="choice-row">{(['leicht', 'mittel', 'stark'] as const).map((flow) => <button type="button" key={flow} className={`choice${draft.flow === flow ? ' selected' : ''}`} onClick={() => onDraftChange((value) => ({ ...value, flow }))}>{flow}</button>)}</div></fieldset>
          <fieldset><legend>Schmerzen <strong>{draft.pain_level}/10</strong></legend><input className="range-input" type="range" min="0" max="10" value={draft.pain_level} onChange={(e) => onDraftChange((value) => ({ ...value, pain_level: Number(e.target.value) }))} /></fieldset>
          <label className="field-label">Stimmung<select value={draft.mood} onChange={(e) => onDraftChange((value) => ({ ...value, mood: e.target.value }))}><option value="">Auswählen</option>{['Gut', 'Ruhig', 'Energisch', 'Gereizt', 'Traurig', 'Müde'].map((mood) => <option key={mood}>{mood}</option>)}</select></label>
          <fieldset><legend>Symptome</legend><div className="choice-row symptom-list">{['Krämpfe', 'Kopfschmerzen', 'Blähungen', 'Akne', 'Brustspannen', 'Übelkeit'].map((symptom) => {
            const checked = draft.symptoms.includes(symptom)
            return <button type="button" key={symptom} className={`choice${checked ? ' selected' : ''}`} onClick={() => onDraftChange((value) => ({ ...value, symptoms: checked ? value.symptoms.filter((item) => item !== symptom) : [...value.symptoms, symptom] }))}>{symptom}</button>
          })}</div></fieldset>
          <label className="field-label">Notiz<textarea rows={2} placeholder="Notiz hinzufügen" value={draft.note} onChange={(e) => onDraftChange((value) => ({ ...value, note: e.target.value }))} /></label>
          <button type="submit" className="button button-primary full-width sheet-action" disabled={busy}>{busy ? 'Speichert …' : log ? 'Eintrag speichern' : 'Tageseintrag speichern'}</button>
        </form>
        <section className="sheet-section contraception-day-section">
          <h3>Verhütung</h3>
          <p className="sheet-plan">{planned}</p>
          {!method ? <p className="sheet-hint">Noch keine Methode eingetragen.</p> : event ? (
            <div className="sheet-event-row">
              <span>{event.event_type === 'missed' ? 'Als vergessen eingetragen' : `Erledigt${formatTime(event.occurred_at) ? ` um ${formatTime(event.occurred_at)}` : ''}`}</span>
              <button type="button" className="text-link danger-link" onClick={() => setConfirmDelete(true)} disabled={busy}>Löschen</button>
            </div>
          ) : info?.action ? (
            <div className="sheet-actions">
              <button type="button" className="button button-primary full-width sheet-action" onClick={() => onSaveEvent(date, getEventTypeForAction(info.action!))} disabled={busy}><Check size={18} /> Erledigt</button>
              <button type="button" className="button button-secondary full-width sheet-action" onClick={() => onSaveEvent(date, 'missed')} disabled={busy}>Vergessen</button>
              {date < today && <small className="neutral-guidance">Packungsbeilage beachten oder Ärztin/Apotheke fragen.</small>}
            </div>
          ) : <p className="sheet-hint">Keine Aktion geplant.</p>}
        </section>
      </BottomSheet>
      <BottomSheet title="Eintrag löschen?" open={confirmDelete} onClose={() => setConfirmDelete(false)} className="confirm-sheet">
        <p>Der Verhütungseintrag vom {format(parseISO(date), 'd. MMMM', { locale: de })} wird entfernt.</p>
        <div className="sheet-actions">
          <button type="button" className="button button-danger full-width sheet-action" disabled={busy || !event} onClick={() => {
            if (event) onDeleteEvent(event)
            setConfirmDelete(false)
          }}>Eintrag löschen</button>
          <button type="button" className="button button-secondary full-width sheet-action" onClick={() => setConfirmDelete(false)}>Abbrechen</button>
        </div>
      </BottomSheet>
    </>
  )
}

function formatTime(timestamp: string | null): string {
  if (!timestamp) return ''
  const parsed = parseISO(timestamp)
  return Number.isNaN(parsed.getTime()) ? '' : format(parsed, 'HH:mm')
}
