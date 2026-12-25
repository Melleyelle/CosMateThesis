'use client'
/* eslint-disable @next/next/no-img-element */

import { useEffect, useState, type FormEvent } from 'react'
import { CameraIcon, ImageIcon, SpinnerGapIcon, XIcon } from '@phosphor-icons/react'
import { StarInput } from './StarRating'
import { CLOSE_SHEET } from './closeButton'
import RentalReviewForm from './RentalReviewForm'
import { MAX_REVIEW_IMAGES as MAX_IMAGES, useReviewUploads } from './useReviewUploads'
import { RequiredMark } from '@/app/components/admin/costume-form/FormFields'
import { submitConsumableReview } from '@/utils/customer/reviews'
import { translateRpcError } from '@/utils/bookingErrors'

// รีวิวชุดเช่า = orderItemId → RentalReviewForm (Step 58 · ชอบ/ไม่ชอบ + แตะคำ)
// รีวิวสินค้าซื้อขาด (Step 44) = purchaseId → ฟอร์มด้านล่าง (ดาว + ข้อความ + รูป)
type Props = {
  orderItemId?: string
  purchaseId?: string
  productName: string
  size: string | null
  coverImageUrl: string | null
  onClose: () => void
  onSubmitted: () => void
}

const MAX_COMMENT = 1000

// กล่องเขียนรีวิว (เปิดจากหน้าออเดอร์ที่จบการเช่าแล้ว หรือได้รับสินค้าแล้ว)
// ชุดเช่า: onSubmitted ถูกเรียกตอนส่งสำเร็จ แต่ป๊อปอัปยังเปิดอยู่ (แสดงหน้าสรุป) ปิดด้วย onClose
// สินค้า: onSubmitted ถูกเรียกตอนส่งสำเร็จ แล้วหน้าออเดอร์ปิดป๊อปอัปเอง (เหมือนเดิม)
export default function ReviewForm({ orderItemId, purchaseId, ...rest }: Props) {
  if (purchaseId) return <GoodsReviewForm purchaseId={purchaseId} {...rest} />
  return <RentalReviewForm orderItemId={orderItemId ?? ''} {...rest} />
}

