// ช่องกรอกและ select ที่ใช้ร่วมกันทุกสเตป หน้าตาเดียวกับ AuthField แต่แยกไฟล์
// เพราะฟอร์มนี้อยู่คนละโฟลเดอร์ (admin) และมีปุ่ม/label หลายแบบกว่าฟอร์ม auth

import DateInput from '../../DateInput'

// error: ข้อความใต้ช่อง + กรอบแดง + aria-invalid · hint: คำอธิบายใต้ช่อง (ซ่อนเมื่อมี error) — ไม่ส่ง = หน้าตาเดิม
type Feedback = { error?: string | null; hint?: React.ReactNode }

const controlClass = (invalid: boolean) =>
  `w-full rounded-xl border bg-white px-4 py-2.5 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:ring-2 ${
    invalid
      ? 'border-[#D92D20] focus:border-[#D92D20] focus:ring-[#D92D20]/15'
      : 'border-gray-300 focus:border-focus focus:ring-focus/20'
  }`

function FieldFeedback({ id, error, hint }: Feedback & { id?: string }) {
  if (error) return <p id={`${id}-feedback`} className="text-xs text-[#B42318]">{error}</p>
  if (hint) return <p id={`${id}-feedback`} className="text-xs text-[#6B7280]">{hint}</p>
  return null
}

type FieldProps = React.InputHTMLAttributes<HTMLInputElement> & Feedback & {
  label: string
}

export function FormField({ label, id, error, hint, ...inputProps }: FieldProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-gray-700">
        <LabelText label={label} required={inputProps.required} />
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-feedback` : undefined}
        {...inputProps}
        className={controlClass(!!error)}
      />
      <FieldFeedback id={id} error={error} hint={hint} />
    </div>
  )
}

// ช่องวันที่แบบ วัน/เดือน/ปี — value/onChange เป็น 'YYYY-MM-DD'
type DateFieldProps = Feedback & {
  label: string
  id: string
  value: string
  onChange: (iso: string) => void
  min?: string
  max?: string
}

export function FormDateField({ label, id, error, hint, ...dateProps }: DateFieldProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-gray-700">
        <LabelText label={label} />
      </label>
      <DateInput
        id={id}
        invalid={!!error}
        aria-describedby={error || hint ? `${id}-feedback` : undefined}
        {...dateProps}
        className={controlClass(!!error)}
      />
      <FieldFeedback id={id} error={error} hint={hint} />
    </div>
  )
}

type TextAreaProps =React.TextareaHTMLAttributes<HTMLTextAreaElement> & Feedback & {
  label: string
}

export function FormTextArea({ label, id, error, hint, ...textAreaProps }: TextAreaProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-gray-700">
        <LabelText label={label} required={textAreaProps.required} />
      </label>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-feedback` : undefined}
        {...textAreaProps}
        className={controlClass(!!error)}
      />
      <FieldFeedback id={id} error={error} hint={hint} />
    </div>
  )
}

type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & {
  label: string
  children: React.ReactNode
}

export function FormSelect({ label, id, children, ...selectProps }: SelectProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-gray-700">
        <LabelText label={label} required={selectProps.required} />
      </label>
      <select
        id={id}
        {...selectProps}
        className="w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm text-gray-900 outline-none focus:border-focus focus:ring-2 focus:ring-focus/20"
      >
        {children}
      </select>
    </div>
  )
}

export function FormCheckbox({
  label,
  id,
  ...inputProps
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label htmlFor={id} className="flex items-center gap-2.5 text-sm text-gray-700">
      <input
        id={id}
        type="checkbox"
        {...inputProps}
        className="h-4 w-4 rounded border-gray-300 text-brand-strong focus:ring-focus/30"
      />
      {label}
    </label>
  )
}
// ช่องที่ต้องกรอก: แสดงแค่ * ต่อท้ายชื่อช่อง (ช่องที่ข้ามได้ไม่มีป้ายใด ๆ)
// aria-hidden เพราะ input มี required อยู่แล้ว โปรแกรมอ่านหน้าจออ่าน "จำเป็น" ให้เอง
export function RequiredMark() {
  return (
    <span aria-hidden className="ml-0.5 text-[#B42318]">
      *
    </span>
  )
}

/**
 * ชื่อช่อง + * สีแดง · ใช้กับทุกช่องในฟอร์มหลังร้าน
 * รับได้ทั้ง required (ช่อง input ที่ตั้ง required) และชื่อที่ลงท้ายด้วย " *" (ฟอร์มที่ตรวจเองโดยไม่ใช้ required ของเบราว์เซอร์)
 */
export function LabelText({ label, required }: { label: string; required?: boolean }) {
  const marked = /\s*\*$/.test(label)
  return (
    <>
      {marked ? label.replace(/\s*\*$/, '') : label}
      {(marked || required) && <RequiredMark />}
    </>
  )
}
