'use client'

import { useState } from 'react'
import { EMPTY_MEASUREMENTS, measurementsProblem, onlyDecimal, type Measurements } from '@/utils/customer/account'
import { hasBodyMeasurements } from '@/utils/customer/sizeFit'

const FIELDS: { key: keyof Measurements; label: string; unit: string; placeholder: string }[] = [
  { key: 'heightCm', label: 'ส่วนสูง', unit: 'ซม.', placeholder: '165' },
  { key: 'chestIn', label: 'รอบอก', unit: 'นิ้ว', placeholder: '34' },
  { key: 'waistIn', label: 'รอบเอว', unit: 'นิ้ว', placeholder: '28' },
  { key: 'hipIn', label: 'รอบสะโพก', unit: 'นิ้ว', placeholder: '36' },
]

// กรอกสัดส่วน 4 ช่องเพื่อหาชุดที่พอดี · ต้องมีรอบอก/เอว/สะโพกอย่างน้อย 1 ช่อง (ส่วนสูงอย่างเดียวบอกไซส์ไม่ได้)
export default function MeasurementForm({
  initial,
  onSave,
  onCancel,
  submitLabel = 'หาชุดที่พอดี',
  idPrefix = 'fit',
}: {
  initial: Measurements | null
  onSave: (m: Measurements) => Promise<string | null>
  onCancel?: () => void
  submitLabel?: string
  idPrefix?: string // ฟอร์มนี้อาจอยู่สองที่ในหน้าเดียว id ต้องไม่ซ้ำ
}) {
  const [m, setM] = useState<Measurements>(initial ?? EMPTY_MEASUREMENTS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const problem = measurementsProblem(m)
    if (problem) return setError(problem)
    if (!hasBodyMeasurements(m)) return setError('กรอกรอบอก รอบเอว หรือรอบสะโพกอย่างน้อย 1 ช่อง')
    setBusy(true)
    setError(null)
    const saveError = await onSave(m)
    setBusy(false)
    // บันทึกลงบัญชีไม่ได้ แต่ยังจำในเครื่องนี้แล้ว → ใช้หาชุดต่อได้ แค่แจ้งให้รู้
    if (saveError) setError(`ใช้หาชุดได้แล้ว แต่บันทึกลงบัญชีไม่สำเร็จ: ${saveError}`)
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {FIELDS.map((f) => (
          <label key={f.key} htmlFor={`${idPrefix}-${f.key}`} className="block">
            <span className="mb-1 block text-body-sm font-semibold text-ink">{f.label}</span>
            <span className="relative block">
              <input
                id={`${idPrefix}-${f.key}`}
                inputMode="decimal"
                value={m[f.key]}
                placeholder={f.placeholder}
                onChange={(e) => {
                  setM({ ...m, [f.key]: onlyDecimal(e.target.value) })
                  setError(null)
                }}
                className="h-11 w-full rounded-control border border-line bg-surface pl-3 pr-12 text-body tabular-nums text-ink outline-none transition placeholder:text-muted focus:border-brand-strong focus:ring-[3px] focus:ring-brand/25"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-body-sm text-muted">{f.unit}</span>
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-body-sm text-danger">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className="lift lift-cta focus-ring inline-flex min-h-11 items-center rounded-full border-[1.5px] border-ink bg-brand-strong px-6 text-body font-bold text-on-brand disabled:opacity-40"
        >
          {busy ? 'กำลังบันทึก…' : submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="focus-ring inline-flex min-h-11 items-center rounded-full px-4 text-body font-semibold text-secondary hover:bg-sunken"
          >
            ยกเลิก
          </button>
        )}
      </div>
    </form>
  )
}
