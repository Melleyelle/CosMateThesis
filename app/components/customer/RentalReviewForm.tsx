'use client'
/* eslint-disable @next/next/no-img-element */

// ฟอร์มรีวิวชุดเช่า (Step 58) · ให้ดาว → แตะ "ชอบ" / "ไม่ชอบ" → แตะคำของฝั่งที่เปิด → เล่าเพิ่ม/ใส่รูป (ไม่บังคับ)
// ส่งสำเร็จแล้วเปลี่ยนเป็นหน้าสรุปในป๊อปอัปเดิม · onSubmitted เรียกทันทีที่ส่งสำเร็จ
// หน้าออเดอร์จึงรู้ว่ารีวิวแล้ว ไม่ว่าจะปิดด้วยปุ่ม X, Esc หรือพื้นหลัง
// ฝั่งที่ปิดอยู่ยังจำคำไว้ (เปิดกลับมาได้คำเดิม) แต่ไม่ส่งคำของฝั่งนั้น

import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import {
  CameraIcon,
  CaretDownIcon,
  ChatCircleDotsIcon,
  CheckIcon,
  ImageIcon,
  SpinnerGapIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
  XIcon,
} from '@phosphor-icons/react'
import { BrandStar, StarInput } from './StarRating'
import { CLOSE_SHEET } from './closeButton'
import ReviewTagRows from './ReviewTagRows'
import { LINE_ADD_FRIEND_URL } from './LineContactButton'
import { MAX_REVIEW_IMAGES, useReviewUploads } from './useReviewUploads'
import { RequiredMark } from '@/app/components/admin/costume-form/FormFields'
import { submitRentalReview } from '@/utils/customer/reviews'
import {
  DISLIKED_TAGS,
  DISLIKED_TAG_KEYS,
  LIKED_TAGS,
  LIKED_TAG_KEYS,
  MAX_TAGS_PER_SIDE,
  type DislikedTag,
  type LikedTag,
} from '@/utils/customer/reviewTags'
import { translateRpcError } from '@/utils/bookingErrors'

type Props = {
  orderItemId: string
  productName: string
  size: string | null
  coverImageUrl: string | null
  onClose: () => void
  /** เรียกทันทีที่ส่งสำเร็จ (ยังไม่ปิดป๊อปอัป) */
  onSubmitted: () => void
}

const MAX_COMMENT = 1000
const RATING_WORDS = ['', 'ไม่โอเคเลย', 'ยังไม่ค่อยดี', 'พอใช้ได้', 'ดี', 'ดีมาก'] as const

type Summary = { rating: number; liked: string[]; disliked: string[]; comment: string; imageCount: number }

// เรียงคำตามลำดับในรายการ ไม่ใช่ตามลำดับที่แตะ
function toggleTag<T extends string>(list: T[], key: T, order: readonly T[]): T[] {
  if (list.includes(key)) return list.filter((k) => k !== key)
  if (list.length >= MAX_TAGS_PER_SIDE) return list
  return [...list, key].sort((a, b) => order.indexOf(a) - order.indexOf(b))
}

