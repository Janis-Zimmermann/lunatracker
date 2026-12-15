export type Profile = {
  user_id: string
  email: string | null
  full_name: string | null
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

export type ContraceptionMethod = {
  id: string
  user_id: string
  name: string
  unit_days: number | null
  units: number | null
  break_days: number | null
  start_date: string
  is_hormonal: boolean
  is_active: boolean
  created_at?: string
}

export type ContraceptionEvent = {
  id: string
  user_id: string
  method_id: string
  event_date: string
  event_type: 'taken' | 'missed' | 'changed' | 'note'
  note: string | null
  created_at?: string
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
    }
    Views: Record<string, never>
    Functions: { delete_my_account: { Args: Record<string, never>; Returns: undefined } }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
