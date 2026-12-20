'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { CaretLeftIcon, CaretRightIcon, MapPinIcon } from '@phosphor-icons/react'
import { addDays, formatThaiDateWithWeekday, todayISO, toISODate } from '@/utils/dateUtils'
import { eventColorOf, eventsByDate, type CalendarEvent, type EventType } from '@/utils/customer/events'
import EventTypeTag from '@/app/components/customer/events/EventTypeTag'

type Timeline = { receiveDate: string; returnBy: string; lateFrom: string }

interface BookingCalendarProps {
  /** วันที่ใช้เป็นวันใส่ไม่ได้ สำหรับจำนวนวันเช่าที่เลือกอยู่ (get_unavailable_start_dates) */
  unavailable: Set<string>
  /** วันที่ชุดไซส์นี้ถูกจองอยู่จริง ไม่ขึ้นกับจำนวนวันที่เลือก (get_occupied_dates) */
  occupied: Set<string>
  selected: string | null
  onSelect: (date: string) => void
  daysAhead: number
  loading: boolean
  /** จำนวนวันเช่าที่เลือก — วันใส่ที่ทำให้วันคืนเลยช่วงเปิดจองจะเลือกไม่ได้ */
  rentalDays: number
  // คำนวณวันรับ/วันคืนจากวันใช้งาน
  getTimeline: (useDate: string) => Timeline
  events?: CalendarEvent[]
  /** วันใส่ที่เร็วที่สุดนับจากวันนี้ = greatest(min_lead_days, buffer_days_before) — กันพลาดฝั่งเว็บ RPC ส่งมาอยู่แล้ว */
  minStartOffset?: number
  /** วันที่ถูกจองของทุกไซส์ในชุดนี้ (เรียงไซส์แล้ว) — ใช้บอกใต้วันที่ว่าไซส์ไหนถูกจองวันนั้น */
  sizeBookings?: SizeBooking[]
  /** รับเองที่ร้าน — วันรับชุด = วันใส่ เปลี่ยนแค่ถ้อยคำ */
  pickup?: boolean
}

export type SizeBooking = {
  size: string
  occupied: Set<string>
}

// ป้ายไซส์ใต้วันที่: ช่องแคบบนมือถือ จึงแสดงสูงสุด 2 ไซส์ ที่เหลือเป็น +n (ชื่อเต็มอยู่ใน aria-label/title)
function sizesCaption(sizes: string[]) {
  return sizes.length <= 2 ? sizes.join('·') : `${sizes.slice(0, 2).join('·')}+${sizes.length - 2}`
}

const WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.']
// แถบงานใต้วันที่แสดงได้สูงสุดเท่านี้ต่อวัน (ที่เหลือบอกเป็น +n มุมขวาบน)
const MAX_EVENT_BARS = 2

