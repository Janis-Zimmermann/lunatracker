import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { de } from 'date-fns/locale'
import { Check, ChevronLeft, ChevronRight, Copy, Droplets, Shield } from 'lucide-react'
import {
  contraceptionTemplates, getCycleStartDate, getDayInfo, getNextBreakWindow,
} from '../lib/contraceptionSchedule'
import { todayLocal } from '../lib/cycleEngine'
import type { ContraceptionTemplate, CurrentCyclePosition } from '../lib/contraceptionSchedule'
import type { PartnerInvitePreview } from '../lib/types'

export type OwnerOnboardingData = {
  displayName: string
  template: ContraceptionTemplate
  startDate: string
  reminderTime: string
  periodStart: string | null
  averagePeriodLength: number
}

type Props = {
  partner: boolean
  inviteCode: string | null
  invitePreview: PartnerInvitePreview | null
  busy: boolean
  onCompleteOwner: (data: OwnerOnboardingData) => Promise<boolean>
  onCompletePartner: (displayName: string) => Promise<boolean>
  onCreateInvite: () => Promise<string | null>
  onFeedback: (message: string, isError?: boolean) => void
}

const cyclicalMethods = ['pill_21_7', 'patch', 'ring'] as const

export default function Onboarding({
  partner, inviteCode, invitePreview, busy, onCompleteOwner, onCompletePartner, onCreateInvite, onFeedback,
}: Props) {
  const today = todayLocal()
  const [step, setStep] = useState(1)
  const [partnerStep, setPartnerStep] = useState(1)
  const [ready, setReady] = useState(false)
  const [name, setName] = useState('')
  const [template, setTemplate] = useState<ContraceptionTemplate | null>(null)
  const [rhythmMode, setRhythmMode] = useState<'today' | 'running' | null>(null)
  const [phase, setPhase] = useState<'active' | 'break'>('active')
  const [unitNumber, setUnitNumber] = useState(1)
  const [breakDay, setBreakDay] = useState(1)
  const [anchorDate, setAnchorDate] = useState(today)
  const [startDate, setStartDate] = useState(today)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [periodStart, setPeriodStart] = useState(today)
  const [periodUnknown, setPeriodUnknown] = useState(false)
  const [periodLength, setPeriodLength] = useState(5)
  const [reminderTime, setReminderTime] = useState('20:00')
  const [inviteLink, setInviteLink] = useState('')
  const [inviteBusy, setInviteBusy] = useState(false)
  const [inlineError, setInlineError] = useState('')

  const isCyclical = template ? cyclicalMethods.includes(template.method_type as typeof cyclicalMethods[number]) : false
  const cyclePosition: CurrentCyclePosition = phase === 'break'
    ? { phase, breakDay: template?.method_type === 'pill_21_7' ? breakDay : 1 }
    : { phase, unitNumber }

  function resolveStartDate(): string {
    if (!template || !isCyclical || rhythmMode !== 'running') return rhythmMode === 'today' ? today : anchorDate
    return getCycleStartDate(
      template.method_type as typeof cyclicalMethods[number],
      cyclePosition,
      template.method_type === 'pill_21_7' ? today : anchorDate,
    )
  }

  function continueFromRhythm() {
    if (!template) return
    try {
      const resolved = resolveStartDate()
      setStartDate(resolved)
      if (isCyclical && rhythmMode === 'running') setPreviewOpen(true)
      else setStep(4)
      setInlineError('')
    } catch (error) {
      setInlineError(error instanceof Error ? error.message : 'Bitte prüfe deine Angaben.')
    }
  }

  function continueStep() {
    if (step === 1 && name.trim()) setStep(2)
    else if (step === 2 && template) {
      setRhythmMode(null)
      setAnchorDate(today)
      setStartDate(today)
      setStep(3)
    } else if (step === 3) continueFromRhythm()
    else if (step === 4) setStep(5)
    else if (step === 5) setStep(6)
    else if (step === 6) setReady(true)
  }

  function goBack() {
    if (ready) {
      setReady(false)
      return
    }
    if (previewOpen) {
      setPreviewOpen(false)
      return
    }
    setStep((current) => Math.max(1, current - 1))
  }

  async function createInvite() {
    setInviteBusy(true)
    setInlineError('')
    try {
      const link = await onCreateInvite()
      if (link) {
        setInviteLink(link)
        onFeedback('Einladungslink erstellt.')
      }
    } catch (error) {
      setInlineError(error instanceof Error ? error.message : 'Einladung konnte nicht erstellt werden.')
    } finally {
      setInviteBusy(false)
    }
  }

  async function shareInvite() {
    if (!inviteLink) return
    const text = `Ich möchte meinen Zyklus mit dir teilen: ${inviteLink}`
    if (navigator.share) {
      try {
        await navigator.share({ title: 'ZyklusTracker', text })
      } catch (error) {
        if (error instanceof Error && error.name !== 'AbortError') onFeedback('Teilen war nicht möglich.', true)
      }
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer')
    }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteLink)
      onFeedback('Link kopiert.')
    } catch {
      onFeedback('Link konnte nicht kopiert werden.', true)
    }
  }

  async function finishOwner() {
    if (!template) return
    setInlineError('')
    const success = await onCompleteOwner({
      displayName: name.trim(),
      template,
      startDate,
      reminderTime,
      periodStart: periodUnknown ? null : periodStart,
      averagePeriodLength: periodLength,
    })
    if (!success) setInlineError('Speichern fehlgeschlagen. Prüfe deine Verbindung und versuche es erneut.')
  }

  async function finishPartner() {
    setInlineError('')
    const success = await onCompletePartner(name.trim())
    if (!success) setInlineError('Einladung konnte nicht angenommen werden. Prüfe den Link und versuche es erneut.')
  }

  const previewMethod = template && isCyclical ? {
    id: 'preview', user_id: '', method_type: template.method_type, name: template.name,
    start_date: startDate, unit_days: template.unit_days, units_per_cycle: template.units_per_cycle,
    break_days: template.break_days, reminder_time: reminderTime, is_hormonal: true, is_active: true,
  } : null
  const todayInfo = previewMethod ? getDayInfo(previewMethod, today) : null
  const previewActionDate = todayInfo?.action ? today : todayInfo?.nextActionDate
  const previewBreakFrom = todayInfo?.phase === 'break' && todayInfo.nextActionDate
    ? todayInfo.nextActionDate
    : today
  const previewNextBreak = previewMethod ? getNextBreakWindow(previewMethod, previewBreakFrom)?.start ?? null : null
  const progress = partner ? (partnerStep / 2) * 100 : (step / 6) * 100

  if (partner) {
    return (
      <section className="full-onboarding partner-onboarding">
        <div className="onboarding-progress"><i style={{ width: `${progress}%` }} /></div>
        <div className="onboarding-step-count">Schritt {partnerStep} von 2</div>
        {partnerStep === 1 ? (
          <>
            <h1>Wie heisst du?</h1>
            <p>So kann dein Partner dich erkennen.</p>
            <label className="onboarding-label">Dein Name<input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Name" /></label>
            <div className="onboarding-footer">
              <button type="button" className="button button-primary full-width onboarding-next" disabled={!name.trim()} onClick={() => setPartnerStep(2)}>Weiter <ChevronRight size={18} /></button>
            </div>
          </>
        ) : (
          <>
            <div className="onboarding-logo"><Droplets size={28} /></div>
            <h1>{invitePreview?.owner_name || 'Dein Partner'} möchte ihren Zyklus mit dir teilen</h1>
            <p>{invitePreview ? `Einladung gültig bis ${format(parseISO(invitePreview.expires_at), 'd. MMMM yyyy', { locale: de })}.` : inviteCode ? 'Prüfe die Einladung und nimm sie an.' : 'Keine Einladung gefunden. Öffne den Einladungslink erneut.'}</p>
            {inlineError && <p className="onboarding-error" role="alert">{inlineError}</p>}
            <div className="onboarding-footer">
              <button type="button" className="button button-primary full-width onboarding-next" disabled={busy || !inviteCode || !invitePreview} onClick={() => { void finishPartner() }}>
                {busy ? 'Wird angenommen …' : 'Einladung annehmen'} <Check size={18} />
              </button>
            </div>
          </>
        )}
      </section>
    )
  }

  return (
    <section className="full-onboarding">
      <div className="onboarding-progress"><i style={{ width: `${ready ? 100 : progress}%` }} /></div>
      <div className="onboarding-topline">
        {!ready && (step > 1 || previewOpen) && <button type="button" className="onboarding-back" onClick={goBack} aria-label="Zurück"><ChevronLeft size={20} /> Zurück</button>}
        {!ready && <span>Schritt {step} von 6</span>}
      </div>

      {ready ? (
        <div className="onboarding-question onboarding-ready">
          <div className="onboarding-logo"><Droplets size={30} /></div>
          <h1>Alles bereit</h1>
          <p>Deine Angaben werden jetzt sicher gespeichert.</p>
          {inlineError && <p className="onboarding-error" role="alert">{inlineError}</p>}
          <div className="onboarding-footer">
            <button type="button" className="button button-primary full-width onboarding-next" onClick={() => { void finishOwner() }} disabled={busy}>
              {busy ? 'Speichert …' : 'Zur App'} <Check size={18} />
            </button>
          </div>
        </div>
      ) : previewOpen ? (
        <div className="onboarding-question">
          <div className="eyebrow">VORSCHAU</div>
          <h1>Passt dein Rhythmus?</h1>
          <p>{template?.name} · Start des aktuellen Zyklus {format(parseISO(startDate), 'd. MMMM yyyy', { locale: de })}.</p>
          <div className="onboarding-preview-card">
            <strong>{previewActionDate ? `Nächste Aktion: ${format(parseISO(previewActionDate), 'EEE d. MMM', { locale: de })}` : 'Rhythmus eingetragen'}</strong>
            {previewNextBreak && <span>Pausenwoche ab {format(parseISO(previewNextBreak), 'd. MMM', { locale: de })}</span>}
          </div>
          <div className="onboarding-footer onboarding-preview-actions">
            <button type="button" className="button button-secondary full-width onboarding-next" onClick={() => setPreviewOpen(false)}>Anpassen</button>
            <button type="button" className="button button-primary full-width onboarding-next" onClick={() => { setPreviewOpen(false); setStep(4) }}>Stimmt</button>
          </div>
        </div>
      ) : (
        <div className="onboarding-question">
          {step === 1 && <>
            <div className="onboarding-logo"><Droplets size={28} /></div>
            <h1>Wie heisst du?</h1>
            <p>Damit sich die App persönlicher anfühlt.</p>
            <label className="onboarding-label">Dein Name<input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Name" /></label>
          </>}

          {step === 2 && <>
            <h1>Welche Verhütung nutzt du?</h1>
            <p>Wähle deine aktuelle Methode.</p>
            <div className="onboarding-method-grid">
              {contraceptionTemplates.map((item) => (
                <button type="button" key={item.method_type} className={`onboarding-method${template?.method_type === item.method_type ? ' selected' : ''}`} onClick={() => setTemplate(item)}>
                  <Shield size={20} /><strong>{item.name}</strong>
                  {(item.method_type === 'patch' || item.method_type === 'ring') && <small>3 Wochen + Pause</small>}
                </button>
              ))}
            </div>
          </>}

          {step === 3 && <>
            <h1>{isCyclical ? 'Läuft dein Rhythmus bereits?' : 'Wann hast du begonnen?'}</h1>
            {isCyclical ? (
              <>
                <div className="onboarding-choice-row">
                  <button type="button" className={`onboarding-choice${rhythmMode === 'today' ? ' selected' : ''}`} onClick={() => { setRhythmMode('today'); setStartDate(today) }}>Ich fange heute an</button>
                  <button type="button" className={`onboarding-choice${rhythmMode === 'running' ? ' selected' : ''}`} onClick={() => setRhythmMode('running')}>Läuft schon</button>
                </div>
                {rhythmMode === 'running' && <>
                  {template?.method_type === 'patch' && <label className="onboarding-label">Welches Pflaster trägst du?
                    <select value={phase === 'break' ? 'break' : String(unitNumber)} onChange={(event) => { setPhase(event.target.value === 'break' ? 'break' : 'active'); if (event.target.value !== 'break') setUnitNumber(Number(event.target.value)) }}>
                      <option value="1">Pflaster 1</option><option value="2">Pflaster 2</option><option value="3">Pflaster 3</option><option value="break">Pausenwoche</option>
                    </select>
                  </label>}
                  {template?.method_type === 'ring' && <label className="onboarding-label">Was ist gerade der Fall?
                    <select value={phase} onChange={(event) => setPhase(event.target.value as 'active' | 'break')}><option value="active">Ring drin</option><option value="break">Pause</option></select>
                  </label>}
                  {template?.method_type === 'pill_21_7' && <>
                    <label className="onboarding-label">Was nimmst du heute?
                      <select value={phase === 'break' ? 'break' : 'active'} onChange={(event) => setPhase(event.target.value as 'active' | 'break')}><option value="active">Pille</option><option value="break">Pausentag</option></select>
                    </label>
                    {phase === 'active' ? <label className="onboarding-label">Pillennummer
                      <select value={unitNumber} onChange={(event) => setUnitNumber(Number(event.target.value))}>{Array.from({ length: 21 }, (_, index) => <option value={index + 1} key={index}>Pille {index + 1}</option>)}</select>
                    </label> : <label className="onboarding-label">Pausentag
                      <select value={breakDay} onChange={(event) => setBreakDay(Number(event.target.value))}>{Array.from({ length: 7 }, (_, index) => <option value={index + 1} key={index}>Pausentag {index + 1}</option>)}</select>
                    </label>}
                  </>}
                  {template?.method_type !== 'pill_21_7' && <label className="onboarding-label">{template?.method_type === 'patch' ? 'Seit wann trägst du es / läuft die Pause?' : phase === 'break' ? 'Pause seit' : 'Ring drin seit'}
                    <input type="date" value={anchorDate} max={today} onChange={(event) => setAnchorDate(event.target.value)} />
                  </label>}
                </>}
              </>
            ) : (
              <>
                <p>{template?.name}</p>
                <label className="onboarding-label">Startdatum<input type="date" value={anchorDate} max={today} onChange={(event) => setAnchorDate(event.target.value)} /></label>
              </>
            )}
          </>}

          {step === 4 && <>
            <h1>Wann hat deine letzte Periode begonnen?</h1>
            <p>Das hilft bei deiner persönlichen Prognose.</p>
            {!periodUnknown && <label className="onboarding-label">Beginn der letzten Periode<input type="date" value={periodStart} max={today} onChange={(event) => setPeriodStart(event.target.value)} /></label>}
            <label className="onboarding-checkbox"><input type="checkbox" checked={periodUnknown} onChange={(event) => setPeriodUnknown(event.target.checked)} /> Weiss ich nicht</label>
            <div className="onboarding-stepper"><span>Wie lange dauert sie meistens?</span><div><button type="button" aria-label="Kürzer" disabled={periodLength <= 1} onClick={() => setPeriodLength((value) => Math.max(1, value - 1))}>−</button><strong>{periodLength} Tage</strong><button type="button" aria-label="Länger" disabled={periodLength >= 15} onClick={() => setPeriodLength((value) => Math.min(15, value + 1))}>+</button></div></div>
          </>}

          {step === 5 && <>
            <h1>Erinnerung um</h1>
            <p>Du kannst die Uhrzeit später ändern.</p>
            <label className="onboarding-label">Uhrzeit<input type="time" value={reminderTime} onChange={(event) => setReminderTime(event.target.value)} /></label>
          </>}

          {step === 6 && <>
            <h1>Möchtest du deinen Partner einladen?</h1>
            <p>Du kannst später auswählen, welche Daten geteilt werden.</p>
            {!inviteLink ? (
              <button type="button" className="button button-secondary full-width onboarding-invite" disabled={inviteBusy} onClick={() => { void createInvite() }}>
                {inviteBusy ? 'Erstellt …' : 'Einladung erstellen'}
              </button>
            ) : (
              <div className="onboarding-invite-card">
                <p>Link ist 7 Tage gültig.</p><code>{inviteLink}</code>
                <div className="onboarding-invite-actions">
                  <button type="button" onClick={() => { void shareInvite() }}>Teilen</button>
                  <a href={`https://wa.me/?text=${encodeURIComponent(`Ich möchte meinen Zyklus mit dir teilen: ${inviteLink}`)}`} target="_blank" rel="noreferrer">WhatsApp</a>
                  <button type="button" onClick={() => { void copyInvite() }}><Copy size={15} /> Kopieren</button>
                </div>
              </div>
            )}
          </>}

          {inlineError && <p className="onboarding-error" role="alert">{inlineError}</p>}
          <div className="onboarding-footer">
            {step === 6 && <button type="button" className="onboarding-later" onClick={() => setReady(true)}>Später</button>}
            <button type="button" className="button button-primary full-width onboarding-next" disabled={
              busy || (step === 1 && !name.trim()) || (step === 2 && !template)
              || (step === 3 && (!template || (isCyclical && !rhythmMode)))
            } onClick={continueStep}>
              {step === 6 ? 'Weiter' : 'Weiter'} <ChevronRight size={18} />
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
