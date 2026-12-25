'use client'

// รีวิวของชุดเช่า (หน้ารายละเอียดชุด) — โหลดรีวิวแล้วส่งให้ ReviewsSection แสดงผล
// ป้ายใต้ชื่อ = ไซส์ที่เช่า (+ ส่วนสูงของรีวิวเก่า) · คำ "ชอบ / ไม่ชอบ" (Step 58) แสดงใต้ดาว

import { useEffect, useState } from 'react'
import ReviewsSection, { type ReviewItem } from './ReviewsSection'
import { fetchProductReviews } from '@/utils/customer/reviews'
import { dislikedTagLabels, likedTagLabels } from '@/utils/customer/reviewTags'

export default function ProductReviews({ productId }: { productId: string }) {
  const [reviews, setReviews] = useState<ReviewItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchProductReviews(productId).then(({ reviews: list, error: loadError }) => {
      if (cancelled) return
      setError(loadError)
      setReviews(
        list.map((r) => ({
          id: r.id,
          rating: r.rating,
          comment: r.comment,
          imageUrls: r.imageUrls,
          reviewerName: r.reviewerName,
          createdAt: r.createdAt,
          adminReply: r.adminReply,
          likedTags: likedTagLabels(r.likedTags),
          dislikedTags: dislikedTagLabels(r.dislikedTags),
          tags: [
            r.size ? `ไซส์: ${r.size}` : null,
            r.heightCm ? `ส่วนสูง ${r.heightCm} ซม.` : null,
          ].filter((t): t is string => !!t),
        })),
      )
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [productId])

  return (
    <ReviewsSection title="รีวิวจากผู้เช่า" reviews={reviews} loading={loading} error={error} emptyText="ยังไม่มีรีวิวชุดนี้" />
  )
}
