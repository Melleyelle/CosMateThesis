'use client'
/* eslint-disable @next/next/no-img-element */

// section รีวิวหน้ารายละเอียด (ชุดเช่า / สินค้าขาย) ใช้ร่วมกัน
// ซ้าย: การ์ดสรุปคะแนน (ค่าเฉลี่ยตัวใหญ่ + ดาว + จำนวนรีวิว + แถบสัดส่วนรายดาว)
// ขวา: ปุ่มกรองตามดาว (ทั้งหมด / 5–1 ดาว พร้อมจำนวน) + การ์ดรีวิวทีละใบ · แสดงทีละ PAGE รีวิว กด "ดูรีวิวเพิ่มเติม"

import { useState } from 'react'
import { ChatCircleDotsIcon, StarIcon, TagIcon } from '@phosphor-icons/react'
import ReviewTagRows from './ReviewTagRows'

export type ReviewItem = {
  id: string
  rating: number
  comment: string | null
  imageUrls: string[]
  reviewerName: string
  createdAt: string
  /** ป้ายใต้ชื่อ เช่น "ไซส์: M" "ไซส์: พอดี" */
  tags?: string[]
  /** คำที่ชอบ / ไม่ชอบ (ข้อความไทยแล้ว) · เฉพาะรีวิวชุดเช่า (Step 58) · ไม่มี = ไม่แสดงแถว */
  likedTags?: string[]
  dislikedTags?: string[]
  adminReply?: string | null
}

type Props = {
  title: string
  reviews: ReviewItem[]
  loading?: boolean
  error?: string | null
  emptyText: string
}

const PAGE = 5
const STARS = [5, 4, 3, 2, 1] as const
const STAR_COLOR = 'text-[#F2B705]'

function Stars({ value, size }: { value: number; size: number }) {
  return (
    <span className="flex items-center gap-0.5" aria-label={`คะแนน ${value.toFixed(1)} จาก 5`}>
      {Array.from({ length: 5 }, (_, i) => (
        <StarIcon
          key={i}
          size={size}
          weight={i < Math.round(value) ? 'fill' : 'regular'}
          className={i < Math.round(value) ? STAR_COLOR : 'text-line-subtle'}
        />
      ))}
    </span>
  )
}

