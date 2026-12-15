import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Activity, CalendarDays, ChevronLeft, ChevronRight, CircleHelp, Droplets, Heart,
  LogOut, Settings, Shield, Sparkles, Trash2, UserRound, X,
} from 'lucide-react'
import {
  addDays, eachDayOfInterval, endOfMonth, format, getDay, isSameMonth,
  parseISO, startOfMonth,
} from 'date-fns'
import { de } from 'date-fns/locale'
import { supabase } from './lib/supabase'
import {
  getCycleStats, getFertileWindow, localDateString, todayLocal,
} from './lib/cycleEngine'
import {
  getActionButtonLabel, getActionPrompt, getDayInfo, getEventTypeForAction, getNextBreakWindow,
} from './lib/contraceptionSchedule'
import type { ContraceptionEvent, ContraceptionEventType, ContraceptionMethod, DailyLog, Period } from './lib/types'
import ContraceptionPage from './components/ContraceptionPage'
import PushReminderSettings from './components/PushReminderSettings'
import type { ContraceptionTemplate } from './lib/contraceptionSchedule'

type Tab = 'Zyklus' | 'Verhütung' | 'Einstellungen'
type User = { id: string; email?: string }
type LogDraft = {
  flow: '' | 'leicht' | 'mittel' | 'stark'
  pain_level: number
  mood: string
  symptoms: string[]
  note: string
}

