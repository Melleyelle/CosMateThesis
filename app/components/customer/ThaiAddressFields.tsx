'use client'

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { CaretDownIcon } from '@phosphor-icons/react'
import { onlyDigits } from '@/utils/customer/account'
import {
  addrKey,
  findDistrict,
  findProvince,
  loadThaiAddress,
  thaiAddressData,
  type AddressRow,
  type ThaiAddressData,
} from '@/utils/customer/thaiAddress'

export type AreaFields = { subdistrict: string; district: string; province: string; postalCode: string }

type Option = { key: string; label: string; hint?: string; pick: () => Partial<AreaFields> }

const MAX_OPTIONS = 60

// ช่องที่อยู่ 4 ช่องเรียงจากใหญ่ไปเล็ก: จังหวัด → อำเภอ/เขต → ตำบล/แขวง → รหัสไปรษณีย์
// เลือกจังหวัดแล้ว รายการอำเภอเหลือเฉพาะของจังหวัดนั้น (ตำบลก็เช่นกัน) · เลือกตำบลแล้วเติมรหัสไปรษณีย์ให้
// พิมพ์รหัสไปรษณีย์ก่อนก็ได้ ถ้าตรงกับที่เดียวจะเติมจังหวัด/อำเภอ/ตำบลให้เอง
export default function ThaiAddressFields({
  value,
  onChange,
  inputClass,
  field,
}: {
  value: AreaFields
  onChange: (patch: Partial<AreaFields>) => void
  inputClass: string
  // กรอบ label ของแต่ละหน้า (checkout ใช้ Field · account ใช้ Row)
  field: (label: string, control: ReactNode) => ReactNode
}) {
  const [data, setData] = useState<ThaiAddressData | null>(thaiAddressData)
  useEffect(() => {
    if (data) return
    let alive = true
    loadThaiAddress()
      .then((d) => alive && setData(d))
      .catch(() => {}) // โหลดไม่ได้ → ยังพิมพ์เองได้เหมือนเดิม
    return () => {
      alive = false
    }
  }, [data])

  const province = data ? findProvince(data, value.province) : null
  const district = data && province ? findDistrict(data, province, value.district) : null
  const zip = /^\d{5}$/.test(value.postalCode) ? value.postalCode : null

  // แถวที่ยังเข้ากับสิ่งที่กรอกไว้ (จังหวัด/อำเภอ/รหัสไปรษณีย์)
  const scoped = useMemo(() => {
    if (!data) return []
    return data.rows.filter(
      (r) => (!province || r.province === province) && (!district || r.district === district) && (!zip || r.zip === zip),
    )
  }, [data, province, district, zip])

  const provinceOptions = (q: string): Option[] => {
    if (!data) return []
    const list = zip ? [...new Set(data.rows.filter((r) => r.zip === zip).map((r) => r.province))] : data.provinces
    return rank(list, q, (p) => p).map((p) => ({
      key: p,
      label: p,
      pick: () => (p === province ? { province: p } : { province: p, district: '', subdistrict: '', postalCode: '' }),
    }))
  }

  const districtOptions = (q: string): Option[] => {
    if (!data) return []
    const rows = data.rows.filter((r) => (!province || r.province === province) && (!zip || r.zip === zip))
    const seen = new Map<string, AddressRow>()
    for (const r of rows) seen.set(`${r.province}|${r.district}`, r)
    return rank([...seen.values()], q, (r) => r.district).map((r) => ({
      key: `${r.province}|${r.district}`,
      label: r.district,
      hint: province ? undefined : r.province,
      pick: () =>
        r.district === district
          ? { district: r.district, province: r.province }
          : { district: r.district, province: r.province, subdistrict: '', postalCode: zip ?? '' },
    }))
  }

  const subdistrictOptions = (q: string): Option[] =>
    rank(scoped, q, (r) => r.subdistrict).map((r) => ({
      key: `${r.province}|${r.district}|${r.subdistrict}`,
      label: r.subdistrict,
      hint: [!district && r.district, !province && r.province, r.zip].filter(Boolean).join(' · '),
      pick: () => ({ subdistrict: r.subdistrict, district: r.district, province: r.province, postalCode: r.zip }),
    }))

  // พิมพ์รหัสไปรษณีย์ครบ 5 หลัก → เติมส่วนที่ระบุได้ชัด (ไม่ทับค่าที่ยังเข้ากับรหัสนี้)
  function typeZip(raw: string) {
    const digits = onlyDigits(raw).slice(0, 5)
    const patch: Partial<AreaFields> = { postalCode: digits }
    if (data && digits.length === 5) {
      const hits = data.rows.filter((r) => r.zip === digits)
      const fits = hits.filter((r) => (!province || r.province === province) && (!district || r.district === district))
      const pool = fits.length ? fits : hits
      if (pool.length) {
        const ps = new Set(pool.map((r) => r.province))
        const ds = new Set(pool.map((r) => `${r.province}|${r.district}`))
        if (ps.size === 1) patch.province = pool[0].province
        if (ds.size === 1) patch.district = pool[0].district
        if (pool.length === 1) patch.subdistrict = pool[0].subdistrict
        else if (!pool.some((r) => addrKey(r.subdistrict) === addrKey(value.subdistrict))) patch.subdistrict = ''
        if (!fits.length) {
          if (ps.size > 1) patch.province = ''
          if (ds.size > 1) patch.district = ''
        }
      }
    }
    onChange(patch)
  }

  const placeholder = data ? undefined : 'กำลังโหลดรายชื่อ…'

  return (
    <>
      {field(
        'จังหวัด',
        <Combo
          value={value.province}
          onType={(v) => onChange({ province: v })}
          options={provinceOptions}
          onPick={onChange}
          inputClass={inputClass}
          placeholder={placeholder ?? 'พิมพ์เพื่อค้นหา'}
          autoComplete="address-level1"
        />,
      )}
      {field(
        'อำเภอ/เขต',
        <Combo
          value={value.district}
          onType={(v) => onChange({ district: v })}
          options={districtOptions}
          onPick={onChange}
          inputClass={inputClass}
          placeholder={placeholder ?? (province ? `อำเภอใน${province}` : 'เลือกจังหวัดก่อน หรือพิมพ์ค้นหา')}
          autoComplete="address-level2"
        />,
      )}
      {field(
        'ตำบล/แขวง',
        <Combo
          value={value.subdistrict}
          onType={(v) => onChange({ subdistrict: v })}
          options={subdistrictOptions}
          onPick={onChange}
          inputClass={inputClass}
          placeholder={placeholder ?? (district ? `ตำบลใน${district}` : 'พิมพ์ค้นหา')}
          autoComplete="address-level3"
        />,
      )}
      {field(
        'รหัสไปรษณีย์',
        <input
          inputMode="numeric"
          maxLength={5}
          value={value.postalCode}
          onChange={(e) => typeZip(e.target.value)}
          autoComplete="postal-code"
          placeholder="เติมให้เมื่อเลือกตำบล"
          className={`${inputClass} tabular-nums`}
        />,
      )}
    </>
  )
}

