// แถวคำรีวิวชุดเช่า (Step 58) · "ชอบ" ป้ายพื้น brand-tint · "ไม่ชอบ" ป้ายพื้นขาวขอบ ink
// รับข้อความที่แปลงแล้ว (reviewTags.ts) · ฝั่งที่ไม่มีคำไม่แสดงแถว · ไม่มีทั้งคู่ = ไม่แสดงอะไร

type Props = {
  liked: string[]
  disliked: string[]
  /** compact = ป้ายเล็ก (หน้าแอดมิน) */
  compact?: boolean
  className?: string
}

export default function ReviewTagRows({ liked, disliked, compact = false, className = '' }: Props) {
  if (liked.length === 0 && disliked.length === 0) return null

  const badge = compact
    ? 'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold text-ink'
    : 'inline-flex items-center rounded-full border px-3 py-1 text-body-sm font-semibold text-ink'
  const label = compact ? 'w-12 flex-shrink-0 pt-0.5 text-xs font-bold text-ink' : 'w-14 flex-shrink-0 pt-1 text-body-sm font-bold text-ink'

  return (
    <dl className={`space-y-2 ${className}`}>
      {liked.length > 0 && (
        <div className="flex items-start gap-2">
          <dt className={label}>ชอบ</dt>
          <dd className="flex flex-wrap gap-1.5">
            {liked.map((t) => (
              <span key={t} className={`${badge} border-brand-tint bg-brand-tint`}>
                {t}
              </span>
            ))}
          </dd>
        </div>
      )}
      {disliked.length > 0 && (
        <div className="flex items-start gap-2">
          <dt className={label}>ไม่ชอบ</dt>
          <dd className="flex flex-wrap gap-1.5">
            {disliked.map((t) => (
              <span key={t} className={`${badge} border-ink bg-surface`}>
                {t}
              </span>
            ))}
          </dd>
        </div>
      )}
    </dl>
  )
}
