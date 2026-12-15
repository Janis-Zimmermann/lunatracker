import { useEffect, useState } from 'react'
import { Bell, Check, Smartphone } from 'lucide-react'
import { supabase } from '../lib/supabase'

type Props = { userId: string }

export default function PushReminderSettings({ userId }: Props) {
  const [busy, setBusy] = useState(false)
  const [enabled, setEnabled] = useState(false)
  const [message, setMessage] = useState('')
  const [isIOS, setIsIOS] = useState(false)
  const [isStandalone, setIsStandalone] = useState(false)

  useEffect(() => {
    const appleDevice = /iPad|iPhone|iPod/.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true
    setIsIOS(appleDevice)
    setIsStandalone(standalone)
  }, [])

  useEffect(() => {
    if (!supabase || !('serviceWorker' in navigator) || !('PushManager' in window)) return
    let active = true
    async function checkSubscription() {
      try {
        const registration = await navigator.serviceWorker.getRegistration('/')
        const subscription = await registration?.pushManager.getSubscription()
        if (!subscription || !supabase) return
        const result = await supabase.from('push_subscriptions').select('id')
          .eq('user_id', userId)
          .eq('endpoint', subscription.endpoint)
          .maybeSingle()
        if (!active) return
        if (result.error) setMessage(`Erinnerungsstatus konnte nicht geprüft werden: ${result.error.message}`)
        else setEnabled(Boolean(result.data))
      } catch (error) {
        if (active) setMessage(`Erinnerungsstatus konnte nicht geprüft werden: ${errorMessage(error)}`)
      }
    }
    void checkSubscription()
    return () => { active = false }
  }, [userId])

  async function enableReminders() {
    if (!supabase || busy) return
    setMessage('')

    if (isIOS && !isStandalone) {
      setMessage('Öffne ZyklusTracker auf dem iPhone über „Zum Home-Bildschirm“, um Web-Push zu aktivieren (iOS 16.4 oder neuer).')
      return
    }
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setMessage('Push-Erinnerungen werden von diesem Browser nicht unterstützt.')
      return
    }

    setBusy(true)
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setMessage(permission === 'denied'
          ? 'Mitteilungen sind im Browser blockiert. Ändere die Berechtigung in den Geräteeinstellungen.'
          : 'Mitteilungen wurden nicht erlaubt.')
        return
      }

      const registration = await navigator.serviceWorker.register('/push-sw.js')
      await navigator.serviceWorker.ready
      const keyResponse = await fetch('/api/vapid-public-key')
      if (!keyResponse.ok) throw new Error('VAPID-Schlüssel konnten nicht vom Worker geladen werden.')
      const keyData: unknown = await keyResponse.json()
      if (!isVapidKeyResponse(keyData)) throw new Error('Der Worker hat keinen gültigen öffentlichen VAPID-Schlüssel geliefert.')

      const subscription = await registration.pushManager.getSubscription()
        ?? await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeBase64Url(keyData.publicKey),
        })
      const p256dh = subscription.getKey('p256dh')
      const auth = subscription.getKey('auth')
      if (!p256dh || !auth) throw new Error('Der Browser hat keine gültigen Push-Schlüssel bereitgestellt.')

      const existing = await supabase.from('push_subscriptions').select('id')
        .eq('user_id', userId)
        .eq('endpoint', subscription.endpoint)
        .maybeSingle()
      if (existing.error) throw new Error(`Bestehendes Gerät konnte nicht geprüft werden: ${existing.error.message}`)
      if (existing.data) {
        const removed = await supabase.from('push_subscriptions').delete()
          .eq('user_id', userId)
          .eq('id', existing.data.id)
        if (removed.error) throw new Error(`Alte Push-Schlüssel konnten nicht aktualisiert werden: ${removed.error.message}`)
      }

      const saved = await supabase.from('push_subscriptions').insert({
        user_id: userId,
        endpoint: subscription.endpoint,
        p256dh: encodeBase64Url(new Uint8Array(p256dh)),
        auth: encodeBase64Url(new Uint8Array(auth)),
      })
      if (saved.error) throw new Error(`Push-Gerät konnte nicht gespeichert werden: ${saved.error.message}`)

      setEnabled(true)
      setMessage('Erinnerungen sind aktiviert.')
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="push-settings">
      <div className="section-title"><Bell size={19} /><div><h2>Erinnerungen</h2><p>Push-Hinweise für geplante Aktionen.</p></div></div>
      <button type="button" className={enabled ? 'button push-enable-button enabled' : 'button push-enable-button'} onClick={enableReminders} disabled={busy || enabled}>
        {enabled ? <Check size={18} /> : <Bell size={18} />}
        {busy ? 'Wird aktiviert …' : enabled ? 'Erinnerungen aktiviert' : 'Erinnerungen aktivieren'}
      </button>
      {isIOS && !isStandalone && <p className="push-install-hint"><Smartphone size={16} /> Auf dem iPhone zuerst „Teilen“ → „Zum Home-Bildschirm“ wählen und ZyklusTracker von dort öffnen.</p>}
      {message && <p className={enabled ? 'push-message success' : 'push-message'} role="status">{message}</p>}
    </div>
  )
}

function decodeBase64Url(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4)
  const decoded = window.atob(base64)
  const buffer = new ArrayBuffer(decoded.length)
  const bytes = new Uint8Array(buffer)
  for (let index = 0; index < decoded.length; index += 1) bytes[index] = decoded.charCodeAt(index)
  return buffer
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = ''
  bytes.forEach((byte) => { binary += String.fromCharCode(byte) })
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function isVapidKeyResponse(value: unknown): value is { publicKey: string } {
  return typeof value === 'object'
    && value !== null
    && 'publicKey' in value
    && typeof value.publicKey === 'string'
    && value.publicKey.length > 0
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unbekannter Fehler beim Aktivieren der Push-Erinnerungen.'
}