function formatReviewDate(timestamp: string) {
  return new Date(timestamp).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function ReviewsSection({ title, reviews, loading = false, error = null, emptyText }: Props) {
  const [star, setStar] = useState<number | null>(null)
  const [shown, setShown] = useState(PAGE)

  const counts = Object.fromEntries(STARS.map((s) => [s, reviews.filter((r) => r.rating === s).length])) as Record<
    (typeof STARS)[number],
    number
  >
  const average = reviews.length ? reviews.reduce((sum, r) => sum + Number(r.rating), 0) / reviews.length : 0
  const filtered = star === null ? reviews : reviews.filter((r) => r.rating === star)
  const visible = filtered.slice(0, shown)

  function pick(next: number | null) {
    setStar(next)
    setShown(PAGE)
  }

  const pillClass = (active: boolean) =>
    `focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-body font-semibold transition ${
      active ? 'border-ink bg-ink text-white' : 'border-line-subtle bg-surface text-ink hover:border-line'
    }`

  return (
    <section id="reviews" className="mt-12 scroll-mt-24 border-t border-line pt-8">
      <h2 className="mb-6 text-h1 font-bold text-ink">{title}</h2>

      {loading ? (
        <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]" aria-busy="true" aria-label="กำลังโหลดรีวิว">
          <div className="h-80 animate-pulse rounded-[1.5rem] bg-sunken" />
          <div className="space-y-3">
            <div className="h-11 w-2/3 animate-pulse rounded-full bg-sunken" />
            <div className="h-32 animate-pulse rounded-[1.5rem] bg-sunken" />
          </div>
        </div>
      ) : error ? (
        <p role="status" className="px-5 py-8 text-center text-body text-secondary">
          ยังโหลดรีวิวไม่ได้ในขณะนี้
        </p>
      ) : reviews.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <ChatCircleDotsIcon size={28} className="mx-auto text-muted" />
          <p className="mt-2 text-body text-secondary">{emptyText}</p>
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-10">
          {/* ---------- สรุปคะแนน ---------- */}
          <div className="rounded-[1.5rem] border border-[#F1E6C8] bg-gradient-to-b from-[#FFF6D9] to-[#FFFDF6] p-6 lg:sticky lg:top-28">
            <p className="flex items-baseline gap-1">
              <span className="text-[4rem] font-bold leading-none tabular-nums text-ink">{average.toFixed(1)}</span>
              <span className="text-h3 font-medium text-secondary">/5</span>
            </p>
            <div className="mt-2">
              <Stars value={average} size={26} />
            </div>
            <p className="mt-2 text-body text-secondary">{reviews.length} รีวิว</p>

            <ul className="mt-6 space-y-3">
              {STARS.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => pick(star === s ? null : s)}
                    aria-label={`ดูรีวิว ${s} ดาว (${counts[s]})`}
                    className="focus-ring flex w-full items-center gap-3 rounded-control text-body-sm"
                  >
                    <span className="flex w-8 items-center gap-0.5 font-semibold text-ink">
                      {s}
                      <StarIcon size={14} weight="fill" className={STAR_COLOR} />
                    </span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-[#EFE6D2]">
                      <span
                        className="block h-full rounded-full bg-[#F2C230]"
                        style={{ width: `${reviews.length ? (counts[s] / reviews.length) * 100 : 0}%` }}
                      />
                    </span>
                    <span className="w-6 text-right tabular-nums text-secondary">{counts[s]}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* ---------- รายการรีวิว ---------- */}
          <div className="min-w-0">
            <div className="mb-5 flex flex-wrap gap-2.5" role="group" aria-label="กรองรีวิวตามคะแนน">
              <button type="button" aria-pressed={star === null} onClick={() => pick(null)} className={pillClass(star === null)}>
                รีวิวทั้งหมด
                <span className={`font-normal ${star === null ? 'text-white/70' : 'text-secondary'}`}>({reviews.length})</span>
              </button>
              {STARS.map((s) => (
                <button key={s} type="button" aria-pressed={star === s} onClick={() => pick(s)} className={pillClass(star === s)}>
                  {s}
                  <StarIcon size={16} weight="fill" className={STAR_COLOR} />
                  <span className={`font-normal ${star === s ? 'text-white/70' : 'text-secondary'}`}>({counts[s]})</span>
                </button>
              ))}
            </div>

            {visible.length === 0 ? (
              <p className="rounded-[1.5rem] border border-line-subtle px-5 py-10 text-center text-body text-secondary">
                ยังไม่มีรีวิว {star} ดาว
              </p>
            ) : (
              <ul className="space-y-4">
                {visible.map((r) => (
                  <li key={r.id} className="rounded-[1.5rem] border border-line-subtle bg-surface p-5 sm:p-6">
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden
                        className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-brand-soft text-h3 font-bold uppercase text-brand-strong"
                      >
                        {r.reviewerName.trim().charAt(0) || '?'}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-h3 font-semibold text-ink">{r.reviewerName}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-body-sm text-secondary">
                          <Stars value={r.rating} size={18} />
                          <span aria-hidden>·</span>
                          <time dateTime={r.createdAt}>{formatReviewDate(r.createdAt)}</time>
                        </p>
                      </div>
                    </div>

                    <ReviewTagRows liked={r.likedTags ?? []} disliked={r.dislikedTags ?? []} className="mt-4" />

                    {r.tags && r.tags.length > 0 && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        {r.tags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#F5EFE3] px-3 py-1.5 text-body-sm font-medium text-ink"
                          >
                            <TagIcon size={16} className="text-secondary" />
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    {r.comment && <p className="mt-4 whitespace-pre-wrap text-body text-ink">{r.comment}</p>}

                    {r.imageUrls.length > 0 && (
                      <div className="mt-4 flex flex-wrap gap-2.5">
                        {r.imageUrls.map((url) => (
                          <a
                            key={url}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="focus-ring block h-28 w-28 overflow-hidden rounded-2xl border border-line-subtle"
                          >
                            <img src={url} alt="รูปจากผู้รีวิว" className="h-full w-full object-cover" />
                          </a>
                        ))}
                      </div>
                    )}

                    {r.adminReply && (
                      <div className="mt-4 rounded-2xl bg-brand-subtle px-4 py-3">
                        <p className="text-body-sm font-semibold text-ink">คำตอบจากร้าน</p>
                        <p className="mt-1 whitespace-pre-wrap text-body text-secondary">{r.adminReply}</p>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {filtered.length > shown && (
              <button
                type="button"
                onClick={() => setShown((n) => n + PAGE)}
                className="lift focus-ring mt-5 inline-flex h-11 w-full items-center justify-center rounded-full border border-line bg-surface px-5 text-body font-semibold text-ink"
              >
                ดูรีวิวเพิ่มเติม ({filtered.length - shown})
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
