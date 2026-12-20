import type { ReactNode } from 'react'
import { TONE_CLASS, TONE_DOT, type Tone } from '@/utils/admin/statusTone'

// ชิ้นส่วนพื้นฐานของหลังร้าน — ทุกหน้าแอดมินใช้ชุดเดียวกันเพื่อให้หน้าตาสม่ำเสมอ
// กติกา: พื้นที่ข้อมูลเรียบ (ขาว + เส้นบาง) / ปุ่มกดใช้ design v2 (เส้น 1px + เงาแข็งเฉพาะตอน hover)

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[26px] font-bold leading-tight text-[#263544]">{title}</h1>
        {description && <p className="mt-1 text-sm text-[#5B6472]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function Panel({
  title,
  description,
  action,
  children,
  className = '',
  bodyClassName = 'p-5',
}: {
  title?: string
  description?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <section className={`rounded-2xl border border-[#E4E3EA] bg-white ${className}`}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 border-b border-[#EEEDF2] px-5 py-4">
          <div>
            {title && <h2 className="text-[15px] font-semibold text-[#263544]">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-[#6B7280]">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  )
}

export function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TONE_CLASS[tone]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${TONE_DOT[tone]}`} aria-hidden />
      {children}
    </span>
  )
}

// ตัวเลขสรุปแบบเรียง 1 แถวในแผงเดียว คั่นด้วยเส้นตั้ง (ไม่ใช่การ์ดแยกเหมือนกันหมด)
export function MetricStrip({ children, cols = 4 }: { children: ReactNode; cols?: 4 | 5 | 6 }) {
  return (
    // gap-px บนพื้นเทา = เส้นคั่นบาง 1px ระหว่างช่อง ทั้งแนวตั้งและแนวนอน (ไม่ต้องคำนวณ border ทีละช่อง)
    // 6 ช่อง: จอกลางแบ่ง 3×2 ก่อน กันตัวเลขกับคำอธิบายเบียดกัน
    <div
      className={`grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-[#E4E3EA] bg-[#EEEDF2] ${
        cols === 6 ? 'sm:grid-cols-3 xl:grid-cols-6' : cols === 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
      } [&>*]:bg-white`}
    >
      {children}
    </div>
  )
}

export function Metric({
  label,
  value,
  note,
  onClick,
  active,
}: {
  label: string
  value: ReactNode
  note?: ReactNode
  onClick?: () => void
  // ใช้ช่องตัวเลขเป็นตัวเลือก (เช่น คิวงาน) → ส่ง active มาเพื่อบอกว่าช่องไหนถูกเลือก
  active?: boolean
}) {
  const body = (
    <>
      <p className={`text-xs ${active ? 'font-bold text-[#263544]' : 'font-medium text-[#6B7280]'}`}>{label}</p>
      <p className="mt-1.5 text-2xl font-bold tabular-nums tracking-tight text-[#263544]">{value}</p>
      {note && <p className="mt-1 text-xs text-[#6B7280]">{note}</p>}
    </>
  )
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`relative px-5 py-4 text-left transition ${active ? '!bg-brand-tint' : 'hover:!bg-[#FAFAFC]'}`}
    >
      {body}
      {/* แถบชมพูล่างช่องที่เลือก — ไม่บอกด้วยสีพื้นอย่างเดียว */}
      {active && <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] bg-brand" />}
    </button>
  ) : (
    <div className="px-5 py-4">{body}</div>
  )
}

// ปุ่มหลัก: ชมพู + เส้น 1px · ยก + เงาแข็งเฉพาะตอน hover (.lift) — 1 ปุ่มต่อหน้า
// หน้าแอดมินไม่ได้ห่อ .theme-v2 จึงใช้ border-ink ตรง ๆ (border-line นอก theme-v2 เป็นเทาอ่อน)
export const primaryButtonClass =
  'lift focus-ring inline-flex items-center gap-2 rounded-full border border-ink bg-brand px-5 py-2.5 text-sm font-bold text-white active:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-40'

// ปุ่มรอง: ขาว + เส้น 1px · .lift
export const secondaryButtonClass =
  'lift focus-ring inline-flex items-center gap-2 rounded-full border border-ink bg-white px-4 py-2 text-sm font-medium text-ink disabled:cursor-not-allowed disabled:opacity-40'

// แท็บกรองแบบเรียบ: เลือกอยู่ = ชมพูแบรนด์ทึบ (เหมือน Segmented)
export function FilterTabs<T extends string>({
  tabs,
  value,
  onChange,
  counts,
}: {
  tabs: readonly { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  counts?: Partial<Record<T, number>>
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="tablist">
      {tabs.map((t) => {
        const active = t.value === value
        const count = counts?.[t.value]
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.value)}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
              active ? 'bg-selected font-semibold text-on-selected' : 'text-[#5B6472] hover:bg-brand-tint hover:text-[#263544]'
            }`}
          >
            {t.label}
            {count !== undefined && (
              <span
                className={`min-w-[20px] rounded-full px-1.5 text-center text-xs tabular-nums ${
                  active ? 'bg-white/20' : 'bg-[#E9E8EF] text-[#5B6472]'
                }`}
              >
                {count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

// ตัวเลือกแบบ segmented (ตัวเลือกน้อย ≤ 4 และใช้บ่อย → เห็นครบ กดครั้งเดียว)
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: T; label: string; count?: number }[]
  value: T
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full border border-[#D5D9E0] bg-white p-1">
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
              active ? 'bg-selected font-semibold text-on-selected' : 'text-[#5B6472] hover:text-[#263544]'
            }`}
          >
            {o.label}
            {o.count !== undefined && (
              <span className={`text-xs tabular-nums ${active ? 'text-white/70' : 'text-[#9AA3AF]'}`}>{o.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

// dropdown กรองข้อมูล (ตัวเลือกเยอะ/ใช้นาน ๆ ครั้ง) — ใช้ select จริงของเบราว์เซอร์ จึงใช้คีย์บอร์ดและมือถือได้ดี
// เมื่อเลือกค่าอื่นที่ไม่ใช่ "ทั้งหมด" กรอบจะเข้มขึ้น ให้รู้ว่ามีตัวกรองค้างอยู่
export function SelectFilter<T extends string>({
  label,
  options,
  value,
  onChange,
  allValue,
}: {
  label: string
  options: readonly { value: T; label: string; count?: number }[]
  value: T
  onChange: (v: T) => void
  allValue: T
}) {
  const active = value !== allValue
  return (
    <label
      className={`relative inline-flex items-center rounded-full border bg-white transition focus-within:ring-2 focus-within:ring-[#263544]/10 ${
        active ? 'border-[#263544]' : 'border-[#D5D9E0] hover:border-[#9AA3AF]'
      }`}
    >
      <span className="pointer-events-none pl-4 text-xs text-[#6B7280]">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className={`cursor-pointer appearance-none bg-transparent py-2 pl-1.5 pr-9 text-sm outline-none ${
          active ? 'font-semibold text-[#263544]' : 'font-medium text-[#263544]'
        }`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
            {o.count !== undefined ? ` (${o.count})` : ''}
          </option>
        ))}
      </select>
      <svg
        aria-hidden
        viewBox="0 0 16 16"
        className="pointer-events-none absolute right-3.5 h-3.5 w-3.5 text-[#5B6472]"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </label>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="px-4 py-10 text-center text-sm text-[#6B7280]">{children}</p>
}
