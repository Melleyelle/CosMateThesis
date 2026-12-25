'use client'

import { useState } from 'react'
import { StarIcon } from '@phosphor-icons/react'

interface StarDisplayProps {
  value: number | null | undefined
  size?: number
}

export function StarDisplay({ value, size = 16 }: StarDisplayProps) {
  const rating = Number.isFinite(value) ? Math.min(5, Math.max(0, value ?? 0)) : 0

  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${rating.toFixed(1)} จาก 5 ดาว`}>
      {Array.from({ length: 5 }, (_, index) => {
        const fill = Math.max(0, Math.min(1, rating - index))
        return (
          <span key={index} className="relative inline-flex" aria-hidden="true">
            <StarIcon size={size} weight="regular" className="text-[#E5A900]" />
            {fill > 0 && (
              <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <StarIcon size={size} weight="fill" className="max-w-none text-[#E5A900]" />
              </span>
            )}
          </span>
        )
      })}
    </span>
  )
}

// ดาวม่วง v4 (ฟอร์มรีวิวชุดเช่า) · วาดเองให้พื้นกับเส้นขอบเป็นรูปเดียวกัน เส้นไม่หนาและสีไม่ล้นขอบ
export function BrandStar({ filled, size }: { filled: boolean; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 2.6l2.83 5.9 6.47.8-4.77 4.47 1.22 6.43L12 17.07 6.25 20.2l1.22-6.43L2.7 9.3l6.47-.8L12 2.6z"
        fill={filled ? 'var(--color-selected)' : 'var(--color-surface)'}
        stroke="var(--color-ink)"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
    </svg>
  )
}

const RATING_WORD = ['', 'แย่มาก', 'ไม่ค่อยดี', 'พอใช้', 'ดี', 'ดีมาก']

type StarInputProps = {
  value: number
  onChange: (v: number) => void
  /** คำกำกับ 1–5 (index 0 ว่าง) · ไม่ส่ง = คำเดิม */
  words?: readonly string[]
  /** brand = ดาวม่วง v4 ขอบ ink (ฟอร์มรีวิวชุดเช่า) · ไม่ส่ง = ดาวเหลืองเดิม */
  tone?: 'default' | 'brand'
  /** id ของหัวข้อที่ใช้เป็นชื่อกลุ่ม · ไม่ส่ง = "ให้คะแนน" */
  labelledBy?: string
}

// ให้คะแนน 1–5 ดาว (กดหรือใช้ลูกศรซ้าย/ขวาบนคีย์บอร์ด)
export function StarInput({ value, onChange, words = RATING_WORD, tone = 'default', labelledBy }: StarInputProps) {
  const [hover, setHover] = useState(0)
  const shown = hover || value
  const brand = tone === 'brand'

  return (
    <div className="flex items-center gap-3">
      <div
        role="radiogroup"
        aria-label={labelledBy ? undefined : 'ให้คะแนน'}
        aria-labelledby={labelledBy}
        className="flex gap-1"
        onMouseLeave={() => setHover(0)}
        onKeyDown={(e) => {
          let next = 0
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(5, (value || 0) + 1)
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = Math.max(1, (value || 2) - 1)
          if (!next) return
          e.preventDefault()
          onChange(next)
          // ย้ายโฟกัสตามดาวที่เลือก (radiogroup) กด Tab ต่อจึงไปปุ่มถัดไปได้เลย
          e.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="radio"]')[next - 1]?.focus()
        }}
      >
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={value === i}
            aria-label={brand && words[i] ? `${i} ดาว ${words[i]}` : `${i} ดาว`}
            tabIndex={value === i || (value === 0 && i === 1) ? 0 : -1}
            onClick={() => onChange(i)}
            onMouseEnter={() => setHover(i)}
            className={`rounded transition hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
              brand ? 'inline-flex motion-reduce:transition-none motion-reduce:hover:scale-100' : ''
            }`}
          >
            {brand ? (
              <BrandStar filled={i <= shown} size={38} />
            ) : (
              <StarIcon size={34} weight="fill" className={i <= shown ? 'text-[#E5A900]' : 'text-[#E5E7EB]'} />
            )}
          </button>
        ))}
      </div>
      <span className="min-w-[64px] text-base font-semibold text-ink">{words[shown]}</span>
    </div>
  )
}