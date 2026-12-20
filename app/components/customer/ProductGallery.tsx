'use client'
/* eslint-disable @next/next/no-img-element */

// แกลเลอรีรูปหน้ารายละเอียด (ชุดเช่า / สินค้าขาย) ใช้ร่วมกัน
// จอใหญ่: แถบรูปย่อแนวตั้งด้านซ้าย (รูปย่อใหญ่ เห็นชัดโดยไม่ต้องกด) + รูปใหญ่ด้านขวา · มือถือ: รูปใหญ่บน แถบรูปย่อเลื่อนแนวนอนด้านล่าง

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react'

type Props = {
  images: string[]
  alt: string
  /** สัดส่วนรูปใหญ่และรูปย่อ: portrait = ชุด (3:4) · square = สินค้า (1:1) */
  shape?: 'portrait' | 'square'
  /** ไม่มีรูป → แสดงไอคอนนี้แทน */
  placeholder: ReactNode
  /** ทำรูปใหญ่ให้จาง (เช่น สินค้าหมด) */
  dimmed?: boolean
  /** ป้ายลอยบนรูปใหญ่ (มุมซ้ายบน) */
  badge?: ReactNode
}

export default function ProductGallery({ images, alt, shape = 'portrait', placeholder, dimmed = false, badge }: Props) {
  const [active, setActive] = useState(0)
  const thumbsRef = useRef<HTMLDivElement>(null)
  const count = images.length
  const current = Math.min(active, Math.max(0, count - 1))

  // ลูกศรบนรูปใหญ่: วนกลับหัว/ท้ายได้
  const step = useCallback((dir: 1 | -1) => setActive((i) => (count ? (i + dir + count) % count : 0)), [count])

  // เลื่อนแถบรูปย่อให้เห็นรูปที่เลือกอยู่ (เลื่อนเฉพาะในแถบ ไม่เลื่อนทั้งหน้า)
  useEffect(() => {
    const strip = thumbsRef.current
    const thumb = strip?.querySelector<HTMLElement>(`[data-thumb="${current}"]`)
    if (!strip || !thumb) return
    strip.scrollTo({
      top: thumb.offsetTop - strip.offsetTop - (strip.clientHeight - thumb.offsetHeight) / 2,
      left: thumb.offsetLeft - strip.offsetLeft - (strip.clientWidth - thumb.offsetWidth) / 2,
      behavior: 'smooth',
    })
  }, [current])

  const mainAspect = shape === 'square' ? 'aspect-square' : 'aspect-[3/4]'
  // รูปย่อ: มือถือ 64px · จอใหญ่ 80px — เล็กพอให้เห็นรูปย่อหลายรูปพร้อมกันในแถบ (รู้ว่ามีรูปอะไรบ้างโดยไม่ต้องเลื่อน)
  const thumbSize = shape === 'square' ? 'h-16 w-16 lg:h-20 lg:w-20' : 'h-20 w-16 lg:h-[6.5rem] lg:w-20'

  return (
    <div className="flex flex-col-reverse gap-3 lg:flex-row lg:gap-4">
      {count > 1 && (
        <div
          ref={thumbsRef}
          className="flex gap-2 overflow-x-auto p-1 lg:max-h-[calc(100vh-9rem)] lg:flex-col lg:gap-2.5 lg:overflow-y-auto lg:overflow-x-visible"
        >
          {images.map((url, i) => (
            <button
              key={url + i}
              type="button"
              data-thumb={i}
              onClick={() => setActive(i)}
              aria-label={`รูปที่ ${i + 1}`}
              aria-current={i === current ? 'true' : undefined}
              className={`focus-ring ${thumbSize} flex-shrink-0 overflow-hidden rounded-xl bg-sunken transition ${
                i === current ? 'border-2 border-ink' : 'border border-line-subtle opacity-75 hover:opacity-100'
              }`}
            >
              <img src={url} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {/* สูงไม่เกินหน้าจอ เพื่อให้เห็นรูปทั้งรูปตอนติดอยู่ (ถ้าจอเตี้ยจะครอปบน-ล่างเล็กน้อย) */}
      <div
        className={`relative ${mainAspect} min-w-0 flex-1 overflow-hidden rounded-3xl border border-line bg-brand-soft lg:max-h-[calc(100vh-9rem)]`}
      >
        {count > 0 ? (
          <>
            <img src={images[current]} alt={alt} className={`h-full w-full object-cover ${dimmed ? 'opacity-60' : ''}`} />
            {count > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => step(-1)}
                  aria-label="รูปก่อนหน้า"
                  className="focus-ring absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-ink shadow-md backdrop-blur transition hover:bg-white"
                >
                  <CaretLeftIcon size={20} weight="bold" />
                </button>
                <button
                  type="button"
                  onClick={() => step(1)}
                  aria-label="รูปถัดไป"
                  className="focus-ring absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-ink shadow-md backdrop-blur transition hover:bg-white"
                >
                  <CaretRightIcon size={20} weight="bold" />
                </button>
                <span className="absolute bottom-3 right-3 rounded-full bg-black/55 px-2.5 py-0.5 text-xs font-semibold text-white">
                  {current + 1} / {count}
                </span>
              </>
            )}
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-brand/60">{placeholder}</div>
        )}
        {badge && <div className="absolute left-3 top-3">{badge}</div>}
      </div>
    </div>
  )
}
