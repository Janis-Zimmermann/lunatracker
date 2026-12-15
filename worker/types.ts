import type { ContraceptionMethod } from '../src/lib/types'

export type WorkerEnvironment = {
  ASSETS: { fetch(request: Request): Promise<Response> }
  VAPID_PUBLIC_KEY: string
  VAPID_PRIVATE_KEY: string
  VAPID_SUBJECT: string
  SUPABASE_URL: string
  SUPABASE_SECRET_KEY: string
}

export type StoredPushSubscription = {
  id: string
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
}

export type ActiveContraceptionMethod = ContraceptionMethod

export type DailyEvent = { id: string; user_id: string; method_id: string; event_type: 'taken' | 'changed' }

export type NotificationLog = {
  id: string
  user_id: string
  method_id: string
  event_date: string
  notification_type: 'reminder' | 'followup'
  sent_at: string
}