const tabs: { name: Tab; icon: typeof CalendarDays }[] = [
  { name: 'Zyklus', icon: CalendarDays },
  { name: 'Verhütung', icon: Shield },
  { name: 'Einstellungen', icon: Settings },
]
const moods = ['Gut', 'Ruhig', 'Energisch', 'Gereizt', 'Traurig', 'Müde']
const symptomOptions = ['Krämpfe', 'Kopfschmerzen', 'Blähungen', 'Akne', 'Brustspannen', 'Übelkeit']
const emptyLog: LogDraft = { flow: '', pain_level: 0, mood: '', symptoms: [], note: '' }

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(Boolean(supabase))
  const [loading, setLoading] = useState(false)
  const [dataLoaded, setDataLoaded] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [tab, setTab] = useState<Tab>('Zyklus')
  const [periods, setPeriods] = useState<Period[]>([])
  const [logs, setLogs] = useState<DailyLog[]>([])
  const [methods, setMethods] = useState<ContraceptionMethod[]>([])
  const [events, setEvents] = useState<ContraceptionEvent[]>([])
  const [profileName, setProfileName] = useState('')
  const [profileDraft, setProfileDraft] = useState('')
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [logDraft, setLogDraft] = useState<LogDraft>(emptyLog)
  const [logDate, setLogDate] = useState(todayLocal())
  const [busy, setBusy] = useState(false)

  const today = todayLocal()
  const activeMethod = methods.find((method) => method.is_active) ?? null
  const stats = useMemo(() => getCycleStats(periods, today), [periods, today])
  const expectedBleedWindow = activeMethod ? getNextBreakWindow(activeMethod, today) : null
  const fertileWindow = useMemo(
    () => activeMethod?.is_hormonal ? null : getFertileWindow(periods, stats),
    [activeMethod, periods, stats, today],
  )
  const currentPeriod = periods.find((period) => period.start_date <= today && (!period.end_date || period.end_date >= today))
  const todayMethodInfo = activeMethod ? getDayInfo(activeMethod, today) : null
  const todayMethodEvent = activeMethod
    ? events.find((event) => event.method_id === activeMethod.id && event.event_date === today) ?? null
    : null
  const todayActionEventType = todayMethodInfo?.action
    ? getEventTypeForAction(todayMethodInfo.action)
    : null
  const openContraceptionAction = Boolean(todayActionEventType && !todayMethodEvent)
  const reminderText = activeMethod && todayMethodInfo?.action
    ? getActionPrompt(activeMethod, todayMethodInfo)
    : ''

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false)
      return
    }
    let active = true
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return
      if (sessionError) setError(sessionError.message)
      setUser(data.session?.user ? { id: data.session.user.id, email: data.session.user.email } : null)
      setAuthLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return
      setUser(session?.user ? { id: session.user.id, email: session.user.email } : null)
      setError('')
    })
    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!user || !supabase) {
      setPeriods([])
      setLogs([])
      setMethods([])
      setEvents([])
      setDataLoaded(false)
      setProfileName('')
      setProfileDraft('')
      return
    }
    let active = true
    setLoading(true)
    setDataLoaded(false)
    async function loadData() {
      if (!supabase) return
      const [periodResult, logResult, methodResult, eventResult, profileResult] = await Promise.all([
        supabase.from('periods').select('*').order('start_date', { ascending: false }),
        supabase.from('daily_logs').select('*').order('log_date', { ascending: false }),
        supabase.from('contraception_methods').select('*').order('start_date', { ascending: false }),
        supabase.from('contraception_events').select('*').order('event_date', { ascending: false }).order('occurred_at', { ascending: false }),
        supabase.from('profiles').select('*').maybeSingle(),
      ])
      if (!active) return
      const firstError = periodResult.error ?? logResult.error ?? methodResult.error ?? eventResult.error ?? profileResult.error
      if (firstError) setError(`Daten konnten nicht geladen werden: ${firstError.message}`)
      else {
        setPeriods(periodResult.data ?? [])
        setLogs(logResult.data ?? [])
        setMethods(methodResult.data ?? [])
        setEvents(eventResult.data ?? [])
        const name = profileResult.data?.full_name ?? ''
        setProfileName(name)
        setProfileDraft(name)
        setDataLoaded(true)
      }
      setLoading(false)
    }
    void loadData()
    return () => { active = false }
  }, [user])

  useEffect(() => {
    if (user && dataLoaded && !activeMethod) setTab('Verhütung')
  }, [user, dataLoaded, activeMethod])

  useEffect(() => {
    const existing = logs.find((log) => log.log_date === logDate)
    setLogDraft(existing
      ? {
          flow: existing.flow ?? '',
          pain_level: existing.pain_level ?? 0,
          mood: existing.mood ?? '',
          symptoms: existing.symptoms ?? [],
          note: existing.note ?? '',
        }
      : emptyLog)
  }, [logs, logDate])

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setAuthBusy(true)
    setError('')
    const result = authMode === 'login'
      ? await supabase.auth.signInWithPassword({ email: authEmail, password: authPassword })
      : await supabase.auth.signUp({ email: authEmail, password: authPassword })
    if (result.error) setError(result.error.message)
    else if (authMode === 'register' && !result.data.session) setNotice('Bitte bestätige deine E-Mail-Adresse über den zugesandten Link.')
    setAuthBusy(false)
  }

  async function savePeriod() {
    if (!supabase || !user) return
    setBusy(true)
    setError('')
    const result = currentPeriod
      ? await supabase.from('periods').update({ end_date: today }).eq('id', currentPeriod.id).select().single()
      : await supabase.from('periods').insert({ user_id: user.id, start_date: today, end_date: null }).select().single()
    if (result.error) setError(`Periode konnte nicht gespeichert werden: ${result.error.message}`)
    else {
      setPeriods((previous) => currentPeriod
        ? previous.map((period) => period.id === currentPeriod.id ? result.data : period)
        : [result.data, ...previous])
      setNotice(currentPeriod ? 'Periode beendet.' : 'Periode gestartet.')
    }
    setBusy(false)
  }

  async function saveLog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !user) return
    setBusy(true)
    setError('')
    const existing = logs.find((log) => log.log_date === logDate)
    const values = {
      flow: logDraft.flow || null,
      pain_level: logDraft.pain_level,
      mood: logDraft.mood || null,
      symptoms: logDraft.symptoms,
      note: logDraft.note.trim() || null,
    }
    const result = existing
      ? await supabase.from('daily_logs').update(values).eq('id', existing.id).select().single()
      : await supabase.from('daily_logs').insert({ user_id: user.id, log_date: logDate, ...values }).select().single()
    if (result.error) setError(`Tageseintrag konnte nicht gespeichert werden: ${result.error.message}`)
    else {
      setLogs((previous) => existing
        ? previous.map((log) => log.id === existing.id ? result.data : log)
        : [result.data, ...previous])
      setNotice('Tageseintrag gespeichert.')
    }
    setBusy(false)
  }

  async function saveMethod(template: ContraceptionTemplate, startDate: string, reminderTime: string): Promise<boolean> {
    if (!supabase || !user) return false
    setBusy(true)
    setError('')
    if (activeMethod) {
      const deactivate = await supabase.from('contraception_methods')
        .update({ is_active: false })
        .eq('id', activeMethod.id)
        .eq('user_id', user.id)
      if (deactivate.error) {
        setError(`Bisherige Methode konnte nicht deaktiviert werden: ${deactivate.error.message}`)
        setBusy(false)
        return false
      }
    }
    const result = await supabase.from('contraception_methods').insert({
      user_id: user.id,
      method_type: template.method_type,
      name: template.name,
      unit_days: template.unit_days,
      units_per_cycle: template.units_per_cycle,
      break_days: template.break_days,
      start_date: startDate,
      reminder_time: reminderTime || null,
      is_hormonal: template.is_hormonal,
      is_active: true,
    }).select().single()
    if (result.error) {
      if (activeMethod) {
        const restore = await supabase.from('contraception_methods')
          .update({ is_active: true })
          .eq('id', activeMethod.id)
          .eq('user_id', user.id)
        if (restore.error) setError(`Methode konnte nicht gespeichert werden (${result.error.message}); bisherige Methode konnte nicht wieder aktiviert werden (${restore.error.message}).`)
        else setError(`Methode konnte nicht gespeichert werden: ${result.error.message}`)
      } else setError(`Methode konnte nicht gespeichert werden: ${result.error.message}`)
    }
    else {
      setMethods((previous) => [...previous.map((method) => ({ ...method, is_active: false })), result.data])
      setTab('Verhütung')
      setNotice(`${template.name} ist eingetragen.`)
    }
    setBusy(false)
    return !result.error
  }

  async function saveContraceptionEvent(date: string, eventType: ContraceptionEventType) {
    if (!supabase || !user || !activeMethod) return
    setBusy(true)
    setError('')
    const existing = await supabase.from('contraception_events').select('*')
      .eq('user_id', user.id)
      .eq('method_id', activeMethod.id)
      .eq('event_date', date)
      .order('occurred_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (existing.error) {
      setError(`Vorhandener Tageseintrag konnte nicht geprüft werden: ${existing.error.message}`)
      setBusy(false)
      return
    }
    const dayInfo = getDayInfo(activeMethod, date)
    const values = {
      event_type: eventType,
      event_date: date,
      occurred_at: new Date().toISOString(),
      notes: eventType === 'changed' && dayInfo.action
        ? getActionButtonLabel(activeMethod, dayInfo)
        : null,
    }
    const existingEvent = existing.data
    const result = existingEvent
      ? await supabase.from('contraception_events').update(values).eq('id', existingEvent.id).eq('user_id', user.id).select().single()
      : await supabase.from('contraception_events').insert({
          user_id: user.id,
          method_id: activeMethod.id,
          ...values,
        }).select().single()
    if (result.error) setError(`Ereignis konnte nicht gespeichert werden: ${result.error.message}`)
    else {
      setEvents((previous) => existingEvent
        ? previous.map((event) => event.id === existingEvent.id ? result.data : event)
        : [result.data, ...previous])
      setNotice(eventType === 'missed' ? 'Als vergessen eingetragen.' : 'Eintrag gespeichert.')
    }
    setBusy(false)
  }

  async function deleteContraceptionEvent(event: ContraceptionEvent) {
    if (!supabase || !user) return
    setBusy(true)
    setError('')
    const result = await supabase.from('contraception_events').delete().eq('id', event.id).eq('user_id', user.id)
    if (result.error) setError(`Eintrag konnte nicht gelöscht werden: ${result.error.message}`)
    else {
      setEvents((previous) => previous.filter((item) => item.id !== event.id))
      setNotice('Eintrag gelöscht.')
    }
    setBusy(false)
  }

  async function updateActiveMethod(updates: Pick<ContraceptionMethod, 'start_date' | 'reminder_time'>) {
    if (!supabase || !user || !activeMethod) return
    setBusy(true)
    setError('')
    const result = await supabase.from('contraception_methods').update(updates)
      .eq('id', activeMethod.id)
      .eq('user_id', user.id)
      .select()
      .single()
    if (result.error) setError(`Einstellungen konnten nicht gespeichert werden: ${result.error.message}`)
    else {
      setMethods((previous) => previous.map((method) => method.id === activeMethod.id ? result.data : method))
      setNotice('Einstellungen gespeichert.')
    }
    setBusy(false)
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !user) return
    setBusy(true)
    setError('')
    const result = await supabase.from('profiles').upsert({
      user_id: user.id,
      email: user.email ?? null,
      full_name: profileDraft.trim() || null,
    }).select().single()
    if (result.error) setError(`Profil konnte nicht gespeichert werden: ${result.error.message}`)
    else {
      setProfileName(result.data.full_name ?? '')
      setNotice('Profil gespeichert.')
    }
    setBusy(false)
  }

  async function deleteAccount() {
    if (!supabase || !user) return
    if (!window.confirm('Konto und alle gespeicherten Zyklusdaten dauerhaft löschen? Dieser Schritt kann nicht rückgängig gemacht werden.')) return
    setBusy(true)
    setError('')
    const result = await supabase.rpc('delete_my_account')
    if (result.error) {
      setError(`Konto konnte nicht gelöscht werden: ${result.error.message}`)
      setBusy(false)
      return
    }
    const signOut = await supabase.auth.signOut({ scope: 'local' })
    if (signOut.error) setError(`Daten wurden gelöscht, aber die lokale Sitzung konnte nicht beendet werden: ${signOut.error.message}`)
    else setNotice('Konto und Daten wurden gelöscht.')
    setBusy(false)
  }

  async function logout() {
    if (!supabase) return
    const result = await supabase.auth.signOut()
    if (result.error) setError(`Abmeldung fehlgeschlagen: ${result.error.message}`)
  }

  if (authLoading) return <div className="center-screen"><div className="loader" />Lädt …</div>
  if (!supabase) return <ConfigurationNotice />
  if (!user) {
    return (
      <main className="auth-page">
        <div className="brand"><div className="brand-mark"><Droplets size={23} /></div><span>ZyklusTracker</span></div>
        <section className="auth-card">
          <div className="eyebrow">DEIN PERSÖNLICHES TAGEBUCH</div>
          <h1>{authMode === 'login' ? 'Willkommen zurück' : 'Konto erstellen'}</h1>
          <p>Dein Zyklus, deine Notizen – privat und an einem Ort.</p>
          <form onSubmit={handleAuth}>
            <label>E-Mail-Adresse<input type="email" autoComplete="email" required value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} /></label>
            <label>Passwort<input type="password" autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} minLength={6} required value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} /></label>
            {error && <p className="error-message" role="alert">{error}</p>}
            {notice && <p className="notice-message" role="status">{notice}</p>}
            <button className="button button-primary full-width" type="submit" disabled={authBusy}>
              {authBusy ? 'Bitte warten …' : authMode === 'login' ? 'Anmelden' : 'Registrieren'}
            </button>
          </form>
          <button className="link-button" onClick={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setError(''); setNotice('') }}>
            {authMode === 'login' ? 'Noch kein Konto? Registrieren' : 'Schon ein Konto? Anmelden'}
          </button>
          <p className="disclaimer"><Shield size={15} /> Keine Verhütungsmethode und kein medizinisches Produkt.</p>
        </section>
      </main>
    )
  }

  return (
    <div className="app-shell min-h-screen">
      <header className="topbar">
        <div className="brand"><div className="brand-mark"><Droplets size={21} /></div><span>ZyklusTracker</span></div>
        <div className="top-date">{format(parseISO(today), 'EEEE, d. MMMM', { locale: de })}</div>
        <button className="avatar" aria-label="Zu den Einstellungen" onClick={() => setTab('Einstellungen')}>
          {(profileName || user.email || 'Z').slice(0, 1).toUpperCase()}
        </button>
      </header>
      {openContraceptionAction && activeMethod && todayActionEventType && (
        <div className="reminder-banner">
          <div><span className="reminder-pulse" /><strong>{reminderText}</strong></div>
          <button type="button" onClick={() => saveContraceptionEvent(today, todayActionEventType)} disabled={busy}>
            Erledigen
          </button>
        </div>
      )}
      <main className="content">
        {error && <div className="alert alert-error" role="alert">{error}<button onClick={() => setError('')} aria-label="Meldung schliessen"><X size={16} /></button></div>}
        {notice && <div className="alert alert-notice" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Meldung schliessen"><X size={16} /></button></div>}
        {loading && <div className="loading-line"><span />Daten werden geladen …</div>}
        {tab === 'Zyklus' && (
          <CyclePage
            month={month}
            setMonth={setMonth}
            periods={periods}
            stats={stats}
            currentPeriod={currentPeriod ?? null}
            expectedBleedWindow={expectedBleedWindow}
            fertileWindow={fertileWindow}
            logDate={logDate}
            hasLog={logs.some((log) => log.log_date === logDate)}
            setLogDate={setLogDate}
            logDraft={logDraft}
            setLogDraft={setLogDraft}
            savePeriod={savePeriod}
            saveLog={saveLog}
            busy={busy}
          />
        )}
        {tab === 'Verhütung' && (
          dataLoaded ? <ContraceptionPage
            method={activeMethod}
            events={events}
            onSaveMethod={saveMethod}
            onSaveEvent={saveContraceptionEvent}
            onDeleteEvent={deleteContraceptionEvent}
            onUpdateMethod={updateActiveMethod}
            busy={busy}
          /> : <div className="loading-line"><span />{loading ? 'Daten werden geladen …' : 'Verhütungsdaten konnten nicht geladen werden.'}</div>
        )}
        {tab === 'Einstellungen' && (
          <SettingsPage
            userId={user.id}
            email={user.email ?? ''}
            profileDraft={profileDraft}
            setProfileDraft={setProfileDraft}
            profileName={profileName}
            stats={stats}
            onSave={saveProfile}
            onLogout={logout}
            onDelete={deleteAccount}
            busy={busy}
          />
        )}
      </main>
      <nav className="bottom-nav" aria-label="Hauptnavigation">
        {tabs.map(({ name, icon: Icon }) => (
          <button key={name} className={tab === name ? 'nav-button active' : 'nav-button'} onClick={() => setTab(name)} aria-current={tab === name ? 'page' : undefined}>
            <span className="nav-icon-wrap"><Icon size={21} strokeWidth={tab === name ? 2.4 : 1.8} />{name === 'Verhütung' && openContraceptionAction && <i className="nav-task-badge" />}</span><span>{name}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}

type CyclePageProps = {
  month: Date
  setMonth: (month: Date) => void
  periods: Period[]
  stats: ReturnType<typeof getCycleStats>
  currentPeriod: Period | null
  expectedBleedWindow: { start: string; end: string } | null
  fertileWindow: { start: string; end: string } | null
  logDate: string
  hasLog: boolean
  setLogDate: (date: string) => void
  logDraft: LogDraft
  setLogDraft: (draft: LogDraft) => void
  savePeriod: () => void
  saveLog: (event: FormEvent<HTMLFormElement>) => void
  busy: boolean
}

function CyclePage(props: CyclePageProps) {
  const {
    month, setMonth, periods, stats, currentPeriod, expectedBleedWindow, fertileWindow,
    logDate, hasLog, setLogDate, logDraft, setLogDraft, savePeriod, saveLog, busy,
  } = props
  const calendarDays = useMemo(() => {
    const first = startOfMonth(month)
    const last = endOfMonth(month)
    const mondayOffset = (getDay(first) + 6) % 7
    const start = addDays(first, -mondayOffset)
    const remainder = (7 - ((mondayOffset + last.getDate()) % 7)) % 7
    return eachDayOfInterval({ start, end: addDays(last, remainder) })
  }, [month])

  return (
    <>
      <section className="welcome">
        <div><div className="eyebrow">DEIN ÜBERBLICK</div><h1>Hallo, schön dass du da bist.</h1><p>Ein achtsamer Blick auf deinen Zyklus.</p></div>
        <div className="welcome-icon"><Sparkles size={24} /></div>
      </section>
      <section className="stats-grid">
        <StatCard icon={Activity} label="Zyklustag" value={stats.cycleDay ? `${stats.cycleDay}` : '–'} foot="im aktuellen Zyklus" />
        <StatCard icon={CalendarDays} label="Nächste Periode" value={stats.daysUntilNextPeriod === null ? '–' : stats.daysUntilNextPeriod <= 0 ? 'Heute' : `${stats.daysUntilNextPeriod} Tage`} foot={stats.nextPeriodDate ? format(parseISO(stats.nextPeriodDate), 'd. MMM', { locale: de }) : 'Noch keine Prognose'} />
        <StatCard icon={Droplets} label="Ø Zyklus / Periode" value={`${stats.averageCycleLength ? Math.round(stats.averageCycleLength) : '–'} / ${stats.averagePeriodLength ? Math.round(stats.averagePeriodLength) : '–'}`} foot="Tage, basierend auf Einträgen" />
      </section>
      <div className="main-grid">
        <section className="panel calendar-panel">
          <div className="panel-heading">
            <div><h2>Dein Kalender</h2><p>Tippe auf einen Tag für den Tageseintrag.</p></div>
            <div className="month-controls">
              <button className="icon-button" onClick={() => setMonth(addDays(month, -1))} aria-label="Vorheriger Monat"><ChevronLeft size={18} /></button>
              <strong>{format(month, 'MMMM yyyy', { locale: de })}</strong>
              <button className="icon-button" onClick={() => setMonth(addDays(month, 32))} aria-label="Nächster Monat"><ChevronRight size={18} /></button>
            </div>
          </div>
          <div className="calendar-grid weekdays">{['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((day) => <span key={day}>{day}</span>)}</div>
          <div className="calendar-grid">
            {calendarDays.map((day) => {
              const date = localDateString(day)
              const periodDay = periods.some((period) => date >= period.start_date && date <= (period.end_date ?? localDateString(new Date())))
              const predictionEndDate = stats.nextPeriodDate && stats.averagePeriodLength
                ? localDateString(addDays(parseISO(stats.nextPeriodDate), Math.max(1, Math.round(stats.averagePeriodLength)) - 1))
                : stats.nextPeriodDate
              const predictedDay = Boolean(stats.nextPeriodDate && predictionEndDate && date >= stats.nextPeriodDate && date <= predictionEndDate)
              const withdrawalDay = Boolean(expectedBleedWindow && date >= expectedBleedWindow.start && date <= expectedBleedWindow.end)
              const fertileDay = fertileWindow ? date >= fertileWindow.start && date <= fertileWindow.end : false
              const selected = date === logDate
              const classes = ['calendar-day']
              if (!isSameMonth(day, month)) classes.push('outside')
              if (periodDay) classes.push('period-day')
              else if (predictedDay || withdrawalDay) classes.push('predicted-day')
              else if (fertileDay) classes.push('fertile-day')
              if (selected) classes.push('selected-day')
              return <button className={classes.join(' ')} key={date} onClick={() => setLogDate(date)} aria-label={`${format(day, 'd. MMMM yyyy', { locale: de })}${periodDay ? ', Periode' : ''}`}>
                <span>{format(day, 'd')}</span>
                {periodDay && <i className="day-dot" />}
                {!periodDay && (predictedDay || withdrawalDay) && <i className="day-dot forecast-dot" />}
                {!periodDay && !predictedDay && !withdrawalDay && fertileDay && <i className="day-dot fertile-dot" />}
              </button>
            })}
          </div>
          <div className="calendar-legend">
            <span><i className="legend-dot period-dot" />Periode</span><span><i className="legend-dot forecast-dot" />Prognose</span>
            {fertileWindow && <span><i className="legend-dot fertile-dot" />Fruchtbares Fenster</span>}
          </div>
          <div className="calendar-footnote"><CircleHelp size={15} /> Prognosen sind Schätzungen und können abweichen.</div>
        </section>
        <div className="side-stack">
          <section className="panel period-panel">
            <div className="round-icon rose"><Droplets size={20} /></div><h2>{currentPeriod ? 'Periode läuft' : 'Periode'}</h2>
            <p>{currentPeriod ? `Gestartet am ${format(parseISO(currentPeriod.start_date), 'd. MMMM', { locale: de })}` : 'Halte deinen Zyklus mit einem Eintrag aktuell.'}</p>
            <button className={currentPeriod ? 'button button-secondary full-width' : 'button button-primary full-width'} onClick={savePeriod} disabled={busy}>
              {currentPeriod ? 'Periode beenden' : 'Periode starten'}
            </button>
          </section>
          {expectedBleedWindow && <section className="forecast-note"><Sparkles size={17} /><div><strong>Erwartete Abbruchblutung</strong><span>{format(parseISO(expectedBleedWindow.start), 'd. MMM', { locale: de })}–{format(parseISO(expectedBleedWindow.end), 'd. MMM', { locale: de })}</span></div></section>}
        </div>
      </div>
      <section className="panel log-panel">
        <div className="panel-heading">
          <div><div className="eyebrow">TAGEBUCH</div><h2>Tageseintrag</h2><p>Dein Eintrag für diesen Tag bleibt privat.</p></div>
          <label className="date-picker">Datum<input type="date" value={logDate} onChange={(event) => setLogDate(event.target.value)} /></label>
        </div>
        <form onSubmit={saveLog}>
          <div className="log-fields">
            <fieldset><legend>Stärke</legend><div className="choice-row">{(['leicht', 'mittel', 'stark'] as const).map((flow) => <button type="button" key={flow} className={logDraft.flow === flow ? 'choice selected' : 'choice'} onClick={() => setLogDraft({ ...logDraft, flow })}>{flow}</button>)}</div></fieldset>
            <fieldset><legend>Schmerzen <strong>{logDraft.pain_level}/10</strong></legend><input className="range-input" type="range" min="0" max="10" value={logDraft.pain_level} onChange={(event) => setLogDraft({ ...logDraft, pain_level: Number(event.target.value) })} /></fieldset>
            <label className="field-label">Stimmung<select value={logDraft.mood} onChange={(event) => setLogDraft({ ...logDraft, mood: event.target.value })}><option value="">Auswählen</option>{moods.map((mood) => <option key={mood}>{mood}</option>)}</select></label>
          </div>
          <fieldset className="symptoms-field"><legend>Symptome</legend><div className="choice-row symptom-list">{symptomOptions.map((symptom) => {
            const checked = logDraft.symptoms.includes(symptom)
            return <button type="button" key={symptom} className={checked ? 'choice selected' : 'choice'} onClick={() => setLogDraft({ ...logDraft, symptoms: checked ? logDraft.symptoms.filter((item) => item !== symptom) : [...logDraft.symptoms, symptom] })}>{symptom}</button>
          })}</div></fieldset>
          <label className="field-label">Notiz<textarea rows={3} placeholder="Was möchtest du festhalten?" value={logDraft.note} onChange={(event) => setLogDraft({ ...logDraft, note: event.target.value })} /></label>
          <div className="form-footer"><span>{hasLog ? 'Eintrag vorhanden – Änderungen werden gespeichert.' : 'Keine Pflichtfelder'}</span><button className="button button-primary" disabled={busy}>{busy ? 'Speichert …' : 'Eintrag speichern'}</button></div>
        </form>
      </section>
      <p className="app-disclaimer"><Heart size={14} /> Keine Verhütungsmethode und kein medizinisches Produkt.</p>
    </>
  )
}

function StatCard({ icon: Icon, label, value, foot }: { icon: typeof Activity; label: string; value: string; foot: string }) {
  return <article className="stat-card"><div className="stat-top"><span>{label}</span><Icon size={18} /></div><strong>{value}</strong><small>{foot}</small></article>
}

function SettingsPage({
  userId, email, profileDraft, setProfileDraft, profileName, stats, onSave, onLogout, onDelete, busy,
}: {
  userId: string
  email: string
  profileDraft: string
  setProfileDraft: (name: string) => void
  profileName: string
  stats: ReturnType<typeof getCycleStats>
  onSave: (event: FormEvent<HTMLFormElement>) => void
  onLogout: () => void
  onDelete: () => void
  busy: boolean
}) {
  return (
    <>
      <section className="welcome"><div><div className="eyebrow">DEIN KONTO</div><h1>Einstellungen</h1><p>Profil, Durchschnittswerte und Kontoverwaltung.</p></div><div className="welcome-icon"><Settings size={23} /></div></section>
      <div className="settings-grid">
        <section className="panel settings-card"><div className="section-title"><UserRound size={19} /><div><h2>Profil</h2><p>Deine persönlichen Angaben.</p></div></div>
          <form onSubmit={onSave}><label className="field-label">Name<input value={profileDraft} onChange={(event) => setProfileDraft(event.target.value)} placeholder="Dein Name" /></label><label className="field-label">E-Mail<input value={email} readOnly /></label><button className="button button-primary" disabled={busy}>Profil speichern</button></form>
          <div className="settings-divider" /><div className="section-title"><Activity size={19} /><div><h2>Durchschnittswerte</h2><p>Auf Basis deiner gespeicherten Perioden.</p></div></div>
          <div className="averages"><div><span>Zykluslänge</span><strong>{stats.averageCycleLength ? `${Math.round(stats.averageCycleLength)} Tage` : 'Noch keine Daten'}</strong></div><div><span>Periodenlänge</span><strong>{stats.averagePeriodLength ? `${Math.round(stats.averagePeriodLength)} Tage` : 'Noch keine Daten'}</strong></div></div>
        </section>
        <section className="panel settings-card"><div className="section-title"><Shield size={19} /><div><h2>Konto & Datenschutz</h2><p>Deine Daten sind mit deinem Konto verknüpft.</p></div></div>
          <PushReminderSettings userId={userId} />
          <div className="settings-divider" />
          <div className="account-row"><div className="avatar large">{(profileName || email || 'Z').slice(0, 1).toUpperCase()}</div><div><strong>{profileName || 'Dein ZyklusTracker'}</strong><small>{email}</small></div></div>
          <button className="settings-action" onClick={onLogout} disabled={busy}><LogOut size={17} /><span>Abmelden</span><ChevronRight size={17} /></button>
          <div className="settings-divider" />
          <div className="danger-copy"><strong>Konto und Daten löschen</strong><p>Dein Konto und alle gespeicherten Einträge dauerhaft entfernen.</p></div>
          <button className="button button-danger" onClick={onDelete} disabled={busy}><Trash2 size={16} /> Konto und alle Daten löschen</button>
          <p className="small-note">Das Löschen erfolgt sicher über eine Datenbankfunktion. Falls sie noch nicht eingerichtet wurde, bitte die zugehörige Migration ausführen.</p>
        </section>
      </div>
      <p className="app-disclaimer"><Heart size={14} /> Keine Verhütungsmethode und kein medizinisches Produkt.</p>
    </>
  )
}

function ConfigurationNotice() {
  return <main className="auth-page"><div className="brand"><div className="brand-mark"><Droplets size={23} /></div><span>ZyklusTracker</span></div><section className="auth-card config-card"><div className="round-icon rose"><Settings size={20} /></div><h1>Supabase verbinden</h1><p>Lege eine <code>.env.local</code>-Datei mit diesen Werten an und starte die Anwendung erneut:</p><pre>VITE_SUPABASE_URL=…{'\n'}VITE_SUPABASE_ANON_KEY=…</pre><p className="small-note">Eine Vorlage findest du in <code>.env.example</code>. Keine Secrets in den Quellcode committen.</p></section></main>
}

export default App
