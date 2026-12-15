import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, TouchEvent } from 'react'
import {
  CalendarDays, Droplets, Ellipsis, Heart, House, LogOut,
  Settings, Shield, Smartphone, Trash2, UserRound, X,
} from 'lucide-react'
import { startOfMonth } from 'date-fns'
import { supabase } from './lib/supabase'
import { getCycleStats, getFertileWindow, todayLocal } from './lib/cycleEngine'
import {
  getActionButtonLabel, getDayInfo, getNextBreakWindow,
} from './lib/contraceptionSchedule'
import type { ContraceptionTemplate } from './lib/contraceptionSchedule'
import type {
  ContraceptionEvent, ContraceptionEventType, ContraceptionMethod, DailyLog, Period,
} from './lib/types'
import BottomSheet from './components/BottomSheet'
import ContraceptionPage from './components/ContraceptionPage'
import { CalendarScreen, CycleDaySheet, MoreScreen, TodayScreen } from './components/NativeScreens'
import type { LogDraft } from './components/NativeTypes'

type Tab = 'Heute' | 'Kalender' | 'Verhütung' | 'Mehr'
type User = { id: string; email?: string }
type MoreSheet = 'profile' | 'install' | 'logout' | 'delete' | null

const tabs: { name: Tab; icon: typeof CalendarDays }[] = [
  { name: 'Heute', icon: House },
  { name: 'Kalender', icon: CalendarDays },
  { name: 'Verhütung', icon: Shield },
  { name: 'Mehr', icon: Ellipsis },
]
const emptyLog: LogDraft = { flow: '', pain_level: 0, mood: '', symptoms: [], note: '' }

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(Boolean(supabase))
  const [loading, setLoading] = useState(false)
  const [dataLoaded, setDataLoaded] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [tab, setTab] = useState<Tab>('Heute')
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
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [logDraft, setLogDraft] = useState<LogDraft>(emptyLog)
  const [moreSheet, setMoreSheet] = useState<MoreSheet>(null)
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [isScrolled, setIsScrolled] = useState(false)
  const shellRef = useRef<HTMLDivElement>(null)
  const touchStartY = useRef<number | null>(null)
  const loadGeneration = useRef(0)

  const today = todayLocal()
  const activeMethod = methods.find((method) => method.is_active) ?? null
  const stats = useMemo(() => getCycleStats(periods, today), [periods, today])
  const expectedBleedWindow = activeMethod ? getNextBreakWindow(activeMethod, today) : null
  const fertileWindow = useMemo(
    () => activeMethod?.is_hormonal ? null : getFertileWindow(periods, stats),
    [activeMethod, periods, stats],
  )
  const currentPeriod = periods.find((period) => period.start_date <= today && (!period.end_date || period.end_date >= today)) ?? null
  const selectedPeriod = selectedDate
    ? periods.find((period) => selectedDate >= period.start_date && selectedDate <= (period.end_date ?? today)) ?? null
    : null
  const selectedLog = selectedDate ? logs.find((log) => log.log_date === selectedDate) ?? null : null
  const selectedEvent = selectedDate && activeMethod
    ? events.find((event) => event.method_id === activeMethod.id && event.event_date === selectedDate) ?? null
    : null
  const openTodayTask = Boolean(activeMethod && getDayInfo(activeMethod, today).action
    && !events.some((event) => event.method_id === activeMethod.id && event.event_date === today))
  const onboarding = dataLoaded && !activeMethod

  const loadUserData = useCallback(async (showLoading: boolean) => {
    if (!user || !supabase) return
    const generation = ++loadGeneration.current
    if (showLoading) {
      setLoading(true)
      setDataLoaded(false)
    }
    setError('')
    const [periodResult, logResult, methodResult, eventResult, profileResult] = await Promise.all([
      supabase.from('periods').select('*').order('start_date', { ascending: false }),
      supabase.from('daily_logs').select('*').order('log_date', { ascending: false }),
      supabase.from('contraception_methods').select('*').order('start_date', { ascending: false }),
      supabase.from('contraception_events').select('*').order('event_date', { ascending: false }).order('occurred_at', { ascending: false }),
      supabase.from('profiles').select('*').maybeSingle(),
    ])
    if (generation !== loadGeneration.current) return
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
  }, [user])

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
      loadGeneration.current += 1
      setPeriods([])
      setLogs([])
      setMethods([])
      setEvents([])
      setDataLoaded(false)
      setProfileName('')
      setProfileDraft('')
      return
    }
    void loadUserData(true)
  }, [user, loadUserData])

  useEffect(() => {
    if (user && dataLoaded && !activeMethod) setTab('Verhütung')
  }, [user, dataLoaded, activeMethod])

  useEffect(() => {
    if (!selectedDate) {
      setLogDraft(emptyLog)
      return
    }
    const existing = logs.find((log) => log.log_date === selectedDate)
    setLogDraft(existing
      ? {
          flow: existing.flow ?? '',
          pain_level: existing.pain_level ?? 0,
          mood: existing.mood ?? '',
          symptoms: existing.symptoms ?? [],
          note: existing.note ?? '',
        }
      : emptyLog)
  }, [logs, selectedDate])

  useEffect(() => {
    if (!notice && !error) return
    const timeout = window.setTimeout(() => {
      setNotice('')
      setError('')
    }, 4200)
    return () => window.clearTimeout(timeout)
  }, [notice, error])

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

  async function savePeriod(date = today) {
    if (!supabase || !user) return
    setBusy(true)
    setError('')
    const existing = periods.find((period) => date >= period.start_date && date <= (period.end_date ?? today))
    if (existing?.end_date) {
      setNotice('Für diesen Tag ist bereits eine Periode erfasst.')
      setBusy(false)
      return
    }
    const result = existing
      ? await supabase.from('periods').update({ end_date: date }).eq('id', existing.id).select().single()
      : await supabase.from('periods').insert({ user_id: user.id, start_date: date, end_date: null }).select().single()
    if (result.error) setError(`Periode konnte nicht gespeichert werden: ${result.error.message}`)
    else {
      setPeriods((previous) => existing
        ? previous.map((period) => period.id === existing.id ? result.data : period)
        : [result.data, ...previous])
      setNotice(existing ? 'Periode beendet.' : 'Periode gestartet.')
    }
    setBusy(false)
  }

  async function saveLog(date: string) {
    if (!supabase || !user) return
    setBusy(true)
    setError('')
    const existing = logs.find((log) => log.log_date === date)
    const values = {
      flow: logDraft.flow || null,
      pain_level: logDraft.pain_level,
      mood: logDraft.mood || null,
      symptoms: logDraft.symptoms,
      note: logDraft.note.trim() || null,
    }
    const result = existing
      ? await supabase.from('daily_logs').update(values).eq('id', existing.id).select().single()
      : await supabase.from('daily_logs').insert({ user_id: user.id, log_date: date, ...values }).select().single()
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
    const isInitialMethod = !activeMethod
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
    } else {
      setMethods((previous) => [...previous.map((method) => ({ ...method, is_active: false })), result.data])
      setTab(isInitialMethod ? 'Heute' : 'Verhütung')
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
      setMoreSheet(null)
    }
    setBusy(false)
  }

  async function deleteAccount() {
    if (!supabase || !user) return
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
    setMoreSheet(null)
    setBusy(false)
  }

  async function logout() {
    if (!supabase) return
    setBusy(true)
    const result = await supabase.auth.signOut()
    if (result.error) setError(`Abmeldung fehlgeschlagen: ${result.error.message}`)
    else setMoreSheet(null)
    setBusy(false)
  }

  async function refreshData() {
    if (!user) return
    setRefreshing(true)
    await loadUserData(false)
    setRefreshing(false)
  }

  function onShellTouchStart(event: TouchEvent<HTMLDivElement>) {
    touchStartY.current = event.currentTarget.scrollTop === 0 ? event.touches[0].clientY : null
  }

  function onShellTouchEnd(event: TouchEvent<HTMLDivElement>) {
    if (touchStartY.current === null) return
    const delta = event.changedTouches[0].clientY - touchStartY.current
    touchStartY.current = null
    if (delta > 90 && shellRef.current?.scrollTop === 0 && !refreshing) void refreshData()
  }

  const pageTitle = tab
  const visibleMessage = error || notice

  if (authLoading) return <SplashScreen />
  if (!supabase) return <ConfigurationNotice />
  if (!user) {
    return (
      <>
        <main className="auth-page native-auth-page">
          <div className="auth-brand"><div className="brand-mark"><Droplets size={28} /></div><strong>ZyklusTracker</strong></div>
          <section className="auth-card native-auth-card">
            <div className="auth-welcome-icon"><Heart size={30} /></div>
            <h1>{authMode === 'login' ? 'Willkommen zurück' : 'Konto erstellen'}</h1>
            <p>Dein Zyklus, deine Notizen – privat und an einem Ort.</p>
            <form onSubmit={handleAuth}>
              <label>E-Mail-Adresse<input type="email" autoComplete="email" required value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} /></label>
              <label>Passwort<input type="password" autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} minLength={6} required value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} /></label>
              <button className="button button-primary full-width auth-submit" type="submit" disabled={authBusy}>
                {authBusy ? 'Bitte warten …' : authMode === 'login' ? 'Anmelden' : 'Registrieren'}
              </button>
            </form>
            <button className="link-button" onClick={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setError(''); setNotice('') }}>
              {authMode === 'login' ? 'Noch kein Konto? Registrieren' : 'Schon ein Konto? Anmelden'}
            </button>
            <p className="disclaimer"><Shield size={15} /> Keine Verhütungsmethode und kein medizinisches Produkt.</p>
          </section>
        </main>
        {visibleMessage && <div className={`native-toast auth-toast${error ? ' toast-error' : ''}`} role={error ? 'alert' : 'status'}><span>{visibleMessage}</span><button type="button" onClick={() => { setError(''); setNotice('') }} aria-label="Meldung schliessen"><X size={17} /></button></div>}
      </>
    )
  }

  return (
    <div
      ref={shellRef}
      className={`app-shell native-app-shell${isScrolled ? ' is-scrolled' : ''}`}
      onScroll={(event) => setIsScrolled(event.currentTarget.scrollTop > 24)}
      onTouchStart={onShellTouchStart}
      onTouchEnd={onShellTouchEnd}
    >
      {!onboarding && (
        <>
          <header className="native-topbar"><span className="topbar-small-title">{pageTitle}</span><button type="button" className="topbar-profile" onClick={() => setTab('Mehr')} aria-label="Mehr"><UserRound size={20} /></button></header>
          <div className="native-large-title"><h1>{pageTitle}</h1></div>
        </>
      )}
      {refreshing && <div className="refresh-indicator"><span className="loader" />Aktualisiere …</div>}
      <main className={`native-content${onboarding ? ' onboarding-content' : ''}`}>
        {!dataLoaded && loading ? <LoadingSkeleton /> : null}
        {dataLoaded && tab === 'Heute' && (
          <TodayScreen
            today={today}
            periods={periods}
            stats={stats}
            method={activeMethod}
            events={events}
            name={profileName}
            periodNow={currentPeriod}
            todayLog={logs.find((log) => log.log_date === today) ?? null}
            busy={busy}
            onPeriod={() => { void savePeriod(today) }}
            onOpenDay={setSelectedDate}
            onSaveEvent={(date, type) => { void saveContraceptionEvent(date, type) }}
            onDeleteEvent={(event) => { void deleteContraceptionEvent(event) }}
            onNavigate={setTab}
          />
        )}
        {dataLoaded && tab === 'Kalender' && (
          <CalendarScreen
            today={today}
            periods={periods}
            stats={stats}
            method={activeMethod}
            events={events}
            expectedBleed={expectedBleedWindow}
            fertileWindow={fertileWindow}
            month={month}
            setMonth={setMonth}
            logs={logs}
            onSelectDate={setSelectedDate}
          />
        )}
        {dataLoaded && tab === 'Verhütung' && (
          <ContraceptionPage
            method={activeMethod}
            events={events}
            onSaveMethod={saveMethod}
            onSaveEvent={(date, type) => { void saveContraceptionEvent(date, type) }}
            onDeleteEvent={(event) => { void deleteContraceptionEvent(event) }}
            onUpdateMethod={(updates) => { void updateActiveMethod(updates) }}
            busy={busy}
          />
        )}
        {dataLoaded && tab === 'Mehr' && user && (
          <MoreScreen
            name={profileName}
            email={user.email ?? ''}
            averageCycleLength={stats.averageCycleLength}
            averagePeriodLength={stats.averagePeriodLength}
            userId={user.id}
            onProfile={() => setMoreSheet('profile')}
            onMethod={() => setTab('Verhütung')}
            onInstall={() => setMoreSheet('install')}
            onLogout={() => setMoreSheet('logout')}
            onDelete={() => setMoreSheet('delete')}
          />
        )}
        {!dataLoaded && !loading && <div className="load-error-card"><Settings size={20} /><strong>Daten konnten nicht geladen werden</strong><button type="button" className="button button-secondary" onClick={() => { void loadUserData(true) }}>Erneut versuchen</button></div>}
      </main>
      {!onboarding && (
        <nav className="bottom-nav native-bottom-nav" aria-label="Hauptnavigation">
          {tabs.map(({ name, icon: Icon }) => (
            <button key={name} type="button" className={`nav-button${tab === name ? ' active' : ''}`} onClick={() => setTab(name)} aria-current={tab === name ? 'page' : undefined}>
              <span className="nav-icon-wrap"><Icon size={22} strokeWidth={tab === name ? 2.4 : 1.8} />{name === 'Verhütung' && openTodayTask && <i className="nav-task-badge" />}</span>
              <span>{name}</span>
            </button>
          ))}
        </nav>
      )}
      {visibleMessage && <div className={`native-toast${error ? ' toast-error' : ''}`} role={error ? 'alert' : 'status'}><span>{visibleMessage}</span><button type="button" onClick={() => { setError(''); setNotice('') }} aria-label="Meldung schliessen"><X size={17} /></button></div>}

      {selectedDate && (
        <CycleDaySheet
          date={selectedDate}
          today={today}
          method={activeMethod}
          period={selectedPeriod}
          log={selectedLog}
          event={selectedEvent}
          draft={logDraft}
          busy={busy}
          onDraftChange={setLogDraft}
          onSaveLog={() => { void saveLog(selectedDate) }}
          onStartPeriod={() => { void savePeriod(selectedDate) }}
          onEndPeriod={() => { void savePeriod(selectedDate) }}
          onSaveEvent={(date, type) => { void saveContraceptionEvent(date, type) }}
          onDeleteEvent={(event) => { void deleteContraceptionEvent(event) }}
          onClose={() => setSelectedDate(null)}
        />
      )}

      <BottomSheet title="Profil" eyebrow="KONTO" open={moreSheet === 'profile'} onClose={() => setMoreSheet(null)} className="profile-sheet">
        <form className="native-form" onSubmit={saveProfile}>
          <label className="field-label">Name<input value={profileDraft} onChange={(event) => setProfileDraft(event.target.value)} placeholder="Dein Name" /></label>
          <label className="field-label">E-Mail<input value={user.email ?? ''} readOnly /></label>
          <button type="submit" className="button button-primary full-width sheet-action" disabled={busy}>{busy ? 'Speichert …' : 'Speichern'}</button>
        </form>
      </BottomSheet>
      <BottomSheet title="App installieren" eyebrow="ZUM HOME-BILDSCHIRM" open={moreSheet === 'install'} onClose={() => setMoreSheet(null)} className="install-sheet">
        <div className="install-guide"><Smartphone size={25} /><p>In Safari auf <strong>Teilen</strong> tippen und <strong>Zum Home-Bildschirm</strong> wählen. Öffne ZyklusTracker danach über das neue Symbol.</p></div>
        <button type="button" className="button button-primary full-width sheet-action" onClick={() => setMoreSheet(null)}>Verstanden</button>
      </BottomSheet>
      <BottomSheet title="Abmelden?" open={moreSheet === 'logout'} onClose={() => setMoreSheet(null)} className="confirm-sheet">
        <p>Du kannst dich jederzeit wieder anmelden.</p>
        <div className="sheet-actions"><button type="button" className="button button-primary full-width sheet-action" onClick={() => { void logout() }} disabled={busy}><LogOut size={17} /> Abmelden</button><button type="button" className="button button-secondary full-width sheet-action" onClick={() => setMoreSheet(null)}>Abbrechen</button></div>
      </BottomSheet>
      <BottomSheet title="Konto & Daten löschen?" open={moreSheet === 'delete'} onClose={() => setMoreSheet(null)} className="confirm-sheet">
        <p>Dein Konto und alle gespeicherten Einträge werden dauerhaft gelöscht. Das kann nicht rückgängig gemacht werden.</p>
        <div className="sheet-actions"><button type="button" className="button button-danger full-width sheet-action" onClick={() => { void deleteAccount() }} disabled={busy}><Trash2 size={17} /> Dauerhaft löschen</button><button type="button" className="button button-secondary full-width sheet-action" onClick={() => setMoreSheet(null)}>Abbrechen</button></div>
      </BottomSheet>
    </div>
  )
}

function SplashScreen() {
  return <main className="native-splash"><div className="splash-mark"><Droplets size={30} /></div><strong>ZyklusTracker</strong><span className="loader" /></main>
}

function LoadingSkeleton() {
  return <div className="native-skeleton" aria-label="Daten werden geladen"><div className="skeleton-ring" /><div className="skeleton-card" /><div className="skeleton-row"><i /><i /></div><div className="skeleton-card small" /></div>
}

function ConfigurationNotice() {
  return <main className="auth-page native-auth-page"><div className="auth-brand"><div className="brand-mark"><Droplets size={28} /></div><strong>ZyklusTracker</strong></div><section className="auth-card native-auth-card config-card"><div className="auth-welcome-icon"><Settings size={27} /></div><h1>Supabase verbinden</h1><p>Lege eine <code>.env.local</code>-Datei mit diesen Werten an und starte die Anwendung erneut:</p><pre>VITE_SUPABASE_URL=…{'\n'}VITE_SUPABASE_ANON_KEY=…</pre><p className="small-note">Eine Vorlage findest du in <code>.env.example</code>. Keine Secrets in den Quellcode committen.</p></section></main>
}

export default App
