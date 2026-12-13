'use client'

// "ซื้อคู่กัน" ของชุดนี้ (Step 45) · บันทึกด้วยปุ่มในการ์ด แยกจากปุ่ม "บันทึกการแก้ไข" ของฟอร์ม
// ไม่ได้เลือกพร็อพ → หน้าชุดแนะนำพร็อพที่ชื่อตัวละคร/ชื่อเรื่องตรงกันเอง
// ไม่ได้เลือกสินค้า → แนะนำสินค้าที่ติ๊ก "แนะนำกับทุกชุด" ในคลังสินค้า

import { useEffect, useState } from 'react'
import { ArrowDownIcon, ArrowUpIcon, ImageIcon, XIcon } from '@phosphor-icons/react'
import SectionCard from './Sectioncard'
import { secondaryButtonClass } from '../ui'
import { MAX_PAIRINGS, fetchPairingState, savePairings, type PairingOption, type PairingState } from '@/utils/admin/pairings'

export default function PairingsCard({ productId }: { productId: string }) {
  const [state, setState] = useState<{ key: string; data: PairingState } | null>(null)
  const [propIds, setPropIds] = useState<string[]>([])
  const [goodsIds, setGoodsIds] = useState<string[]>([])
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchPairingState(productId).then((data) => {
      if (cancelled) return
      setState({ key: productId, data })
      setPropIds(data.propIds)
      setGoodsIds(data.goodsIds)
      setDirty(false)
    })
    return () => {
      cancelled = true
    }
  }, [productId])

  const data = state?.key === productId ? state.data : null

  async function handleSave() {
    setSaving(true)
    setMessage(null)
    const { error } = await savePairings(productId, propIds, goodsIds)
    setSaving(false)
    if (error) return setMessage({ ok: false, text: error })
    setDirty(false)
    setMessage({ ok: true, text: 'บันทึกรายการซื้อคู่กันแล้ว' })
  }

  const change = (set: (ids: string[]) => void) => (ids: string[]) => {
    set(ids)
    setDirty(true)
    setMessage(null)
  }

  return (
    <SectionCard
      title="ซื้อคู่กัน"
      subtitle="แสดงในหน้าชุดใต้ส่วนจอง · บันทึกด้วยปุ่มในการ์ดนี้ แยกจากปุ่มบันทึกการแก้ไข"
      action={
        <button type="button" onClick={handleSave} disabled={!data || !dirty || saving} className={secondaryButtonClass}>
          {saving ? 'กำลังบันทึก…' : 'บันทึกซื้อคู่กัน'}
        </button>
      }
    >
      {!data ? (
        <div className="h-24 animate-pulse rounded-xl bg-[#F4F4F6]" />
      ) : (
        <div className="space-y-6">
          {data.error && (
            <p role="alert" className="rounded-xl bg-[#FDE8E8] px-4 py-2.5 text-sm text-[#B42318]">
              {data.error}
            </p>
          )}
          <Picker
            label="พร็อพเช่าเข้าชุด"
            hint="ไม่เลือก = ระบบแนะนำพร็อพหมวดพร็อพ/รองเท้าที่ชื่อตัวละครหรือชื่อเรื่องตรงกับชุดนี้ให้เอง"
            options={data.propOptions}
            value={propIds}
            onChange={change(setPropIds)}
            emptyOptions="ยังไม่มีสินค้าหมวดพร็อพ/รองเท้าในคลังชุด"
          />
          <Picker
            label="สินค้าซื้อขาด"
            hint="ไม่เลือก = แนะนำสินค้าที่ติ๊ก “แนะนำกับทุกชุด” ในคลังสินค้า · ของหมดจะไม่แสดงให้ลูกค้าเห็น"
            options={data.goodsOptions}
            value={goodsIds}
            onChange={change(setGoodsIds)}
            emptyOptions="ยังไม่มีสินค้าในคลังสินค้า"
          />
          {message && (
            <p role="status" className={`text-sm ${message.ok ? 'text-[#1F7A4D]' : 'text-[#B42318]'}`}>
              {message.text}
            </p>
          )}
        </div>
      )}
    </SectionCard>
  )
}

function Picker({
  label,
  hint,
  options,
  value,
  onChange,
  emptyOptions,
}: {
  label: string
  hint: string
  options: PairingOption[]
  value: string[]
  onChange: (ids: string[]) => void
  emptyOptions: string
}) {
  const byId = new Map(options.map((o) => [o.id, o]))
  const remaining = options.filter((o) => !value.includes(o.id))
  const full = value.length >= MAX_PAIRINGS

  function move(index: number, dir: -1 | 1) {
    const next = [...value]
    const target = index + dir
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    onChange(next)
  }

  return (
    <div>
      <p className="text-sm font-semibold text-[#263544]">
        {label} <span className="font-normal text-[#6B7280]">({value.length}/{MAX_PAIRINGS})</span>
      </p>
      <p className="mt-0.5 text-xs text-[#6B7280]">{hint}</p>

      {value.length > 0 && (
        <ol className="mt-3 space-y-2">
          {value.map((id, i) => {
            const o = byId.get(id)
            return (
              <li key={id} className="flex items-center gap-3 rounded-xl border border-[#E4E3EA] px-3 py-2">
                <span className="w-5 text-center text-xs tabular-nums text-[#6B7280]">{i + 1}</span>
                <span className="flex h-10 w-10 flex-none items-center justify-center overflow-hidden rounded-lg bg-[#FDE3EE] text-[#E5457F]/50">
                  {o?.imageUrl ? <img src={o.imageUrl} alt="" className="h-full w-full object-cover" /> : <ImageIcon size={18} />}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-[#263544]">
                  {o?.name ?? 'รายการนี้ถูกลบแล้ว'}
                  {o?.hidden && <span className="ml-2 text-xs text-[#B54708]">ซ่อนอยู่ ลูกค้าไม่เห็น</span>}
                </span>
                <IconButton label="เลื่อนขึ้น" disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUpIcon size={14} />
                </IconButton>
                <IconButton label="เลื่อนลง" disabled={i === value.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDownIcon size={14} />
                </IconButton>
                <IconButton label="นำออก" onClick={() => onChange(value.filter((v) => v !== id))}>
                  <XIcon size={14} />
                </IconButton>
              </li>
            )
          })}
        </ol>
      )}

      {options.length === 0 ? (
        <p className="mt-3 text-sm text-[#6B7280]">{emptyOptions}</p>
      ) : (
        <select
          aria-label={`เพิ่ม${label}`}
          value=""
          disabled={full || remaining.length === 0}
          onChange={(e) => e.target.value && onChange([...value, e.target.value])}
          className="mt-3 w-full rounded-xl border border-[#D5D9E0] bg-white px-3.5 py-2.5 text-sm text-[#263544] outline-none focus:border-[#263544] focus:ring-2 focus:ring-[#263544]/10 disabled:opacity-50"
        >
          <option value="">{full ? `ครบ ${MAX_PAIRINGS} รายการแล้ว` : `+ เพิ่ม${label}`}</option>
          {remaining.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
              {o.hidden ? ' (ซ่อนอยู่)' : ''}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="focus-ring flex h-8 w-8 flex-none items-center justify-center rounded-full text-[#5B6472] hover:bg-[#F4F4F6] disabled:opacity-30"
    >
      {children}
    </button>
  )
}
