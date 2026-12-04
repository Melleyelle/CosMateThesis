import { EVENT_COLORS, type EventType } from '@/utils/customer/events'

// ป้ายประเภทงาน: สี่เหลี่ยมมุม 6px มีชื่อประเภทเขียนกำกับเสมอ
// (สีของชุดเป็นจุดวงกลมไม่มีข้อความ — รูปร่างต่างกันจึงไม่สับสนว่าสีนี้หมายถึงอะไร) · ใช้ทั้งฝั่งลูกค้าและแอดมิน
export default function EventTypeTag({
  type,
  size = 'md',
  className = '',
}: {
  type: Pick<EventType, 'name' | 'color'>
  size?: 'sm' | 'md'
  className?: string
}) {
  return (
    <span
      className={`inline-flex max-w-full items-center rounded-[6px] font-semibold ${EVENT_COLORS[type.color].tag} ${
        size === 'sm' ? 'px-1.5 py-px text-xs' : 'px-2 py-0.5 text-sm'
      } ${className}`}
    >
      <span className="truncate">{type.name}</span>
    </span>
  )
}
