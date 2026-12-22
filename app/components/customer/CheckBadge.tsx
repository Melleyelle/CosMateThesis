import { CheckIcon } from '@phosphor-icons/react'

// ✓ ของสถานะเลือกแล้ว (v4): วงกลมดำมุมขวาบนของปุ่ม .opt · md 20px (ปุ่มตัวเลือก) · lg 22px เลยขอบออกไป 9px (ไทล์)
// ปุ่มที่ใส่ต้องเป็น position: relative (.opt ตั้งไว้แล้ว)
export default function CheckBadge({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <span
      aria-hidden
      className={`absolute flex items-center justify-center rounded-full bg-ink text-white ${
        size === 'lg' ? '-right-[9px] -top-[9px] h-[22px] w-[22px]' : '-right-2 -top-2 h-5 w-5'
      }`}
    >
      <CheckIcon size={size === 'lg' ? 13 : 12} weight="bold" />
    </span>
  )
}
