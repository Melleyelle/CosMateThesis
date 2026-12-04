'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowDownIcon, ArrowLeftIcon, ArrowUpIcon, CheckIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react'
import AdminLayout from '@/app/components/admin/AdminLayout'
import { EmptyState, PageHeader, Panel, primaryButtonClass, secondaryButtonClass } from '@/app/components/admin/ui'
import { FormField, FormTextArea } from '@/app/components/admin/costume-form/FormFields'
import EventTypeTag from '@/app/components/customer/events/EventTypeTag'
import {
  deleteEventType,
  fetchEventTypesForAdmin,
  reorderEventTypes,
  saveEventType,
  validateEventType,
  type EventTypeInput,
  type EventTypeWithCount,
} from '@/utils/admin/events'
import { EVENT_COLOR_KEYS, EVENT_COLORS } from '@/utils/customer/events'

const EMPTY: EventTypeInput = { name: '', description: '', color: 'sky' }

// ประเภทงานอีเวนต์: แอดมินกำหนดว่าสีไหนหมายถึงงานแบบไหน (เช่น ฟ้า = งานในห้าง · เขียว = งานกลางแจ้ง)
// ลูกค้าเห็นเป็นป้ายสี่เหลี่ยมมีชื่อประเภทเสมอ บนปฏิทินจองชุด หน้าอีเวนต์ และหน้าหลัก
export default function EventTypesPage() {
  const [types, setTypes] = useState<EventTypeWithCount[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  // null = ฟอร์มเพิ่มใหม่ · id = กำลังแก้ประเภทนั้น
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<EventTypeInput>(EMPTY)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const reload = () =>
    fetchEventTypesForAdmin().then(({ data, error }) => {
      setTypes(data)
      setLoadError(error)
    })

  useEffect(() => {
    fetchEventTypesForAdmin().then(({ data, error }) => {
      setTypes(data)
      setLoadError(error)
    })
  }, [])

  function startEdit(t: EventTypeWithCount) {
    setEditingId(t.id)
    setForm({ name: t.name, description: t.description ?? '', color: t.color })
    setFormError(null)
  }

  function resetForm() {
    setEditingId(null)
    setForm(EMPTY)
    setFormError(null)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const others = (types ?? []).filter((t) => t.id !== editingId)
    const problem = validateEventType(form, others)
    if (problem) return setFormError(problem)
    setBusy(true)
    const { error } = await saveEventType(editingId, form, types?.length ?? 0)
    setBusy(false)
    if (error) return setFormError(error)
    resetForm()
    reload()
  }

  async function remove(t: EventTypeWithCount) {
    const note = t.eventCount > 0 ? `\nงานที่ใช้ประเภทนี้ ${t.eventCount} งานจะกลายเป็น "ไม่ระบุประเภท"` : ''
    if (!confirm(`ลบประเภท "${t.name}"?${note}`)) return
    const { error } = await deleteEventType(t.id)
    if (error) return alert(`ลบไม่สำเร็จ: ${error}`)
    if (editingId === t.id) resetForm()
    reload()
  }

  async function move(index: number, dir: -1 | 1) {
    if (!types) return
    const next = [...types]
    const [item] = next.splice(index, 1)
    next.splice(index + dir, 0, item)
    setTypes(next)
    const { error } = await reorderEventTypes(next.map((t) => t.id))
    if (error) {
      alert(`จัดลำดับไม่สำเร็จ: ${error}`)
      reload()
    }
  }

  // สีที่ประเภทอื่นใช้อยู่แล้ว — เลือกซ้ำได้ แต่เตือนว่าลูกค้าจะแยกสองประเภทด้วยสีไม่ได้
  const usedBy = new Map((types ?? []).filter((t) => t.id !== editingId).map((t) => [t.color, t.name]))
  const previewName = form.name.trim() || 'ชื่อประเภทงาน'

  return (
    <AdminLayout>
      <div className="px-5 pb-16 pt-7 sm:px-8">
        <Link
          href="/admin/events"
          className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-[#5B6472] transition hover:text-[#263544]"
        >
          <ArrowLeftIcon size={16} />
          อีเวนต์
        </Link>
        <PageHeader
          title="ประเภทงานอีเวนต์"
          description="กำหนดว่าสีไหนหมายถึงงานแบบไหน ลูกค้าเห็นเป็นป้ายสี่เหลี่ยมมีชื่อประเภทกำกับเสมอ บนปฏิทินจองชุด หน้าอีเวนต์ และหน้าหลัก"
        />

        {loadError && (
          <p role="alert" className="mb-6 rounded-xl bg-[#FDE8E8] px-4 py-3 text-sm text-[#B42318]">
            โหลดประเภทงานไม่สำเร็จ (ยังไม่ได้รัน SQL Step 38?): {loadError}
          </p>
        )}

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          {/* ---------- รายการประเภท ---------- */}
          <Panel title="ประเภททั้งหมด" description="ลำดับนี้ใช้ทั้งในฟอร์มงานและคำอธิบายสีบนปฏิทิน" bodyClassName="">
            {!types ? (
              <div className="space-y-2 p-5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-14 animate-pulse rounded-xl bg-[#F4F4F6]" />
                ))}
              </div>
            ) : types.length === 0 ? (
              <div className="p-5">
                <EmptyState>ยังไม่มีประเภทงาน เพิ่มประเภทแรกจากฟอร์มด้านขวา</EmptyState>
              </div>
            ) : (
              <ul className="divide-y divide-[#EEEDF2]">
                {types.map((t, i) => (
                  <li key={t.id} className={`flex items-center gap-3 px-5 py-3 ${editingId === t.id ? 'bg-[#FAFAF9]' : ''}`}>
                    <div className="flex flex-col">
                      <button
                        type="button"
                        onClick={() => move(i, -1)}
                        disabled={i === 0}
                        aria-label={`เลื่อน ${t.name} ขึ้น`}
                        className="flex h-6 w-6 items-center justify-center rounded text-[#5B6472] hover:bg-[#F4F4F6] disabled:opacity-30"
                      >
                        <ArrowUpIcon size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => move(i, 1)}
                        disabled={i === types.length - 1}
                        aria-label={`เลื่อน ${t.name} ลง`}
                        className="flex h-6 w-6 items-center justify-center rounded text-[#5B6472] hover:bg-[#F4F4F6] disabled:opacity-30"
                      >
                        <ArrowDownIcon size={14} />
                      </button>
                    </div>
                    <div className="min-w-0 flex-1">
                      <EventTypeTag type={t} />
                      {t.description && <p className="mt-1 text-xs text-[#6B7280]">{t.description}</p>}
                    </div>
                    <span className="hidden flex-shrink-0 text-xs tabular-nums text-[#6B7280] sm:block">
                      {t.eventCount > 0 ? `ใช้กับ ${t.eventCount} งาน` : 'ยังไม่มีงาน'}
                    </span>
                    <button
                      type="button"
                      onClick={() => startEdit(t)}
                      aria-label={`แก้ไข ${t.name}`}
                      className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-[#5B6472] hover:bg-[#F4F4F6] hover:text-[#263544]"
                    >
                      <PencilSimpleIcon size={18} />
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(t)}
                      aria-label={`ลบ ${t.name}`}
                      className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-[#5B6472] hover:bg-[#FDE8E8] hover:text-[#B42318]"
                    >
                      <TrashIcon size={18} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {/* ---------- เพิ่ม / แก้ไข ---------- */}
          <Panel title={editingId ? 'แก้ไขประเภทงาน' : 'เพิ่มประเภทงาน'}>
            <form onSubmit={submit} className="space-y-4">
              <FormField
                id="typeName"
                label="ชื่อประเภท"
                placeholder="เช่น งานในห้าง, งานกลางแจ้ง, งานประกวด"
                value={form.name}
                maxLength={40}
                onChange={(e) => {
                  setForm({ ...form, name: e.target.value })
                  setFormError(null)
                }}
                required
              />
              <FormTextArea
                id="typeDescription"
                label="ความหมาย / ใช้กับงานแบบไหน"
                placeholder="เช่น งานในร่ม มีแอร์ ชุดหนาใส่ได้สบาย"
                rows={2}
                maxLength={200}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />

              {/* ตัวเลือกสีเป็นป้ายสี่เหลี่ยมที่มีชื่อประเภทอยู่ข้างใน (หน้าตาเดียวกับที่ลูกค้าเห็น) ไม่ใช่วงกลมสีแบบสีของชุด */}
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium text-gray-700">สีป้าย</legend>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {EVENT_COLOR_KEYS.map((c) => {
                    const on = form.color === c
                    const taken = usedBy.get(c)
                    return (
                      <label
                        key={c}
                        className={`flex cursor-pointer items-center gap-2 rounded-xl border p-2 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#E5457F]/40 ${
                          on ? 'border-[#263544] bg-[#FAFAF9]' : 'border-[#D5D9E0] hover:border-[#9AA3AF]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="typeColor"
                          checked={on}
                          onChange={() => setForm({ ...form, color: c })}
                          className="sr-only"
                        />
                        <span className="min-w-0 flex-1">
                          <EventTypeTag type={{ name: previewName, color: c }} size="sm" />
                          <span className="mt-0.5 block truncate text-xs text-[#6B7280]">
                            {EVENT_COLORS[c].label}
                            {taken && ` · ใช้แล้วกับ “${taken}”`}
                          </span>
                        </span>
                        {on && <CheckIcon size={16} weight="bold" className="flex-shrink-0 text-[#263544]" aria-hidden />}
                      </label>
                    )
                  })}
                </div>
                {usedBy.has(form.color) && (
                  <p className="mt-2 text-xs text-[#875200]">
                    สีนี้ซ้ำกับประเภท “{usedBy.get(form.color)}” ลูกค้าจะแยกสองประเภทได้จากชื่อบนป้ายเท่านั้น
                  </p>
                )}
              </fieldset>

              {/* ตัวอย่างบนปฏิทินจองชุด: ขีดบนวันที่ + ป้ายในคำอธิบายสี */}
              <div className="rounded-xl bg-[#FAFAF9] p-3">
                <p className="text-xs font-medium text-[#6B7280]">ตัวอย่างบนปฏิทินจองชุด</p>
                <div className="mt-2 flex items-center gap-3">
                  <span className="relative flex h-12 w-12 items-center justify-center rounded-lg border border-[#E4E3EA] bg-white text-sm tabular-nums text-[#263544]">
                    15
                    <span className={`absolute right-1.5 top-1.5 h-1.5 w-2.5 rounded-[1px] ${EVENT_COLORS[form.color].mark}`} aria-hidden />
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-[#6B7280]">
                    <span className={`h-1.5 w-2.5 rounded-[1px] ${EVENT_COLORS[form.color].mark}`} aria-hidden />
                    <EventTypeTag type={{ name: previewName, color: form.color }} size="sm" />
                  </span>
                </div>
              </div>

              {formError && (
                <p role="alert" className="text-sm text-[#B42318]">
                  {formError}
                </p>
              )}

              <div className="flex gap-2">
                <button type="submit" disabled={busy} className={`${primaryButtonClass} flex-1 justify-center`}>
                  {editingId ? (
                    'บันทึกการแก้ไข'
                  ) : (
                    <>
                      <PlusIcon size={16} weight="bold" />
                      เพิ่มประเภท
                    </>
                  )}
                </button>
                {editingId && (
                  <button type="button" onClick={resetForm} className={secondaryButtonClass}>
                    ยกเลิก
                  </button>
                )}
              </div>
            </form>
          </Panel>
        </div>
      </div>
    </AdminLayout>
  )
}
