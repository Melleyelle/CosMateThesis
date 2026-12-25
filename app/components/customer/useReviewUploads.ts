'use client'

import { useRef, useState } from 'react'
import { uploadReviewImage } from '@/utils/customer/reviews'

export type ReviewUpload = { id: string; preview: string; url: string | null; error: string | null }

export const MAX_REVIEW_IMAGES = 3

// อัปโหลดรูปรีวิว (ใช้ร่วมกันทั้งฟอร์มรีวิวสินค้าและฟอร์มรีวิวชุดเช่า)
export function useReviewUploads() {
  const [uploads, setUploads] = useState<ReviewUpload[]>([])
  const fileRef = useRef<HTMLInputElement>(null)

  const uploading = uploads.some((u) => !u.url && !u.error)
  const imageUrls = uploads.filter((u) => u.url).map((u) => u.url as string)

  async function handleFiles(files: FileList | null) {
    if (!files) return
    const room = MAX_REVIEW_IMAGES - uploads.length
    const picked = Array.from(files).slice(0, room)
    const pending: ReviewUpload[] = picked.map((f) => ({
      id: crypto.randomUUID(),
      preview: URL.createObjectURL(f),
      url: null,
      error: null,
    }))
    setUploads((prev) => [...prev, ...pending])

    await Promise.all(
      picked.map(async (file, i) => {
        const res = await uploadReviewImage(file)
        setUploads((prev) =>
          prev.map((u) =>
            u.id === pending[i].id ? { ...u, ...('url' in res ? { url: res.url } : { error: res.error }) } : u,
          ),
        )
      }),
    )
  }

  function remove(id: string) {
    setUploads((prev) => prev.filter((x) => x.id !== id))
  }

  return { uploads, uploading, imageUrls, handleFiles, remove, fileRef }
}
