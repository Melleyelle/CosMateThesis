'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import AdminLayout from '@/app/components/admin/AdminLayout'
import ConsumableForm from '@/app/components/admin/consumables/ConsumableForm'
import { categoriesOf, fetchConsumables } from '@/utils/admin/consumables'

// หน้าเพิ่มสินค้าขาย — โครงเดียวกับหน้าเพิ่มชุด (ฟอร์มอยู่ใน ConsumableForm ใช้ร่วมกับหน้าแก้ไข)
export default function NewConsumablePage() {
  const [categories, setCategories] = useState<string[]>([])
  const [saveError, setSaveError] = useState<string | null>(null)

  // หมวดที่เคยใช้ → ตัวเลือกให้พิมพ์ต่อ (สะกดตรงกันทุกชิ้น)
  useEffect(() => {
    let cancelled = false
    fetchConsumables().then(({ data }) => {
      if (!cancelled) setCategories(categoriesOf(data))
    })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <AdminLayout>
      <div className="mx-auto max-w-6xl px-5 pb-28 pt-8 sm:px-8 lg:pb-8">
        <div className="mb-6">
          <Link
            href="/admin/consumables"
            className="mb-2 inline-block text-sm font-medium text-gray-500 hover:text-gray-700"
          >
            ← กลับไปสินค้าขาย
          </Link>
          <h1 className="text-2xl font-bold text-gray-900">เพิ่มสินค้าขายใหม่</h1>
          <p className="text-sm text-gray-500">ของสิ้นเปลืองที่ลูกค้าซื้อขาด ไม่ต้องส่งคืน · ของหมดแล้วลูกค้าจะซื้อไม่ได้</p>
        </div>

        {saveError && (
          <p role="alert" className="mb-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">
            {saveError}
          </p>
        )}

        <ConsumableForm
          item={null}
          categories={categories}
          onError={(message) => {
            setSaveError(message)
            if (message) window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
        />
      </div>
    </AdminLayout>
  )
}
