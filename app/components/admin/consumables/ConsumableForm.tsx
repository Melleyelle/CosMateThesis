'use client'

// ฟอร์มสินค้าขาย ใช้ทั้งหน้า "เพิ่มสินค้าขายใหม่" และ "แก้ไขสินค้าขาย" — โครงเดียวกับฟอร์มชุดเช่า
// ฟอร์มคอลัมน์เดียวเรียงตามลำดับการกรอก · ข้างขวาเป็นแถบความคืบหน้า + ปุ่มบันทึก (จอเล็กเป็นแถบล่าง)
// สินค้าเดิม: สต็อกปรับทันทีด้วยปุ่มเพิ่ม/นำออก ไม่รอปุ่มบันทึก — ลูกค้าซื้อพร้อมกันได้ ฟอร์มจึงไม่ส่งยอดสต็อกทับ

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { MinusIcon, PlusIcon } from '@phosphor-icons/react'
import SectionCard, { FormSection } from '@/app/components/admin/costume-form/Sectioncard'
import FormProgress, { jumpTo } from '@/app/components/admin/costume-form/FormProgress'
import { FormField, FormTextArea } from '@/app/components/admin/costume-form/FormFields'
import ImageUploadTile from '@/app/components/admin/costume-form/ImageUploadTile'
import type { ProductImage } from '@/app/components/admin/costume-form/types'
import { Segmented, secondaryButtonClass } from '@/app/components/admin/ui'
import {
  LOW_STOCK,
  adjustConsumableStock,
  createConsumable,
  setConsumableRecommendAll,
  updateConsumable,
  type Consumable,
  type ConsumableStatus,
} from '@/utils/admin/consumables'

type SectionId = 'info' | 'images' | 'pricing' | 'display'

const SECTIONS: { id: SectionId; label: string; required: boolean }[] = [
  { id: 'info', label: 'ข้อมูลสินค้า', required: true },
  { id: 'images', label: 'รูปสินค้า', required: false },
  { id: 'pricing', label: 'ราคาและสต็อก', required: true },
  { id: 'display', label: 'การแสดงผล', required: false },
]

const MAX_IMAGES = 4
const LIST_HREF = '/admin/consumables'

function toImages(urls: string[]): ProductImage[] {
  return urls.map((url) => ({ id: crypto.randomUUID(), previewUrl: url, uploadedUrl: url, uploading: false, error: null }))
}

type Props = {
  item: Consumable | null // null = สินค้าใหม่
  categories: string[]
  /** เกิดข้อผิดพลาดตอนบันทึก → หน้าแม่เลื่อนขึ้นไปให้เห็นข้อความ */
  onError: (message: string | null) => void
}