// คัดตามคำค้น: ขึ้นต้นด้วยคำค้นมาก่อน แล้วค่อยที่มีคำค้นอยู่ข้างใน
function rank<T>(items: T[], q: string, text: (t: T) => string): T[] {
  const k = addrKey(q)
  if (!k) return items.slice(0, MAX_OPTIONS)
  const starts: T[] = []
  const contains: T[] = []
  for (const it of items) {
    const t = addrKey(text(it))
    if (t.startsWith(k)) starts.push(it)
    else if (t.includes(k)) contains.push(it)
    if (starts.length >= MAX_OPTIONS) break
  }
  return [...starts, ...contains].slice(0, MAX_OPTIONS)
}

// ช่องพิมพ์ + รายการให้เลือก (ARIA combobox) · ยังพิมพ์เองได้ ตรวจความถูกต้องตอนกดบันทึก
function Combo({
  value,
  onType,
  options,
  onPick,
  inputClass,
  placeholder,
  autoComplete,
}: {
  value: string
  onType: (v: string) => void
  options: (q: string) => Option[]
  onPick: (patch: Partial<AreaFields>) => void
  inputClass: string
  placeholder?: string
  autoComplete?: string
}) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState<string | null>(null) // null = ยังไม่ได้พิมพ์ตั้งแต่เปิด → แสดงทั้งหมด
  const [active, setActive] = useState(-1)
  const listRef = useRef<HTMLUListElement>(null)

  const items = open ? options(query ?? '') : []

  useEffect(() => {
    if (active < 0) return
    listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active])

  function choose(o: Option) {
    onPick(o.pick())
    setOpen(false)
    setQuery(null)
    setActive(-1)
  }

  return (
    <div className="relative">
      <input
        role="combobox"
        aria-expanded={open && items.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        value={value}
        onChange={(e) => {
          onType(e.target.value)
          setQuery(e.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onFocus={() => {
          setOpen(true)
          setQuery(null)
        }}
        onClick={() => setOpen(true)}
        onBlur={() => {
          setOpen(false)
          setActive(-1)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setOpen(true)
            setActive((i) => Math.min(i + 1, items.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((i) => Math.max(i - 1, 0))
          } else if (e.key === 'Enter' && open && active >= 0 && items[active]) {
            e.preventDefault()
            choose(items[active])
          } else if (e.key === 'Escape' && open) {
            e.preventDefault()
            setOpen(false)
          }
        }}
        autoComplete={autoComplete}
        placeholder={placeholder}
        className={`${inputClass} pr-10`}
      />
      <CaretDownIcon
        size={16}
        aria-hidden
        className={`pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-muted transition-transform ${open ? 'rotate-180' : ''}`}
      />
      {open && items.length > 0 && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-64 overflow-y-auto rounded-2xl border border-ink bg-surface py-1.5 shadow-overlay"
        >
          {items.map((o, i) => (
            <li
              key={o.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // mousedown + preventDefault: เลือกได้ก่อนช่องพิมพ์ blur แล้วปิดรายการ
              onMouseDown={(e) => {
                e.preventDefault()
                choose(o)
              }}
              // ช่องนี้อยู่ใน <label> → กันคลิกไม่ให้ label ดึงโฟกัสกลับแล้วเปิดรายการซ้ำ
              onClick={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-baseline justify-between gap-3 px-4 py-2 text-base ${
                i === active ? 'bg-sunken' : ''
              } ${addrKey(o.label) === addrKey(value) ? 'font-semibold text-ink' : 'text-ink'}`}
            >
              <span className="truncate">{o.label}</span>
              {o.hint && <span className="shrink-0 text-sm text-muted">{o.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
