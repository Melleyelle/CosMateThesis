'use client'

import Link from 'next/link'
import { CheckCircleIcon, CircleIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { RequiredMark } from './FormFields'
import { FORM_SECTIONS, type SectionId } from './formChecks'

type Section<Id extends string> = { id: Id; label: string; required: boolean }

type Props<Id extends string> = {
  problems: Record<Id, string | null>
  filled: (id: Id) => boolean
  /** ส่วนของฟอร์ม (ค่าเริ่มต้น = ฟอร์มชุด) · ฟอร์มอื่น เช่น สินค้าขาย ส่งรายการของตัวเองมา */
  sections?: Section<Id>[]
  /** กดบันทึกแล้วยังไม่ครบ → แสดงสิ่งที่ขาดใต้แต่ละส่วน */
  showErrors: boolean
  saving: boolean
  saveLabel: string
  onSave: () => void
  cancelHref?: string
  /** ส่วนเพิ่มเติมเฉพาะหน้าแก้ไข (เช่น สภาพชุดแต่ละตัว) แทรกหลังส่วนที่ระบุ */
  extra?: { id: string; label: string; after: Id }[]
}

export function jumpTo(id: string) {
  const el = document.getElementById(id)
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  // ย้ายโฟกัสไปช่องแรกของส่วนนั้น ให้กรอกต่อได้ทันที (ไม่เลื่อนจอซ้ำ)
  el.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea, button')?.focus({ preventScroll: true })
}

// แถบความคืบหน้า: จอใหญ่ติดขวาตอนเลื่อน (สารบัญ + ปุ่มบันทึก) · จอเล็กเป็นแถบล่างติดจอ
export default function FormProgress<Id extends string = SectionId>({
  problems,
  filled,
  sections = FORM_SECTIONS as unknown as Section<Id>[],
  showErrors,
  saving,
  saveLabel,
  onSave,
  cancelHref,
  extra = [],
}: Props<Id>) {
  const required = sections.filter((s) => s.required)
  const doneCount = required.filter((s) => !problems[s.id]).length
  const missing = required.filter((s) => problems[s.id])

  const items = sections.flatMap((s) => [
    { ...s, extra: false },
    ...extra.filter((e) => e.after === s.id).map((e) => ({ id: e.id, label: e.label, required: false, extra: true })),
  ])

  const saveButton = (className: string) => (
    <button
      type="button"
      onClick={onSave}
      disabled={saving}
      className={`lift focus-ring rounded-full border border-ink bg-brand text-sm font-bold text-white active:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
    >
      {saving ? 'กำลังบันทึก…' : saveLabel}
    </button>
  )

  return (
    <>
      {/* ---------- จอใหญ่ ---------- */}
      {/* self-stretch: ให้ aside สูงเท่าคอลัมน์ฟอร์ม (grid ใช้ items-start) กล่อง sticky ด้านในจึงมีที่เลื่อนตามจอ */}
      <aside className="hidden lg:block lg:self-stretch">
        <div className="sticky top-6 rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-bold text-gray-900">ความคืบหน้า</p>
            <p className="text-sm tabular-nums text-gray-500">
              {doneCount}/{required.length}
            </p>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100" aria-hidden>
            <div className="h-full rounded-full bg-[#1B6B3A] transition-all" style={{ width: `${(doneCount / required.length) * 100}%` }} />
          </div>

          <nav aria-label="ส่วนของฟอร์ม" className="mt-4">
            <ol className="space-y-1">
              {items.map((s) => {
                const problem = s.extra ? null : problems[s.id as Id]
                const ok = !s.extra && (s.required ? !problem : filled(s.id as Id) && !problem)
                const flagged = !!problem && (showErrors || !s.required)
                return (
                  <li key={s.id}>
                    <a
                      href={`#${s.id}`}
                      onClick={(e) => {
                        e.preventDefault()
                        jumpTo(s.id)
                      }}
                      className="focus-ring flex items-start gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-gray-50"
                    >
                      {ok ? (
                        <CheckCircleIcon size={18} weight="fill" className="mt-0.5 flex-shrink-0 text-[#1B6B3A]" aria-label="ครบแล้ว" />
                      ) : flagged ? (
                        <WarningCircleIcon size={18} weight="fill" className="mt-0.5 flex-shrink-0 text-[#B42318]" aria-label="ยังไม่ครบ" />
                      ) : (
                        <CircleIcon size={18} className="mt-0.5 flex-shrink-0 text-gray-300" aria-hidden />
                      )}
                      <span className="min-w-0">
                        <span className={ok ? 'text-gray-700' : 'font-medium text-gray-900'}>
                          {s.label}
                          {s.required && <RequiredMark />}
                        </span>
                        {flagged && <span className="block text-xs text-[#B42318]">{problem}</span>}
                      </span>
                    </a>
                  </li>
                )
              })}
            </ol>
          </nav>

          <div className="mt-5 space-y-2 border-t border-gray-100 pt-4">
            {saveButton('w-full py-2.5')}
            {cancelHref && (
              <Link href={cancelHref} className="block rounded-full py-2 text-center text-sm font-semibold text-gray-600 hover:bg-gray-50">
                ยกเลิก
              </Link>
            )}
            {missing.length > 0 && (
              <p className="text-center text-xs text-gray-500">ยังขาด {missing.map((s) => s.label).join(' · ')}</p>
            )}
          </div>
        </div>
      </aside>

      {/* ---------- จอเล็ก: แถบล่างติดจอ ---------- */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#E4E3EA] bg-white/95 backdrop-blur lg:hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-3">
          <p className="text-sm text-gray-600">
            กรอกครบ <span className="font-semibold tabular-nums text-gray-900">{doneCount}/{required.length}</span> ส่วน
          </p>
          <div className="flex items-center gap-2">
            {cancelHref && (
              <Link href={cancelHref} className="rounded-full px-3 py-2 text-sm font-semibold text-gray-600">
                ยกเลิก
              </Link>
            )}
            {saveButton('px-6 py-2.5')}
          </div>
        </div>
      </div>
    </>
  )
}