function GoodsReviewForm({ purchaseId, productName, size, coverImageUrl, onClose, onSubmitted }: Omit<Props, 'orderItemId'> & { purchaseId: string }) {
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [anonymous, setAnonymous] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { uploads, uploading, imageUrls, handleFiles, remove, fileRef } = useReviewUploads()

  // ปิดด้วยปุ่ม Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, submitting])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (rating === 0) {
      setError('กรุณาให้คะแนนอย่างน้อย 1 ดาว')
      return
    }
    setSubmitting(true)
    setError(null)
    const { error: rpcError } = await submitConsumableReview({ purchaseId, rating, comment, imageUrls, anonymous })
    setSubmitting(false)

    if (rpcError) {
      setError(translateRpcError(rpcError))
      return
    }
    onSubmitted()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="เขียนรีวิว">
      <div className="absolute inset-0 bg-[#263544]/50" onClick={() => !submitting && onClose()} />

      {/* ปุ่มปิดอยู่นอกฟอร์มที่เลื่อนได้ จึงลอยที่มุมขวาบนได้โดยไม่ถูกตัด */}
      <div className="relative w-full max-w-lg">
      <button type="button" onClick={onClose} disabled={submitting} aria-label="ปิด" className={CLOSE_SHEET}>
        <XIcon size={20} weight="bold" />
      </button>
      <form
        onSubmit={handleSubmit}
        // modal design v2: เส้น 1px + shadow-overlay (เงานุ่มสำหรับสิ่งที่ลอยเหนือหน้า)
        className="max-h-[calc(100dvh-5rem)] w-full overflow-y-auto rounded-t-3xl border border-line bg-white p-6 shadow-overlay sm:max-h-[92vh] sm:rounded-3xl"
      >

        <h2 className="text-xl font-bold text-[#263544]">รีวิวสินค้า</h2>
        <div className="mt-4 flex items-center gap-3 rounded-2xl bg-[#FFFAFC] p-3">
          <div className="h-16 w-14 flex-shrink-0 overflow-hidden rounded-lg bg-[#FDE3EE]">
            {coverImageUrl ? (
              <img src={coverImageUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center text-[#E5457F]/40">
                <ImageIcon size={20} />
              </div>
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold text-[#263544]">{productName}</p>
            {size && <p className="text-base text-[#263544]/60">ไซส์ที่เช่า: {size}</p>}
          </div>
        </div>

        <section className="mt-5">
          <p className="mb-2 text-base font-semibold text-[#263544]">
            ความพึงพอใจโดยรวม<RequiredMark />
          </p>
          <StarInput value={rating} onChange={setRating} />
        </section>

        <section className="mt-5">
          <p className="mb-2 text-base font-semibold text-[#263544]">เล่าประสบการณ์ (ไม่บังคับ)</p>
          <textarea
            rows={4}
            maxLength={MAX_COMMENT}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="คุณภาพ ใช้งานจริงเป็นยังไง ติดทนไหม คุ้มราคาไหม..."
            className="w-full rounded-control border border-line bg-white px-3 py-2.5 text-base outline-none placeholder:text-muted focus:border-brand-strong focus:ring-[3px] focus:ring-brand/25"
          />
          <p className="text-right text-base text-[#263544]/40">
            {comment.length}/{MAX_COMMENT}
          </p>
        </section>

        <section className="mt-2">
          <p className="mb-2 text-base font-semibold text-[#263544]">
            รูปสินค้าหรือตอนใช้งาน (ไม่บังคับ สูงสุด {MAX_IMAGES} รูป)
          </p>
          <div className="flex flex-wrap gap-2">
            {uploads.map((u) => (
              <div key={u.id} className="relative h-20 w-20 overflow-hidden rounded-xl border border-line-subtle">
                <img src={u.preview} alt="" className="h-full w-full object-cover" />
                {!u.url && !u.error && (
                  <div className="absolute inset-0 flex items-center justify-center bg-white/70">
                    <SpinnerGapIcon size={22} className="animate-spin text-[#E5457F]" />
                  </div>
                )}
                {u.error && (
                  <div className="absolute inset-0 flex items-center justify-center bg-red-50/90 p-1 text-center text-xs text-red-600">
                    {u.error}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => remove(u.id)}
                  aria-label="เอารูปนี้ออก"
                  className="absolute right-1 top-1 rounded-full bg-[#263544]/80 p-0.5 text-white"
                >
                  <XIcon size={12} weight="bold" />
                </button>
              </div>
            ))}
            {uploads.length < MAX_IMAGES && (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="nudge focus-ring flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line text-sm text-[#263544]/60"
              >
                <CameraIcon size={22} />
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
        </section>

        <label className="mt-5 flex cursor-pointer items-center gap-2 text-base text-[#263544]">
          <input
            type="checkbox"
            checked={anonymous}
            onChange={(e) => setAnonymous(e.target.checked)}
            className="h-4 w-4 accent-[#263544]"
          />
          ไม่แสดงชื่อของฉัน (แสดงเป็น &quot;ลูกค้า CosMate&quot;)
        </label>

        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-base text-red-600">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting || uploading}
          className="lift focus-ring mt-5 w-full rounded-full border border-line bg-brand py-3 text-base font-bold text-white active:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-40"
        >
          {submitting ? 'กำลังส่งรีวิว...' : uploading ? 'กำลังอัปโหลดรูป...' : 'ส่งรีวิว'}
        </button>
        <p className="mt-2 text-center text-base text-[#263544]/50">ส่งแล้วแก้ไขไม่ได้ รีวิวจะแสดงในหน้าสินค้าทันที</p>
      </form>
      </div>
    </div>
  )
}