export default function RentalReviewForm({ orderItemId, productName, size, coverImageUrl, onClose, onSubmitted }: Props) {
  const ids = useId()
  const [rating, setRating] = useState(0)
  const [likedOpen, setLikedOpen] = useState(false)
  const [dislikedOpen, setDislikedOpen] = useState(false)
  const [liked, setLiked] = useState<LikedTag[]>([])
  const [disliked, setDisliked] = useState<DislikedTag[]>([])
  const [moreOpen, setMoreOpen] = useState(false)
  const [comment, setComment] = useState('')
  const [anonymous, setAnonymous] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<Summary | null>(null)
  const doneHeadingRef = useRef<HTMLHeadingElement>(null)
  const { uploads, uploading, imageUrls, handleFiles, remove, fileRef } = useReviewUploads()

  // ปิดด้วยปุ่ม Esc (เหมือนฟอร์มเดิม)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, submitting])

  // เปลี่ยนเป็นหน้าสรุปแล้ว ย้ายโฟกัสไปที่หัวข้อ ให้โปรแกรมอ่านหน้าจออ่านต่อจากตรงนั้น
  useEffect(() => {
    if (done) doneHeadingRef.current?.focus()
  }, [done])

  // เหตุผลที่ยังส่งไม่ได้ ทีละข้อตามลำดับ
  const reason =
    rating === 0
      ? 'ให้ดาวก่อน'
      : !likedOpen && !dislikedOpen
        ? 'แตะ "ชอบ" หรือ "ไม่ชอบ" ก่อน'
        : likedOpen && liked.length === 0
          ? 'เลือกคำที่ชอบอย่างน้อย 1 คำ'
          : dislikedOpen && disliked.length === 0
            ? 'เลือกคำที่ไม่ชอบอย่างน้อย 1 คำ'
            : null

  const extraCount = (comment.trim() ? 1 : 0) + uploads.length

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (reason || submitting || uploading) return
    setSubmitting(true)
    setError(null)
    const sentLiked = likedOpen ? liked : []
    const sentDisliked = dislikedOpen ? disliked : []
    const { error: rpcError } = await submitRentalReview({
      orderItemId,
      rating,
      likedTags: sentLiked,
      dislikedTags: sentDisliked,
      comment,
      imageUrls,
      anonymous,
    })
    setSubmitting(false)

    if (rpcError) {
      setError(translateRpcError(rpcError))
      return
    }
    setDone({
      rating,
      liked: sentLiked.map((k) => LIKED_TAGS[k]),
      disliked: sentDisliked.map((k) => DISLIKED_TAGS[k]),
      comment: comment.trim(),
      imageCount: imageUrls.length,
    })
    onSubmitted()
  }

  const sideButton =
    'opt focus-ring flex h-16 items-center justify-center gap-2 rounded-2xl px-3 text-lg font-semibold text-ink'
  const pill =
    'opt focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 py-2 text-body font-semibold text-ink'
  const cta =
    'lift lift-cta focus-ring inline-flex min-h-14 w-full items-center justify-center rounded-xl border border-ink bg-brand px-8 text-[19px] font-extrabold text-on-brand active:bg-brand-strong sm:w-auto sm:min-w-[260px] disabled:cursor-not-allowed disabled:border-line-strong disabled:bg-sunken disabled:text-muted'

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={done ? 'ส่งรีวิวแล้ว' : 'เขียนรีวิว'}>
      <div className="absolute inset-0 bg-ink/50" onClick={() => !submitting && onClose()} />

      {/* ปุ่มปิดอยู่นอกกล่องที่เลื่อนได้ จึงลอยที่มุมขวาบนได้โดยไม่ถูกตัด (แบบเดียวกับควิซ/กาชา)
          มือถือ (bottom sheet) ลอยเหนือแผ่น · จอใหญ่ทับมุมขวาบน */}
      <div className="relative w-full max-w-lg">
      <div className="max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-t-3xl border border-ink bg-surface p-6 text-ink shadow-overlay sm:max-h-[92vh] sm:rounded-3xl">

        {done ? (
          /* ---------- หน้าหลังส่ง ---------- */
          <div>
            <h2 ref={doneHeadingRef} tabIndex={-1} className="pr-10 text-2xl font-extrabold outline-none">
              ส่งรีวิวแล้ว!
            </h2>
            <p className="mt-2 text-body text-secondary">ร้านจะเอาไปปรับให้ดีขึ้น และคนเช่าคนต่อไปก็ตัดสินใจง่ายขึ้น</p>

            <div className="mt-5 space-y-4 rounded-2xl border border-ink p-4">
              <p className="truncate font-bold">{productName}</p>
              <div className="flex items-center gap-2">
                <span className="flex gap-0.5" role="img" aria-label={`${done.rating} จาก 5 ดาว`}>
                  {[1, 2, 3, 4, 5].map((i) => (
                    <BrandStar key={i} filled={i <= done.rating} size={22} />
                  ))}
                </span>
                <span className="font-semibold">{RATING_WORDS[done.rating]}</span>
              </div>
              <ReviewTagRows liked={done.liked} disliked={done.disliked} />
              {done.comment && <p className="whitespace-pre-wrap border-t border-line-subtle pt-3 text-body">{done.comment}</p>}
              {done.imageCount > 0 && <p className="text-body-sm text-secondary">แนบรูป {done.imageCount} รูป</p>}
            </div>

            <div className="mt-6 sm:flex sm:justify-center">
              <button type="button" onClick={onClose} className={cta}>
                กลับไปที่ออเดอร์
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <h2 className="pr-10 text-2xl font-extrabold">ชุดนี้เป็นไงบ้าง</h2>
            <div className="mt-4 flex items-center gap-3 rounded-2xl bg-canvas p-3">
              <div className="h-16 w-14 flex-shrink-0 overflow-hidden rounded-lg bg-brand-tint">
                {coverImageUrl ? (
                  <img src={coverImageUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center text-ink/40">
                    <ImageIcon size={20} />
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate font-bold">{productName}</p>
                {size && <p className="text-body text-secondary">ไซซ์ที่เช่า: {size}</p>}
              </div>
            </div>

            {/* 1. ดาว */}
            <section className="mt-6">
              <h3 id={`${ids}-rating`} className="mb-2 text-lg font-bold">
                โดยรวมให้กี่ดาว<RequiredMark />
              </h3>
              <StarInput value={rating} onChange={setRating} words={RATING_WORDS} tone="brand" labelledBy={`${ids}-rating`} />
            </section>

            {/* 2. ชอบ / ไม่ชอบ */}
            <section className="mt-6">
              <h3 id={`${ids}-side`} className="text-lg font-bold">
                ชอบหรือไม่ชอบชุดนี้<RequiredMark />
              </h3>
              <p className="mb-3 text-body-sm text-secondary">มีทั้งสองอย่างก็แตะได้ทั้งคู่</p>
              <div role="group" aria-labelledby={`${ids}-side`} className="grid grid-cols-2 gap-3">
                <button type="button" aria-pressed={likedOpen} onClick={() => setLikedOpen((v) => !v)} className={sideButton}>
                  {likedOpen ? <CheckIcon size={20} weight="bold" aria-hidden /> : <ThumbsUpIcon size={24} aria-hidden />}
                  ชอบ
                </button>
                <button type="button" aria-pressed={dislikedOpen} onClick={() => setDislikedOpen((v) => !v)} className={sideButton}>
                  {dislikedOpen ? <CheckIcon size={20} weight="bold" aria-hidden /> : <ThumbsDownIcon size={24} aria-hidden />}
                  ไม่ชอบ
                </button>
              </div>
            </section>

            {/* 3. คำ · ฝั่งชอบอยู่บนเสมอ */}
            {likedOpen && (
              <TagGroup
                id={`${ids}-liked`}
                title="ชอบตรงไหน"
                keys={LIKED_TAG_KEYS}
                labels={LIKED_TAGS}
                selected={liked}
                onToggle={(k) => setLiked((list) => toggleTag(list, k, LIKED_TAG_KEYS))}
                pill={pill}
              />
            )}
            {dislikedOpen && (
              <>
                <TagGroup
                  id={`${ids}-disliked`}
                  title="ไม่ชอบตรงไหน บอกร้านได้เลย"
                  keys={DISLIKED_TAG_KEYS}
                  labels={DISLIKED_TAGS}
                  selected={disliked}
                  onToggle={(k) => setDisliked((list) => toggleTag(list, k, DISLIKED_TAG_KEYS))}
                  pill={pill}
                />
                <div className="mt-4 flex items-start gap-3 rounded-2xl border border-ink bg-canvas p-4">
                  <ChatCircleDotsIcon size={24} weight="fill" className="mt-0.5 flex-shrink-0 text-ink" aria-hidden />
                  <p className="text-body">
                    อยากให้ร้านช่วยแก้ปัญหา{' '}
                    <a
                      href={LINE_ADD_FRIEND_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="focus-ring rounded font-bold text-brand-strong underline underline-offset-2"
                    >
                      ทัก LINE ร้าน
                    </a>{' '}
                    ได้เลย ส่งรีวิวทีหลังก็ได้
                  </p>
                </div>
              </>
            )}

            {/* 4. เล่าเพิ่ม / รูป (พับไว้) */}
            <section className="mt-6 border-t border-line-subtle pt-4">
              <button
                type="button"
                aria-expanded={moreOpen}
                aria-controls={`${ids}-more`}
                onClick={() => setMoreOpen((v) => !v)}
                className="focus-ring flex min-h-11 w-full items-center justify-between gap-3 rounded-xl text-left"
              >
                <span className="text-lg font-bold">
                  เล่าเพิ่มหรือใส่รูป <span className="font-normal text-secondary">(ไม่บังคับ)</span>
                  {!moreOpen && extraCount > 0 && (
                    <span className="ml-2 text-body-sm font-semibold text-secondary">· ใส่ไว้แล้ว</span>
                  )}
                </span>
                <CaretDownIcon
                  size={20}
                  weight="bold"
                  aria-hidden
                  className={`flex-shrink-0 transition-transform motion-reduce:transition-none ${moreOpen ? 'rotate-180' : ''}`}
                />
              </button>

              <div id={`${ids}-more`} hidden={!moreOpen} className="mt-3">
                <label htmlFor={`${ids}-comment`} className="mb-2 block text-body font-semibold">
                  ถ้าเพื่อนจะเช่าชุดนี้ อยากบอกอะไรก่อน
                </label>
                <textarea
                  id={`${ids}-comment`}
                  rows={4}
                  maxLength={MAX_COMMENT}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  className="w-full rounded-control border border-ink bg-surface px-3 py-2.5 text-body outline-none placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                />
                <p className="text-right text-body-sm text-secondary">
                  {comment.length}/{MAX_COMMENT}
                </p>

                <p className="mb-2 mt-2 text-body font-semibold">รูปตอนใส่ชุด (สูงสุด {MAX_REVIEW_IMAGES} รูป)</p>
                <div className="flex flex-wrap gap-2">
                  {uploads.map((u) => (
                    <div key={u.id} className="relative h-20 w-20 overflow-hidden rounded-xl border border-ink">
                      <img src={u.preview} alt="" className="h-full w-full object-cover" />
                      {!u.url && !u.error && (
                        <div className="absolute inset-0 flex items-center justify-center bg-white/70">
                          <SpinnerGapIcon size={22} className="animate-spin text-brand-strong" />
                        </div>
                      )}
                      {u.error && (
                        <div className="absolute inset-0 flex items-center justify-center bg-danger-subtle/90 p-1 text-center text-xs text-danger">
                          {u.error}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => remove(u.id)}
                        aria-label="เอารูปนี้ออก"
                        className="focus-ring absolute right-1 top-1 rounded-full bg-ink/80 p-0.5 text-white"
                      >
                        <XIcon size={12} weight="bold" />
                      </button>
                    </div>
                  ))}
                  {uploads.length < MAX_REVIEW_IMAGES && (
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="lift focus-ring flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-ink bg-surface text-body-sm text-ink"
                    >
                      <CameraIcon size={22} aria-hidden />
                      เพิ่มรูป
                    </button>
                  )}
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  hidden
                  onChange={(e) => {
                    handleFiles(e.target.files)
                    e.target.value = ''
                  }}
                />
              </div>
            </section>

            {/* 5. ชื่อ + ส่ง */}
            <label className="mt-5 flex min-h-11 cursor-pointer items-center gap-3 text-body">
              <input
                type="checkbox"
                checked={anonymous}
                onChange={(e) => setAnonymous(e.target.checked)}
                className="h-5 w-5 flex-shrink-0 accent-ink"
              />
              <span>
                ไม่แสดงชื่อฉัน <span className="text-secondary">(แสดงเป็น &quot;ลูกค้า CosMate&quot;)</span>
              </span>
            </label>

            {error && (
              <p role="alert" className="mt-4 rounded-xl bg-danger-subtle px-3 py-2 text-body text-danger">
                {error}
              </p>
            )}

            <p aria-live="polite" className="mt-5 min-h-[1.6em] text-center text-body font-semibold text-ink">
              {reason}
            </p>
            <div className="mt-2 sm:flex sm:justify-center">
              <button type="submit" disabled={!!reason || submitting || uploading} className={cta}>
                {submitting ? 'กำลังส่งรีวิว...' : uploading ? 'กำลังอัปโหลดรูป...' : 'ส่งรีวิว'}
              </button>
            </div>
            <p className="mt-2 text-center text-body-sm text-secondary">ส่งแล้วแก้ไขไม่ได้ รีวิวจะแสดงในหน้าชุดทันที</p>
          </form>
        )}
      </div>
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          aria-label="ปิด"
          className={CLOSE_SHEET}
        >
          <XIcon size={20} weight="bold" />
        </button>
      </div>
    </div>
  )
}

function TagGroup<T extends string>({
  id,
  title,
  keys,
  labels,
  selected,
  onToggle,
  pill,
}: {
  id: string
  title: string
  keys: readonly T[]
  labels: Record<T, string>
  selected: T[]
  onToggle: (key: T) => void
  pill: string
}) {
  const full = selected.length >= MAX_TAGS_PER_SIDE
  return (
    <section className="mt-6">
      <h3 id={id} className="text-lg font-bold">
        {title}
      </h3>
      <p aria-live="polite" className="mb-3 text-body-sm text-secondary">
        แตะได้สูงสุด {MAX_TAGS_PER_SIDE} คำ · เลือกแล้ว {selected.length}
      </p>
      <div role="group" aria-labelledby={id} className="flex flex-wrap gap-2">
        {keys.map((key) => {
          const on = selected.includes(key)
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              disabled={full && !on}
              onClick={() => onToggle(key)}
              className={pill}
            >
              {on && <CheckIcon size={16} weight="bold" aria-hidden />}
              {labels[key]}
            </button>
          )
        })}
      </div>
    </section>
  )
}
