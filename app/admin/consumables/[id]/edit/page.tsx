'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeftIcon } from '@phosphor-icons/react'
import AdminLayout from '@/app/components/admin/AdminLayout'
import ConsumableForm from '@/app/components/admin/consumables/ConsumableForm'
import { PageHeader } from '@/app/components/admin/ui'
import { categoriesOf, fetchConsumables, type Consumable } from '@/utils/admin/consumables'

// แก้ไขสินค้าขาย — โครงเดียวกับหน้าแก้ไขชุดเช่า ใช้ฟอร์มเดียวกับหน้าเพิ่มสินค้า
// ต่างกันแค่: โหลดข้อมูลเดิมมาใส่ฟอร์ม และสต็อกปรับทันทีด้วยปุ่มเพิ่ม/นำออก (ไม่รอปุ่มบันทึก)
export default function EditConsumablePage() {
  const params = useParams<{ id: string }>()
  const id = params.id

  const [item, setItem] = useState<Consumable | null>(null)
  const [categories, setCategories] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  // เปลี่ยนสินค้าที่แก้ → กลับเป็นสถานะกำลังโหลด (ปรับ state ระหว่าง render แทนการใช้ effect)
  const [loadedFor, setLoadedFor] = useState(id)
  if (loadedFor !== id) {
    setLoadedFor(id)
    setLoading(true)
    setLoadError(null)
  }

  useEffect(() => {
    let cancelled = false
    // ดึงทั้งรายการ: ได้ยอดขาย/การแนะนำแบบเดียวกับหน้าคลัง และได้หมวดที่เคยใช้ไปพร้อมกัน
    fetchConsumables().then(({ data, error }) => {
      if (cancelled) return
      const found = data.find((c) => c.id === id) ?? null
      if (error || !found) setLoadError(error ?? 'ไม่พบสินค้านี้ในระบบ อาจถูกลบไปแล้ว')
      else {
        setItem(found)
        setCategories(categoriesOf(data))
      }
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [id])

  const backLink = (
    <Link
      href="/admin/consumables"
      className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-[#5B6472] transition hover:text-[#263544]"
    >
      <ArrowLeftIcon size={16} />
      สินค้าขาย
    </Link>
  )

  if (loading) {
    return (
      <AdminLayout>
        <div className="px-5 py-7 sm:px-8">
          <div className="h-8 w-48 animate-pulse rounded-lg bg-white" />
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="h-96 animate-pulse rounded-2xl bg-white lg:col-span-2" />
            <div className="h-96 animate-pulse rounded-2xl bg-white" />
          </div>
        </div>
      </AdminLayout>
    )
  }

  if (loadError || !item) {
    return (
      <AdminLayout>
        <div className="px-5 py-7 sm:px-8">
          {backLink}
          <p role="alert" className="rounded-xl bg-[#FDE8E8] px-4 py-6 text-center text-sm text-[#B42318]">
            {loadError ?? 'ไม่พบสินค้านี้ในระบบ'}
          </p>
        </div>
      </AdminLayout>
    )
  }

  return (
    <AdminLayout>
      <div className="px-5 pb-28 pt-7 sm:px-8 lg:pb-10">
        {backLink}
        <PageHeader
          title={item.name}
          description="แก้ข้อมูลแล้วกด “บันทึกการแก้ไข” ด้านล่าง ส่วนสต็อกปรับทันทีที่กดเพิ่มหรือนำออก"
        />

        {saveError && (
          <p role="alert" className="mb-6 rounded-xl bg-[#FDE8E8] px-4 py-3 text-sm text-[#B42318]">
            {saveError}
          </p>
        )}

        <ConsumableForm
          key={item.id}
          item={item}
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
