export type Profile = {
  user_id: string
  email: string | null
  full_name: string | null
  display_name?: string | null
  onboarding_completed: boolean
  role: 'owner' | 'partner'
  avg_period_length: number
  created_at?: string
}

export type Period = {
  id: string
  user_id: string
  start_date: string
  end_date: string | null
  created_at?: string
}

export type DailyLog = {
  id: string
  user_id: string
  log_date: string
  flow: 'leicht' | 'mittel' | 'stark' | null
  pain_level: number
  mood: string | null
  symptoms: string[]
  note: string | null
  created_at?: string
}

export type ContraceptionMethodType =
  | 'pill_21_7'
  | 'pill_continuous'
  | 'patch'
  | 'ring'
  | 'injection'
  | 'implant'
  | 'hormonal_iud'
  | 'copper_iud'
  | 'none'

export type ContraceptionMethod = {
  id: string
  user_id: string
  method_type: ContraceptionMethodType
  name: string
  start_date: string
  unit_days: number | null
  units_per_cycle: number | null
  break_days: number | null
  reminder_time: string | null
  is_hormonal: boolean
  is_active: boolean
}

export type ContraceptionEventType = 'taken' | 'changed' | 'missed' | 'note'

export type ContraceptionEvent = {
  id: string
  user_id: string
  method_id: string
  event_date: string
  event_type: ContraceptionEventType
  occurred_at: string | null
  notes: string | null
}

export type PushSubscription = {
  id: string
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
  created_at: string
}

export type PartnerLink = {
  id: string
  owner_id: string
  partner_id: string | null
  invite_code: string
  status: 'pending' | 'active'
  share_cycle: boolean
  share_logs: boolean
  share_contraception: boolean
  created_at: string
  accepted_at: string | null
}

export type PartnerInvitePreview = {
  owner_name: string
  expires_at: string
}

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

type Table<Row, Insert, Update> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}

export type Database = {
  public: {
    Tables: {
      profiles: Table<Profile, Partial<Profile> & { user_id: string }, Partial<Profile>>
      periods: Table<Period, Omit<Period, 'id'> & { id?: string }, Partial<Period>>
      daily_logs: Table<DailyLog, Omit<DailyLog, 'id'> & { id?: string }, Partial<DailyLog>>
      contraception_methods: Table<ContraceptionMethod, Omit<ContraceptionMethod, 'id'> & { id?: string }, Partial<ContraceptionMethod>>
      contraception_events: Table<ContraceptionEvent, Omit<ContraceptionEvent, 'id'> & { id?: string }, Partial<ContraceptionEvent>>
      push_subscriptions: Table<PushSubscription, Omit<PushSubscription, 'id' | 'created_at'> & { id?: string; created_at?: string }, Partial<PushSubscription>>
      partner_links: Table<PartnerLink, Partial<PartnerLink>, Partial<PartnerLink>>
    }
    Views: Record<string, never>
    Functions: {
      delete_my_account: { Args: Record<string, never>; Returns: undefined }
      accept_partner_invite: { Args: { p_code: string }; Returns: string }
      get_partner_invite: { Args: { p_code: string }; Returns: PartnerInvitePreview[] }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
