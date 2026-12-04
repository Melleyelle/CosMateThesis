'use client'

import { createContext, useContext } from 'react'
import { WarningCircleIcon } from '@phosphor-icons/react'
import { RequiredMark } from './FormFields'

type Props = {
  title: string
  subtitle?: string
  action?: React.ReactNode
  children: React.ReactNode
}

// ข้อมูลของส่วนในฟอร์มที่หน้าเพิ่ม/แก้ไขชุดกำหนด (ผ่าน FormSection) — การ์ดแต่ละใบไม่ต้องรับ prop เพิ่ม
type SectionMeta = { required?: boolean; error?: string | null }
const SectionMetaContext = createContext<SectionMeta>({})

/** ห่อการ์ดหนึ่งส่วนของฟอร์ม: id ให้แถบความคืบหน้ากระโดดมาได้ · required = * ท้ายหัวข้อ · error = กรอบแดง + ข้อความบนการ์ด */
export function FormSection({
  id,
  required,
  error,
  children,
}: SectionMeta & { id: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6">
      <SectionMetaContext.Provider value={{ required, error }}>{children}</SectionMetaContext.Provider>
    </section>
  )
}

// การ์ดสีขาวมุมโค้งที่ใช้ห่อแต่ละหมวดของฟอร์ม ให้หน้าตาเหมือนกันทุกส่วน
export default function SectionCard({ title, subtitle, action, children }: Props) {
  const { required, error } = useContext(SectionMetaContext)
  return (
    <div className={`rounded-2xl bg-white p-6 shadow-sm ${error ? 'ring-2 ring-[#D92D20]/50' : ''}`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-gray-900">
            {title}
            {required && <RequiredMark />}
          </h2>
          {subtitle && <p className="mt-0.5 text-xs text-gray-500">{subtitle}</p>}
        </div>
        {action}
      </div>
      {error && (
        <p role="alert" className="mb-4 flex items-start gap-2 rounded-xl bg-[#FDE8E8] px-4 py-2.5 text-sm text-[#B42318]">
          <WarningCircleIcon size={18} weight="fill" className="mt-0.5 flex-shrink-0" aria-hidden />
          {error}
        </p>
      )}
      {children}
    </div>
  )
}
