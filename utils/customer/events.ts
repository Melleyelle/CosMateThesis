import { createClient } from '@/utils/client'
import { addDays, todayISO } from '@/utils/dateUtils'

// งานอีเวนต์คอสเพลย์ (ตาราง events · Step 19) — แอดมินเพิ่มเท่านั้น
// ใช้ชุดเดียวกันทั้ง ปฏิทินจองชุด · section หน้าหลัก · หน้า /events

export type EventTone = 'pink' | 'purple' | 'yellow'

// รูปแบบที่ปฏิทินจองชุดใช้อยู่เดิม — คงชื่อฟิลด์ไว้ BookingCalendar ไม่ต้องแก้
export type CalendarEvent = {
  id: string
  name: string
  startDate: string // 'YYYY-MM-DD'
  endDate: string // วันสุดท้ายของงาน (งานวันเดียว = startDate)
  location: string
  tone: EventTone
}

export type CosEvent = CalendarEvent & {
  description: string | null
  coverImageUrl: string | null
  mapUrl: string | null
  officialUrl: string | null
  interestCount: number
  isPublished: boolean
}

export const EVENT_TONE: Record<EventTone, { dot: string; chip: string; bg: string; label: string }> = {
  pink: { dot: 'bg-[#E5457F]', chip: 'bg-[#FDE3EE] text-[#B8285D]', bg: 'bg-[#FDE3EE]', label: 'ชมพู' },
  purple: { dot: 'bg-[#8B6FD6]', chip: 'bg-[#EDE6FA] text-[#5B3FA8]', bg: 'bg-[#EDE6FA]', label: 'ม่วง' },
  yellow: { dot: 'bg-[#E5A900]', chip: 'bg-[#FFF3B0] text-[#7A5A00]', bg: 'bg-[#FFF3B0]', label: 'เหลือง' },
}

export const EVENT_COLUMNS =
  'id, name, start_date, end_date, location, description, cover_image_url, map_url, official_url, tone, is_published, interest_count'

export type EventRow = {
  id: string
  name: string
  start_date: string
  end_date: string
  location: string
  description: string | null
  cover_image_url: string | null
  map_url: string | null
  official_url: string | null
  tone: EventTone
  is_published: boolean
  interest_count: number
}

export function mapEvent(r: EventRow): CosEvent {
  return {
    id: r.id,
    name: r.name,
    startDate: r.start_date,
    endDate: r.end_date,
    location: r.location,
    description: r.description,
    coverImageUrl: r.cover_image_url,
    mapUrl: r.map_url,
    officialUrl: r.official_url,
    tone: r.tone,
    isPublished: r.is_published,
    interestCount: r.interest_count,
  }
}

// งานจบแล้ว = วันสุดท้ายของงานผ่านไปแล้ว (วันสุดท้ายยังนับว่า "กำลังจะมาถึง/กำลังจัด")
export function isEventPast(ev: Pick<CalendarEvent, 'endDate'>, today = todayISO()): boolean {
  return ev.endDate < today
}

export function isEventOngoing(ev: Pick<CalendarEvent, 'startDate' | 'endDate'>, today = todayISO()): boolean {
  return ev.startDate <= today && today <= ev.endDate
}

// ---------- อ่านงาน ----------

// ทุกงานที่เผยแพร่ (RLS กรองฉบับร่างออกให้แล้ว แต่แอดมินจะเห็นด้วย จึงกรองซ้ำ)
export async function fetchEvents(): Promise<{ events: CosEvent[]; error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { events: [], error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { data, error } = await supabase
    .from('events')
    .select(EVENT_COLUMNS)
    .eq('is_published', true)
    .order('start_date', { ascending: true })
  if (error) return { events: [], error: error.message }
  return { events: (data as EventRow[]).map(mapEvent), error: null }
}

export async function fetchEvent(id: string): Promise<{ event: CosEvent | null; error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { event: null, error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { data, error } = await supabase.from('events').select(EVENT_COLUMNS).eq('id', id).maybeSingle()
  if (error) return { event: null, error: error.message }
  return { event: data ? mapEvent(data as EventRow) : null, error: null }
}

// ---------- ปุ่มสนใจ ----------

// งานที่ผู้ใช้คนนี้กดสนใจไว้ (ใช้แค่แสดงสถานะปุ่ม ไม่ได้แสดงเป็นรายการในหน้าบัญชี)
export async function fetchMyInterests(userId: string | null): Promise<Set<string>> {
  const supabase = createClient()
  if (!supabase || !userId) return new Set()
  const { data } = await supabase.from('event_interests').select('event_id').eq('user_id', userId)
  return new Set((data ?? []).map((r: { event_id: string }) => r.event_id))
}

export async function toggleEventInterest(
  eventId: string,
): Promise<{ interested: boolean; count: number } | { error: string }> {
  const supabase = createClient()
  if (!supabase) return { error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { data, error } = await supabase.rpc('toggle_event_interest', { p_event_id: eventId })
  if (error) return { error: eventErrorMessage(error.message) }
  const row = (Array.isArray(data) ? data[0] : data) as { interested: boolean; interest_count: number }
  return { interested: row.interested, count: row.interest_count }
}

// ---------- รูปงานที่ผ่านมา ----------

const BUCKET = 'event-images'

export function eventImageUrl(path: string): string {
  const supabase = createClient()
  return supabase ? supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : ''
}

// ---------- ข้อความ error ----------

const ERROR_TEXT: Record<string, string> = {
  NOT_AUTHENTICATED: 'กรุณาเข้าสู่ระบบก่อน',
  EVENT_NOT_FOUND: 'ไม่พบงานนี้ หรืองานถูกซ่อนแล้ว',
  EVENT_ENDED: 'งานนี้จบไปแล้ว กดสนใจไม่ได้',
  EVENT_NOT_ENDED: 'โพสต์ได้หลังงานจบแล้ว',
}

export function eventErrorMessage(raw: string): string {
  const code = Object.keys(ERROR_TEXT).find((k) => raw.includes(k))
  return code ? ERROR_TEXT[code] : raw
}

// ---------- ปฏิทิน ----------

// รวมงานตามวัน เพื่อให้ปฏิทินเช็กได้เร็วว่าวันไหนมีงาน
export function eventsByDate(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const map = new Map<string, CalendarEvent[]>()
  for (const ev of events) {
    for (let d = ev.startDate; d <= ev.endDate; d = addDays(d, 1)) {
      map.set(d, [...(map.get(d) ?? []), ev])
    }
  }
  return map
}