export default function ConsumableForm({ item, categories, onError }: Props) {
  const router = useRouter()

  const [name, setName] = useState(item?.name ?? '')
  const [category, setCategory] = useState(item?.category ?? '')
  const [description, setDescription] = useState(item?.description ?? '')
  const [images, setImages] = useState<ProductImage[]>(() => toImages(item?.imageUrls ?? []))
  const [price, setPrice] = useState(item ? String(item.price) : '')
  const [initialStock, setInitialStock] = useState('0')
  const [hygiene, setHygiene] = useState(item?.hygiene ?? true)
  const [recommendAll, setRecommendAll] = useState(item?.recommendAll ?? false)
  const [status, setStatus] = useState<ConsumableStatus>(item?.status ?? 'active')

  const [saving, setSaving] = useState(false)
  const [showErrors, setShowErrors] = useState(false)

  // ปรับสต็อก (เฉพาะสินค้าเดิม)
  const [stock, setStock] = useState(item?.stockQty ?? 0)
  const [delta, setDelta] = useState('')
  const [adjusting, setAdjusting] = useState(false)
  const [stockMessage, setStockMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const priceNum = Number(price)
  const stockNum = Number(initialStock)
  const nameError = name.trim() === '' ? 'กรุณากรอกชื่อสินค้า' : null
  const priceError = !(priceNum > 0) ? 'ราคาต้องมากกว่า 0' : null
  const stockError = !item && !(Number.isInteger(stockNum) && stockNum >= 0) ? 'สต็อกต้องเป็นจำนวนเต็ม 0 ขึ้นไป' : null

  const problems: Record<SectionId, string | null> = {
    info: nameError,
    images: images.some((img) => img.uploading) ? 'รอให้รูปอัปโหลดเสร็จก่อน' : null,
    pricing: priceError ?? stockError,
    display: null,
  }
  const errorOf = (id: SectionId) => (showErrors ? problems[id] : null)
  const filled = (id: SectionId) => (id === 'images' ? images.length > 0 : id === 'display' ? true : !problems[id])

  // ImageUploadTile เรียก onChange 2 ครั้งต่อไฟล์ (เริ่มอัปโหลด → เสร็จ) ด้วย id เดียวกัน
  // จึงต้องหาจาก id ก่อน: มีแล้ว = อัปเดตรูปเดิม · ไม่มี = แทนช่องที่กด (slotId) หรือเพิ่มท้าย
  function upsertImage(slotId: string | null, next: ProductImage | null) {
    setImages((prev) => {
      if (next === null) return prev.filter((img) => img.id !== slotId)
      const copy = [...prev]
      const same = copy.findIndex((img) => img.id === next.id)
      if (same >= 0) {
        copy[same] = next
        return copy
      }
      const slot = slotId ? copy.findIndex((img) => img.id === slotId) : -1
      if (slot >= 0) {
        copy[slot] = next
        return copy
      }
      return copy.length < MAX_IMAGES ? [...copy, next] : copy
    })
  }

  async function handleSave() {
    onError(null)
    const first = SECTIONS.find((s) => problems[s.id])
    if (first) {
      setShowErrors(true)
      jumpTo(first.id)
      return
    }

    setSaving(true)
    const input = {
      name,
      description,
      category,
      price: priceNum,
      status,
      hygiene,
      imageUrls: images.map((img) => img.uploadedUrl).filter((u): u is string => !!u),
    }
    const saved = item ? { ...(await updateConsumable(item.id, input)), id: item.id } : await createConsumable(input, stockNum)
    if (saved.error || !saved.id) {
      setSaving(false)
      onError(saved.error ?? 'บันทึกไม่สำเร็จ')
      return
    }
    // เปลี่ยนเฉพาะตอนค่าต่างจากเดิม · สินค้าใหม่บันทึกเฉพาะตอนติ๊ก
    if (recommendAll !== (item?.recommendAll ?? false)) {
      const { error: flagError } = await setConsumableRecommendAll(saved.id, recommendAll)
      if (flagError) {
        setSaving(false)
        // สินค้าใหม่ถูกสร้างแล้ว อย่าให้กดบันทึกซ้ำ (จะได้สินค้าซ้ำ) → แจ้งแล้วไปหน้าคลัง
        if (!item) {
          window.alert(`เพิ่มสินค้าแล้ว แต่ตั้ง "แนะนำกับทุกชุด" ไม่สำเร็จ: ${flagError}\nแก้ได้ในหน้าแก้ไขสินค้า`)
          router.push(LIST_HREF)
          return
        }
        onError(flagError)
        return
      }
    }
    setSaving(false)
    router.push(LIST_HREF)
    router.refresh()
  }

  async function handleAdjust(sign: 1 | -1) {
    if (!item) return
    const n = Number(delta)
    if (!Number.isInteger(n) || n <= 0) {
      setStockMessage({ ok: false, text: 'กรอกจำนวนเป็นจำนวนเต็มมากกว่า 0' })
      return
    }
    setAdjusting(true)
    setStockMessage(null)
    const { stock: next, error: adjustError } = await adjustConsumableStock(item.id, sign * n)
    setAdjusting(false)
    if (adjustError || next === null) {
      setStockMessage({ ok: false, text: adjustError ?? 'ปรับสต็อกไม่สำเร็จ' })
      return
    }
    setStock(next)
    setDelta('')
    setStockMessage({ ok: true, text: `${sign > 0 ? 'เพิ่ม' : 'นำออก'} ${n} ชิ้น · คงเหลือ ${next} ชิ้น` })
  }

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="min-w-0 space-y-6">
        <FormSection id="info" required error={errorOf('info')}>
          <SectionCard title="ข้อมูลสินค้า" subtitle="ชื่อและรายละเอียดที่ลูกค้าเห็นในหน้าสินค้า">
            <div className="space-y-4">
              <FormField
                id="consumable-name"
                label="ชื่อสินค้า"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                placeholder="เช่น เน็ตคลุมผมสีดำ"
                error={showErrors ? nameError : null}
              />
              <FormField
                id="consumable-category"
                label="หมวด"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                list="consumable-categories"
                maxLength={60}
                placeholder="เช่น แต่งหน้า, วิก, คอนแทคเลนส์"
                hint={categories.length > 0 ? 'พิมพ์ใหม่หรือเลือกหมวดที่เคยใช้' : undefined}
              />
              <datalist id="consumable-categories">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <FormTextArea
                id="consumable-desc"
                label="รายละเอียด"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
                maxLength={2000}
                placeholder="ขนาด สี วิธีใช้ ข้อควรระวัง"
              />
            </div>
          </SectionCard>
        </FormSection>

        <FormSection id="images" error={errorOf('images')}>
          <SectionCard
            title="รูปสินค้า"
            subtitle={`สูงสุด ${MAX_IMAGES} รูป รูปแรกเป็นรูปหลัก · JPG, PNG, WEBP ไม่เกิน 5 MB`}
            action={
              <span className="text-xs text-gray-400">
                {images.length}/{MAX_IMAGES} รูป
              </span>
            }
          >
            <div className="flex flex-wrap items-start gap-3">
              {images.map((img, index) => (
                <div key={img.id} className="space-y-1">
                  <ImageUploadTile image={img} onChange={(next) => upsertImage(img.id, next)} size={index === 0 ? 'lg' : 'sm'} />
                  {index === 0 && <p className="text-xs font-medium text-gray-500">รูปหลัก</p>}
                </div>
              ))}
              {images.length < MAX_IMAGES && (
                <ImageUploadTile
                  key="add"
                  image={null}
                  onChange={(next) => next && upsertImage(null, next)}
                  size={images.length === 0 ? 'lg' : 'sm'}
                />
              )}
            </div>
          </SectionCard>
        </FormSection>

        <FormSection id="pricing" required error={errorOf('pricing')}>
          <SectionCard title="ราคาและสต็อก" subtitle="ราคาขายต่อชิ้น · ไม่มีมัดจำ ลูกค้าไม่ต้องคืน">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                id="consumable-price"
                label="ราคา (บาท)"
                required
                type="number"
                inputMode="decimal"
                min={1}
                step="any"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                error={showErrors ? priceError : null}
              />
              {!item && (
                <FormField
                  id="consumable-stock"
                  label="สต็อกตั้งต้น"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={initialStock}
                  onChange={(e) => setInitialStock(e.target.value)}
                  error={showErrors ? stockError : null}
                  hint="จำนวนที่มีตอนนี้ · เพิ่ม/นำออกภายหลังได้ในหน้าแก้ไขสินค้า"
                />
              )}
            </div>

            {item && (
              <div className="mt-5 border-t border-gray-100 pt-4">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-medium text-gray-700">สต็อกคงเหลือ</p>
                  <p className="text-sm text-gray-500">
                    <span
                      className={`text-xl font-bold tabular-nums ${
                        stock === 0 ? 'text-[#B42318]' : stock <= LOW_STOCK ? 'text-[#875200]' : 'text-gray-900'
                      }`}
                    >
                      {stock}
                    </span>{' '}
                    ชิ้น
                  </p>
                </div>
                <p className="mt-0.5 text-xs text-gray-500">ปรับทันทีที่กด ไม่ต้องกดบันทึก · ของที่ลูกค้าจองไว้ถูกตัดออกแล้ว</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <label htmlFor="consumable-delta" className="sr-only">
                    จำนวนที่ปรับ
                  </label>
                  <input
                    id="consumable-delta"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    value={delta}
                    onChange={(e) => setDelta(e.target.value)}
                    placeholder="จำนวน"
                    className="w-28 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm tabular-nums text-gray-900 outline-none placeholder:text-gray-400 focus:border-[#E5457F] focus:ring-2 focus:ring-[#E5457F]/15"
                  />
                  <button
                    type="button"
                    onClick={() => handleAdjust(1)}
                    disabled={adjusting || delta === ''}
                    className={secondaryButtonClass}
                  >
                    <PlusIcon size={14} weight="bold" />
                    เพิ่มเข้า
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdjust(-1)}
                    disabled={adjusting || delta === ''}
                    className={secondaryButtonClass}
                  >
                    <MinusIcon size={14} weight="bold" />
                    นำออก
                  </button>
                </div>
                {stockMessage && (
                  <p
                    role={stockMessage.ok ? 'status' : 'alert'}
                    className={`mt-2 text-xs ${stockMessage.ok ? 'text-[#1B6E45]' : 'text-[#B42318]'}`}
                  >
                    {stockMessage.text}
                  </p>
                )}
              </div>
            )}
          </SectionCard>
        </FormSection>

        <FormSection id="display">
          <SectionCard title="การแสดงผล" subtitle="ลูกค้าเห็นสินค้านี้อย่างไร">
            <div className="space-y-3">
              <OptionCheck
                checked={hygiene}
                onChange={setHygiene}
                label="แกะแล้วคืนไม่ได้"
                hint="เครื่องสำอาง คอนแทคเลนส์ เน็ตคลุมผม กาว และของใช้ส่วนตัว · ลูกค้าจะเห็นป้ายนี้ก่อนซื้อ"
              />
              <OptionCheck
                checked={recommendAll}
                onChange={setRecommendAll}
                label="แนะนำกับทุกชุด"
                hint="แสดงใน “ซื้อคู่กัน” ของหน้าชุดที่ไม่ได้เลือกสินค้าไว้เอง เช่น เน็ตคลุมผม กาวติดวิก · ของหมดจะไม่แสดง"
              />
              <div className="pt-1">
                <p className="mb-1.5 text-sm font-medium text-gray-700">สถานะ</p>
                <Segmented
                  label="สถานะการขาย"
                  options={[
                    { value: 'active', label: 'เปิดขาย' },
                    { value: 'hidden', label: 'ซ่อน' },
                  ]}
                  value={status}
                  onChange={setStatus}
                />
                <p className="mt-1 text-xs text-gray-500">ซ่อน = ลูกค้าไม่เห็นและซื้อไม่ได้ ออเดอร์เดิมไม่เปลี่ยน</p>
              </div>
            </div>
          </SectionCard>
        </FormSection>
      </div>

      <FormProgress
        sections={SECTIONS}
        problems={problems}
        filled={filled}
        showErrors={showErrors}
        saving={saving}
        saveLabel={item ? 'บันทึกการแก้ไข' : 'บันทึกสินค้านี้'}
        onSave={handleSave}
        cancelHref={LIST_HREF}
      />
    </div>
  )
}

function OptionCheck({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  hint: string
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-gray-50 p-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-[#E5457F]"
      />
      <span className="text-sm text-gray-900">
        {label}
        <span className="block text-xs text-gray-500">{hint}</span>
      </span>
    </label>
  )
}
