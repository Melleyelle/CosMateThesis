import { createClient } from '@/utils/client'
import { addDays, todayISO } from '@/utils/dateUtils'

// งานอีเวนต์คอสเพลย์ (ตาราง events · Step 19) — แอดมินเพิ่มเท่านั้น
// ใช้ชุดเดียวกันทั้ง ปฏิทินจองชุด · section หน้าหลัก · หน้า /events

// ---------- ประเภทงาน (Step 38) ----------
// แอดมินตั้งชื่อ/ความหมายเอง แล้วเลือกสีจากชุดสีอีเวนต์ด้านล่าง
// สีอีเวนต์เป็นคนละชุดกับสีของชุด (COLOR_OPTIONS) และแสดงคนละรูปร่าง:
//   ประเภทงาน = ป้ายสี่เหลี่ยมมุม 6px มีชื่อประเภทเขียนกำกับเสมอ · สีของชุด = จุดวงกลมสีจริง ไม่มีข้อความ

export type EventColor = 'sky' | 'teal' | 'lime' | 'amber' | 'coral' | 'lilac' | 'slate'

// พื้นอ่อน + ตัวอักษรเข้ม (contrast ≥ 6.6:1) · mark = สีเข้มใช้กับขีดบนปฏิทิน · ไม่มีชมพูเพื่อไม่แย่งความหมาย "ปุ่มหลัก"
export const EVENT_COLORS: Record<EventColor, { tag: string; bg: string; mark: string; label: string }> = {
  sky: { tag: 'bg-[#D6ECFB] text-[#0E4E7E]', bg: 'bg-[#D6ECFB]', mark: 'bg-[#0E4E7E]', label: 'ฟ้า' },
  teal: { tag: 'bg-[#D3F2EC] text-[#0B5B4E]', bg: 'bg-[#D3F2EC]', mark: 'bg-[#0B5B4E]', label: 'เขียวน้ำทะเล' },
  lime: { tag: 'bg-[#E6F5C9] text-[#3D5A0C]', bg: 'bg-[#E6F5C9]', mark: 'bg-[#3D5A0C]', label: 'เขียวมะนาว' },
  amber: { tag: 'bg-[#FFEFC2] text-[#6B4A00]', bg: 'bg-[#FFEFC2]', mark: 'bg-[#6B4A00]', label: 'เหลืองอำพัน' },
  coral: { tag: 'bg-[#FFDCD0] text-[#8A2E12]', bg: 'bg-[#FFDCD0]', mark: 'bg-[#8A2E12]', label: 'ส้มปะการัง' },
  lilac: { tag: 'bg-[#E8E2FB] text-[#47309E]', bg: 'bg-[#E8E2FB]', mark: 'bg-[#47309E]', label: 'ม่วงอ่อน' },
  slate: { tag: 'bg-[#E4E7EB] text-[#2F3A48]', bg: 'bg-[#E4E7EB]', mark: 'bg-[#2F3A48]', label: 'เทา' },
}
export const EVENT_COLOR_KEYS = Object.keys(EVENT_COLORS) as EventColor[]

export type EventType = {
  id: string
  name: string
  description: string | null
  color: EventColor
}

// งานที่ไม่ได้ระบุประเภทใช้สีเทา (ไม่มีป้ายชื่อ)
export const eventColorOf = (type: EventType | null) => EVENT_COLORS[type?.color ?? 'slate'] ?? EVENT_COLORS.slate

// รูปแบบที่ปฏิทินจองชุดใช้
export type CalendarEvent = {
  id: string
  name: string
  startDate: string // 'YYYY-MM-DD'
  endDate: string // วันสุดท้ายของงาน (งานวันเดียว = startDate)
  location: string
  type: EventType | null
}

export type CosEvent = CalendarEvent & {
  description: string | null
  coverImageUrl: string | null
  mapUrl: string | null
  officialUrl: string | null
  interestCount: number
  isPublished: boolean
}

export const EVENT_TYPE_COLUMNS = 'id, name, description, color'

export const EVENT_COLUMNS = `id, name, start_date, end_date, location, description, cover_image_url, map_url, official_url, event_type_id, is_published, interest_count, event_types (${EVENT_TYPE_COLUMNS})`

export type EventTypeRow = { id: string; name: string; description: string | null; color: EventColor }

export function mapEventType(r: EventTypeRow): EventType {
  return { id: r.id, name: r.name, description: r.description, color: r.color in EVENT_COLORS ? r.color : 'slate' }
}

// รายการประเภทงานทั้งหมด (ทุกคนอ่านได้) — เรียงตามลำดับที่แอดมินตั้ง
export async function fetchEventTypes(): Promise<{ data: EventType[]; error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { data: [], error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { data, error } = await supabase
    .from('event_types')
    .select(EVENT_TYPE_COLUMNS)
    .order('sort_order')
    .order('created_at')
  if (error) return { data: [], error: error.message }
  return { data: (data as EventTypeRow[]).map(mapEventType), error: null }
}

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
  event_type_id: string | null
  is_published: boolean
  interest_count: number
  // ฝังมากับ select: FK many-to-one ได้ object เดียว (ไม่มี type ที่ generate จาก DB จึง infer เป็น array ได้ด้วย)
  event_types: EventTypeRow | EventTypeRow[] | null
}

function embeddedType(t: EventRow['event_types']): EventType | null {
  const row = Array.isArray(t) ? t[0] : t
  return row ? mapEventType(row) : null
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
    type: embeddedType(r.event_types),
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
  EVENT_NOT_STARTED: 'โพสต์ได้ตั้งแต่วันเริ่มงาน',
  EVENT_NOT_ENDED: 'โพสต์ได้หลังงานจบแล้ว', // Step 35 เดิม เผื่อฐานข้อมูลยังไม่ได้รัน Step 54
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