function shiftMonth(month: string, amount: number): string {
  const [year, monthNumber] = month.split('-').map(Number)
  const shifted = new Date(year, monthNumber - 1 + amount, 1)
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, '0')}`
}

const navButtonClass =
  'focus-ring flex h-11 w-11 items-center justify-center rounded-full text-ink transition hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent'

// ปฏิทินเลือกวันใส่ชุด — สีตาม design system: ชมพู = ช่วงเช่าที่เลือก · งานอีเวนต์ = สีที่แอดมินเลือกให้งานนั้น (จุดเล็ก ไม่ปนกับช่วงเช่า)
export default function BookingCalendar({
  unavailable,
  occupied,
  selected,
  onSelect,
  daysAhead,
  loading,
  rentalDays,
  getTimeline,
  events = [],
  minStartOffset = 0,
  sizeBookings = [],
  pickup = false,
}: BookingCalendarProps) {
  const today = todayISO()
  const firstBookable = addDays(today, minStartOffset)
  const lastDate = addDays(today, Math.max(0, daysAhead))
  // วันใส่สุดท้ายที่วันคืน (วันใส่ + จำนวนวันเช่า) ยังอยู่ในช่วงเปิดจอง
  const lastStart = addDays(lastDate, -Math.max(1, rentalDays))

  // วันที่ → ไซส์ที่ถูกจองวันนั้น · แสดงเฉพาะชุดที่มีมากกว่า 1 ไซส์ ชุดไซส์เดียวใช้คำว่า "จองแล้ว" ตามเดิม
  const multiSize = sizeBookings.length > 1
  const bookedSizes = useMemo(() => {
    const map = new Map<string, string[]>()
    if (!multiSize) return map
    for (const sb of sizeBookings) {
      for (const d of sb.occupied) map.set(d, [...(map.get(d) ?? []), sb.size])
    }
    return map
  }, [multiSize, sizeBookings])

  const firstMonth = today.slice(0, 7)
  const lastMonth = lastDate.slice(0, 7)
  const [visibleMonth, setVisibleMonth] = useState(firstMonth)

  // เรียงงานตามวันเริ่มก่อนแยกรายวัน — แถบของงานเดียวกันอยู่แถวเดิมทุกวันเท่าที่ทำได้ (เหมือน Google Calendar)
  const eventMap = useMemo(
    () => eventsByDate([...events].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id))),
    [events],
  )

  const [year, monthNumber] = visibleMonth.split('-').map(Number)
  const firstDay = new Date(year, monthNumber - 1, 1)
  const dayCount = new Date(year, monthNumber, 0).getDate()
  const cellCount = Math.ceil((firstDay.getDay() + dayCount) / 7) * 7
  const days = Array.from({ length: cellCount }, (_, index) => {
    const day = index - firstDay.getDay() + 1
    if (day < 1 || day > dayCount) return null
    return toISODate(new Date(year, monthNumber - 1, day))
  })
  // เดือนที่แสดงมีป้ายงาน → ตัวเลขชิดบนทุกช่อง (แนวเดียวกันทั้งแถว) · ไม่มีงาน → ตัวเลขกลางช่องแบบเดิม
  const hasEventBars = days.some((d) => d && eventMap.has(d))
  const monthLabel = firstDay.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' })

  const isDisabled = (date: string) =>
    loading || date < firstBookable || date > lastStart || unavailable.has(date)

  // ช่วงเช่าของวันที่เลือกไว้ (รับชุด → ใส่ → คืน)
  const range = selected ? { useDate: selected, ...getTimeline(selected) } : null

  const monthEvents = events.filter(
    (ev) => ev.startDate.slice(0, 7) === visibleMonth || ev.endDate.slice(0, 7) === visibleMonth,
  )
  // ประเภทงานที่มีในปฏิทิน (ไม่ซ้ำ) — คำอธิบายสีแสดงชื่อประเภทเสมอ
  const legendTypes = uniqueTypes(events)

  return (
    <div className="rounded-card border border-line bg-surface p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          aria-label="เดือนก่อนหน้า"
          disabled={visibleMonth <= firstMonth}
          onClick={() => setVisibleMonth((month) => shiftMonth(month, -1))}
          className={navButtonClass}
        >
          <CaretLeftIcon size={20} weight="bold" />
        </button>
        <h3 className="text-h3 font-bold text-ink" aria-live="polite">
          {monthLabel}
        </h3>
        <button
          type="button"
          aria-label="เดือนถัดไป"
          disabled={visibleMonth >= lastMonth}
          onClick={() => setVisibleMonth((month) => shiftMonth(month, 1))}
          className={navButtonClass}
        >
          <CaretRightIcon size={20} weight="bold" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((weekday) => (
          <div key={weekday} className="py-1.5 text-body-sm font-medium text-muted">
            {weekday}
          </div>
        ))}
        {days.map((date, index) => {
          if (!date) return <span key={`blank-${index}`} />
          const disabled = isDisabled(date)
          // "จองแล้ว" = ชุดอยู่กับลูกค้าคนอื่นจริง · ขีดฆ่า = ชุดว่างแต่เริ่มเช่าตามจำนวนวันที่เลือกไม่ได้
          const isBooked = !loading && occupied.has(date)
          const dayEvents = eventMap.get(date)

          const isUse = range?.useDate === date
          const isReceive = range?.receiveDate === date
          const isReturn = range?.returnBy === date
          const isLate = range?.lateFrom === date
          const inRange = !!range && date > range.receiveDate && date < range.returnBy
          // รับเองที่ร้าน วันรับกับวันใส่เป็นวันเดียวกัน จึงแสดงได้หลายป้ายในช่องเดียว
          const labels = [isReceive && 'รับชุด', isUse && 'ใส่', isReturn && 'คืน', isLate && 'ปรับ']
            .filter(Boolean)
            .join('·')
          const sizesHere = bookedSizes.get(date) ?? []
          // แถบงานใต้วันที่: แสดงได้ 2 งาน เกินกว่านั้นบอกเป็น +n
          const barEvents = (dayEvents ?? []).slice(0, MAX_EVENT_BARS)
          const moreEvents = (dayEvents?.length ?? 0) - barEvents.length

          const tone = isUse
            ? 'bg-selected text-on-selected font-extrabold' // v4: เลือกแล้ว = พื้น selected ตัว ink (+ วงดำ ring-ink)
            : isReceive || isReturn
              ? 'bg-brand-soft text-ink font-semibold'
              : inRange
                ? 'bg-brand-tint text-ink'
                : isLate
                  ? 'bg-warning-subtle text-warning font-semibold'
                  : isBooked
                  ? 'cursor-not-allowed bg-sunken text-muted'
                  : disabled
                    ? 'cursor-not-allowed text-muted/50'
                    : 'text-ink hover:bg-sunken'
          // ขีดฆ่าเฉพาะตัวเลขวันที่ (ไม่ใส่ที่ปุ่ม) — ป้ายงานด้านล่างจะได้ไม่โดนขีดฆ่าตาม
          const struck = disabled && !isBooked && !isUse && !isReceive && !isReturn && !inRange && !isLate

          return (
            <button
              key={date}
              type="button"
              disabled={disabled}
              aria-label={`${formatThaiDateWithWeekday(date)}${isBooked ? ' ถูกจองแล้ว' : disabled ? ' เลือกเป็นวันใส่ไม่ได้' : ''}${sizesHere.length ? ` ไซส์ ${sizesHere.join(', ')} ถูกจองวันนี้` : ''}${dayEvents ? ` มีงาน ${dayEvents.map((e) => e.name).join(', ')}` : ''}`}
              aria-pressed={selected === date}
              title={
                [sizesHere.length ? `ไซส์ที่ถูกจอง: ${sizesHere.join(', ')}` : '', ...(dayEvents?.map((e) => e.name) ?? [])]
                  .filter(Boolean)
                  .join('\n') || undefined
              }
              onClick={() => onSelect(date)}
              // สูงขั้นต่ำเท่าเดิม แถวที่มีป้ายงานค่อยสูงขึ้นเท่าที่ป้ายต้องใช้ (ช่องอื่นในแถวยืดตาม grid)
              className={`focus-ring relative flex min-h-12 flex-col items-center rounded-control py-1.5 text-body tabular-nums transition sm:min-h-14 ${
                hasEventBars ? 'justify-start' : 'justify-center'
              } ${tone} ${
                selected === date ? 'ring-2 ring-ink ring-offset-1' : ''
              }`}
            >
              <span className={struck ? 'line-through' : undefined}>{Number(date.slice(-2))}</span>
              {labels && <span className="mt-0.5 text-caption font-medium leading-none">{labels}</span>}
              {!labels && sizesHere.length > 0 ? (
                <span
                  className={`mt-0.5 max-w-full truncate px-0.5 text-caption font-semibold leading-none ${
                    isBooked ? '' : 'text-secondary'
                  }`}
                >
                  {sizesCaption(sizesHere)}
                </span>
              ) : (
                isBooked &&
                !labels && (
                  <span className="mt-0.5 whitespace-nowrap text-caption font-medium leading-none">จองแล้ว</span>
                )
              )}
              {/* ป้ายงานชิดใต้ตัวเลขวันที่ เต็มความกว้างช่อง (เว้นขอบเล็กน้อย) สีเข้มตามประเภทงาน ตัวอักษรขาว
                  ทุกวันของงานมีป้ายของตัวเองพร้อมชื่องาน (จอ ≥ 640px · มือถือเป็นแถบสีอย่างเดียว) */}
              {barEvents.length > 0 && (
                <span className="mt-1 flex w-full flex-col gap-0.5 px-1" aria-hidden="true">
                  {barEvents.map((ev) => (
                    <span
                      key={ev.id}
                      className={`block h-2 truncate rounded-[4px] px-1 text-center text-[11px] font-semibold leading-4 text-white sm:h-4 ${
                        eventColorOf(ev.type).mark
                      }`}
                    >
                      <span className="hidden sm:inline">{ev.name}</span>
                    </span>
                  ))}
                </span>
              )}
              {moreEvents > 0 && (
                <span className="absolute right-1 top-1 text-[10px] font-bold leading-none text-secondary" aria-hidden="true">
                  +{moreEvents}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* บรรทัดอธิบายช่วงเช่าของวันที่เลือก */}
      <p
        className="mt-3 min-h-10 rounded-control bg-canvas px-3 py-2.5 text-center text-body-sm text-secondary"
        aria-live="polite"
      >
        {loading ? (
          'กำลังตรวจสอบวันที่ว่าง…'
        ) : range ? (
          <>
            ใส่วัน <b className="text-brand-strong">{formatThaiDateWithWeekday(range.useDate)}</b>
            {pickup ? ' · รับชุดที่ร้านวันเดียวกัน' : (
              <>
                {' → '}ได้รับชุด <b className="text-ink">{formatThaiDateWithWeekday(range.receiveDate)}</b>
              </>
            )}
            {' · '}ส่งคืนภายใน <b className="text-ink">{formatThaiDateWithWeekday(range.returnBy)}</b>
            <span className="block">
              ส่งคืนตั้งแต่ <b className="text-warning">{formatThaiDateWithWeekday(range.lateFrom)}</b> คิดค่าส่งคืนล่าช้า
            </span>
          </>
        ) : (
          'เลือกวันที่จะใส่ชุด เพื่อดูว่าจะได้รับชุดวันไหนและต้องส่งคืนวันไหน'
        )}
      </p>

      {/* คำอธิบายสี */}
      <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-body-sm text-secondary">
        {/* ขีดสีบนวันที่ = ประเภทงาน · บอกชื่อประเภทกำกับทุกสี */}
        {legendTypes.map((t) => (
          <span key={t?.id ?? 'none'} className="flex items-center gap-1.5">
            <span className={`h-3 w-5 rounded-[3px] ${eventColorOf(t).mark}`} aria-hidden />
            {t ? <EventTypeTag type={t} size="sm" /> : 'งานอีเวนต์'}
          </span>
        ))}
        <Legend swatch="bg-sunken ring-1 ring-inset ring-line-subtle" label="ไซส์ที่เลือกถูกจองแล้ว" />
        {multiSize && (
          <span className="flex items-center gap-1.5">
            <span className="text-caption font-semibold text-secondary">S·M</span>
            ใต้วันที่ = ไซส์ที่ถูกจองวันนั้น
          </span>
        )}
      </div>

      {/* งานอีเวนต์ของเดือนที่แสดง */}
      {events.length > 0 && (
        <div className="mt-4 border-t border-line-subtle pt-4">
          <p className="mb-2 text-body font-bold text-ink">งานอีเวนต์เดือนนี้</p>
          {monthEvents.length === 0 ? (
            <p className="text-body-sm text-muted">ยังไม่มีงานอีเวนต์ในเดือนนี้</p>
          ) : (
            <ul className="space-y-2">
              {monthEvents.map((ev) => (
                <li key={ev.id} className="flex items-center gap-3 rounded-control border border-line-subtle p-2.5">
                  <span className={`shrink-0 rounded-control px-2 py-1 text-center text-body-sm font-bold leading-tight ${eventColorOf(ev.type).tag}`}>
                    {formatThaiDateWithWeekday(ev.startDate)}
                    {ev.endDate !== ev.startDate && (
                      <span className="block font-medium">ถึง {formatThaiDateWithWeekday(ev.endDate)}</span>
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    {/* เปิดแท็บใหม่ ไม่ให้วันที่/ไซส์ที่เลือกไว้ในหน้าชุดหาย */}
                    <Link
                      href={`/events/${ev.id}`}
                      target="_blank"
                      className="block truncate text-body font-semibold text-ink underline-offset-2 hover:underline"
                    >
                      {ev.name}
                    </Link>
                    {ev.type && <EventTypeTag type={ev.type} size="sm" className="mt-0.5" />}
                    <p className="flex items-center gap-1 truncate text-body-sm text-muted">
                      <MapPinIcon size={12} className="shrink-0" />
                      {ev.location}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`${swatch} h-3 w-3 rounded`} />
      {label}
    </span>
  )
}

// ประเภทงานไม่ซ้ำ ตามลำดับที่เจอ · งานที่ไม่ระบุประเภทรวมเป็น null ตัวเดียว
function uniqueTypes(events: CalendarEvent[]): (EventType | null)[] {
  const seen = new Map<string, EventType | null>()
  for (const ev of events) seen.set(ev.type?.id ?? 'none', ev.type)
  return [...seen.values()]
}
