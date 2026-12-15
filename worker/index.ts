import { getActionPrompt, getDayInfo } from '../src/lib/contraceptionSchedule'
import { sendWebPush } from './webPush'
import type {
  ActiveContraceptionMethod, DailyEvent, NotificationLog, StoredPushSubscription, WorkerEnvironment,
} from './types'

type ScheduledController = { scheduledTime: number; cron: string }
type ExecutionContext = { waitUntil(promise: Promise<unknown>): void }

const pageSize = 1000

export default {
  async fetch(request: Request, env: WorkerEnvironment): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/api/vapid-public-key' && request.method === 'GET') {
      if (!env.VAPID_PUBLIC_KEY) return Response.json({ error: 'Push ist nicht konfiguriert.' }, { status: 503 })
      return Response.json(
        { publicKey: env.VAPID_PUBLIC_KEY },
        { headers: { 'Cache-Control': 'public, max-age=3600' } },
      )
    }
    return env.ASSETS.fetch(request)
  },

  scheduled(_controller: ScheduledController, env: WorkerEnvironment, context: ExecutionContext): void {
    context.waitUntil(sendDueReminders(env))
  },
}

export async function sendDueReminders(env: WorkerEnvironment, now = new Date()): Promise<void> {
  const { date, minutes } = zurichClock(now)
  const methods = await getRows<ActiveContraceptionMethod>(env, 'contraception_methods', {
    select: 'id,user_id,method_type,name,start_date,unit_days,units_per_cycle,break_days,reminder_time,is_active,is_hormonal',
    is_active: 'eq.true',
  })
  const actionable = methods.flatMap((method) => {
    const info = getDayInfo(method, date)
    return info.action ? [{ method, message: getActionPrompt(method, info).replace(/^Heute\s+/, '') }] : []
  })
  if (!actionable.length) return

  const dailyEvents = await getRows<DailyEvent>(env, 'contraception_events', {
    select: 'id,user_id,method_id,event_type',
    event_date: `eq.${date}`,
    event_type: 'in.(taken,changed)',
  })
  const eventKeys = new Set(dailyEvents.map((event) => `${event.user_id}:${event.method_id}`))

  for (const { method, message } of actionable) {
    if (eventKeys.has(`${method.user_id}:${method.id}`)) continue
    try {
      await notifyIfDue(env, method, date, minutes, now, message)
    } catch (error) {
      console.error(`Push reminder failed for method ${method.id}:`, error)
    }
  }
}

async function notifyIfDue(
  env: WorkerEnvironment,
  method: ActiveContraceptionMethod,
  date: string,
  currentMinutes: number,
  now: Date,
  message: string,
): Promise<void> {
  const logs = await getRows<NotificationLog>(env, 'push_notification_log', {
    select: 'id,user_id,method_id,event_date,notification_type,sent_at',
    user_id: `eq.${method.user_id}`,
    method_id: `eq.${method.id}`,
    event_date: `eq.${date}`,
  })
  const reminderSent = logs.some((log) => log.notification_type === 'reminder')
  const followupSent = logs.some((log) => log.notification_type === 'followup')
  const reminderMinutes = parseReminderTime(method.reminder_time)
  let notificationType: NotificationLog['notification_type']
  if (!reminderSent && currentMinutes >= reminderMinutes) {
    notificationType = 'reminder'
  } else if (reminderSent && !followupSent) {
    const firstReminder = logs.find((log) => log.notification_type === 'reminder')
    if (!firstReminder || now.getTime() - Date.parse(firstReminder.sent_at) < 2 * 60 * 60 * 1000) return
    notificationType = 'followup'
  } else return

  const subscriptions = await getRows<StoredPushSubscription>(env, 'push_subscriptions', {
    select: 'id,user_id,endpoint,p256dh,auth',
    user_id: `eq.${method.user_id}`,
  })
  if (!subscriptions.length) return

  const reserved = await reserveNotification(env, method, date, notificationType, now)
  if (!reserved) return

  const payload = JSON.stringify({
    title: `Heute: ${message}`,
    body: notificationType === 'followup' ? 'Die geplante Aktion ist noch offen.' : 'Tippe, um ZyklusTracker zu öffnen.',
    url: '/',
  })
  for (const subscription of subscriptions) {
    try {
      const response = await sendWebPush(subscription, payload, env)
      if (response.status === 404 || response.status === 410) {
        await deleteExpiredSubscription(env, subscription)
      } else if (!response.ok) {
        console.error(`Push service returned ${response.status} for subscription ${subscription.id}.`)
      }
    } catch (error) {
      console.error(`Could not send push to subscription ${subscription.id}:`, error)
    }
  }
}

async function reserveNotification(
  env: WorkerEnvironment,
  method: ActiveContraceptionMethod,
  date: string,
  notificationType: NotificationLog['notification_type'],
  now: Date,
): Promise<boolean> {
  const response = await supabaseFetch(env, 'push_notification_log', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      user_id: method.user_id,
      method_id: method.id,
      event_date: date,
      notification_type: notificationType,
      sent_at: now.toISOString(),
    }),
  })
  if (response.status === 409) return false
  if (!response.ok) throw new Error(`Could not reserve push notification (${response.status}): ${await response.text()}`)
  return true
}

async function deleteExpiredSubscription(env: WorkerEnvironment, subscription: StoredPushSubscription): Promise<void> {
  const params = new URLSearchParams({ id: `eq.${subscription.id}` })
  const response = await supabaseFetch(env, `push_subscriptions?${params.toString()}`, { method: 'DELETE' })
  if (!response.ok) console.error(`Could not delete expired push subscription ${subscription.id}: ${response.status}`)
}

async function getRows<T>(env: WorkerEnvironment, table: string, filters: Record<string, string>): Promise<T[]> {
  const params = new URLSearchParams(filters)
  const rows: T[] = []
  for (let offset = 0; ; offset += pageSize) {
    const response = await supabaseFetch(env, `${table}?${params.toString()}`, {
      headers: { Range: `${offset}-${offset + pageSize - 1}` },
    })
    if (!response.ok) throw new Error(`Supabase ${table} query failed (${response.status}): ${await response.text()}`)
    const page = await response.json() as T[]
    rows.push(...page)
    if (page.length < pageSize) return rows
  }
}

async function supabaseFetch(env: WorkerEnvironment, path: string, init: RequestInit = {}): Promise<Response> {
  const baseUrl = env.SUPABASE_URL.replace(/\/+$/, '')
  if (!baseUrl || !env.SUPABASE_SECRET_KEY) throw new Error('Supabase Worker secrets are not configured.')
  return fetch(`${baseUrl}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: env.SUPABASE_SECRET_KEY,
      Authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  })
}

function zurichClock(date: Date): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Zurich',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    minutes: Number(values.hour) * 60 + Number(values.minute),
  }
}

function parseReminderTime(value: string | null): number {
  if (!value) return 20 * 60
  const match = /^(\d{2}):(\d{2})/.exec(value)
  if (!match) return 20 * 60
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return 20 * 60
  return hours * 60 + minutes
}
