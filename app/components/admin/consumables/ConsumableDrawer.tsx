'use client'

// แผงเพิ่ม/แก้สินค้าสิ้นเปลือง (เปิดจากหน้าคลังสินค้า)
// ข้อมูลสินค้าบันทึกด้วยปุ่มล่าง · สต็อกของสินค้าเดิมปรับทันทีด้วยปุ่มเพิ่ม/นำออก (ไม่รอปุ่มบันทึก)
// เพราะลูกค้าซื้อพร้อมกันได้ ฟอร์มจึงไม่ส่งยอดสต็อกทับ

import { useEffect, useId, useState } from 'react'
import { MinusIcon, PlusIcon, XIcon } from '@phosphor-icons/react'
import ImageUploadTile from '@/app/components/admin/costume-form/ImageUploadTile'
import type { ProductImage } from '@/app/components/admin/costume-form/types'
import { Segmented, primaryButtonClass, secondaryButtonClass } from '@/app/components/admin/ui'
import {
  LOW_STOCK,
  adjustConsumableStock,
  createConsumable,
  setConsumableRecommendAll,
  updateConsumable,
  type Consumable,
  type ConsumableStatus,
} from '@/utils/admin/consumables'

const MAX_IMAGES = 4

type Props = {
  item: Consumable | null // null = สินค้าใหม่
  categories: string[]
  onSaved: (message: string) => void
  onStockChanged: (id: string, stock: number) => void
  onClose: () => void
}

function toImages(urls: string[]): ProductImage[] {
  return urls.map((url) => ({ id: crypto.randomUUID(), previewUrl: url, uploadedUrl: url, uploading: false, error: null }))
}

const inputClass =
  'w-full rounded-xl border border-[#D5D9E0] bg-white px-3.5 py-2.5 text-sm text-[#263544] outline-none placeholder:text-[#9AA3AF] focus:border-[#263544] focus:ring-2 focus:ring-[#263544]/10'

export default function ConsumableDrawer({ item, categories, onSaved, onStockChanged, onClose }: Props) {
  const ids = useId()
  const [name, setName] = useState(item?.name ?? '')
  const [category, setCategory] = useState(item?.category ?? '')
  const [description, setDescription] = useState(item?.description ?? '')
  const [price, setPrice] = useState(item ? String(item.price) : '')
  const [initialStock, setInitialStock] = useState('0')
  const [hygiene, setHygiene] = useState(item?.hygiene ?? true)
  const [recommendAll, setRecommendAll] = useState(item?.recommendAll ?? false)
  const [status, setStatus] = useState<ConsumableStatus>(item?.status ?? 'active')
  const [images, setImages] = useState<ProductImage[]>(() => toImages(item?.imageUrls ?? []))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // ปรับสต็อก (เฉพาะสินค้าเดิม)
  const [stock, setStock] = useState(item?.stockQty ?? 0)
  const [delta, setDelta] = useState('')
  const [adjusting, setAdjusting] = useState(false)
  const [stockMessage, setStockMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const uploading = images.some((img) => img.uploading)
  const priceNum = Number(price)
  const stockNum = Number(initialStock)
  const nameError = name.trim() === '' ? 'กรุณากรอกชื่อสินค้า' : null
  const priceError = !(priceNum > 0) ? 'ราคาต้องมากกว่า 0' : null
  const stockError = !item && !(Number.isInteger(stockNum) && stockNum >= 0) ? 'สต็อกต้องเป็นจำนวนเต็ม 0 ขึ้นไป' : null
  const [touched, setTouched] = useState(false)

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
    setTouched(true)
    if (nameError || priceError || stockError || uploading) return
    setSaving(true)
    setError(null)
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
      return setError(saved.error ?? 'บันทึกไม่สำเร็จ')
    }
    // เปลี่ยนเฉพาะตอนค่าต่างจากเดิม · สินค้าใหม่บันทึกเฉพาะตอนติ๊ก
    if (recommendAll !== (item?.recommendAll ?? false)) {
      const { error: flagError } = await setConsumableRecommendAll(saved.id, recommendAll)
      if (flagError) {
        setSaving(false)
        return setError(flagError)
      }
    }
    setSaving(false)
    onSaved(item ? `บันทึก "${name.trim()}" แล้ว` : `เพิ่ม "${name.trim()}" แล้ว`)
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
    onStockChanged(item.id, next)
    setStockMessage({ ok: true, text: `${sign > 0 ? 'เพิ่ม' : 'นำออก'} ${n} ชิ้น · คงเหลือ ${next} ชิ้น` })
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${ids}-title`}
        className="flex h-full w-full max-w-lg flex-col bg-[#F5F4F8] shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[#E4E3EA] bg-white px-5 py-4">
          <h2 id={`${ids}-title`} className="text-lg font-bold text-[#263544]">
            {item ? 'แก้ไขสินค้า' : 'เพิ่มสินค้าใหม่'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-[#5B6472] transition hover:bg-[#F5F4F8] hover:text-[#263544]"
            aria-label="ปิด"
          >
            <XIcon size={20} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* รูป */}
          <section className="rounded-2xl border border-[#E4E3EA] bg-white p-4">
            <h3 className="text-sm font-semibold text-[#263544]">รูปสินค้า</h3>
            <p className="mt-0.5 text-xs text-[#6B7280]">สูงสุด {MAX_IMAGES} รูป รูปแรกเป็นรูปหลัก · JPG, PNG, WEBP ไม่เกิน 5 MB</p>
            <div className="mt-3 flex flex-wrap gap-3">
              {images.map((img) => (
                <ImageUploadTile key={img.id} image={img} onChange={(next) => upsertImage(img.id, next)} />
              ))}
              {images.length < MAX_IMAGES && (
                <ImageUploadTile key="add" image={null} onChange={(next) => next && upsertImage(null, next)} />
              )}
            </div>
          </section>

          {/* ข้อมูล */}
          <section className="space-y-3.5 rounded-2xl border border-[#E4E3EA] bg-white p-4">
            <div>
              <label htmlFor={`${ids}-name`} className="mb-1 block text-sm font-medium text-[#263544]">
                ชื่อสินค้า <span className="text-[#C92D67]">*</span>
              </label>
              <input
                id={`${ids}-name`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                placeholder="เช่น เน็ตคลุมผมสีดำ"
                className={inputClass}
                aria-invalid={touched && !!nameError}
              />
              {touched && nameError && <p className="mt-1 text-xs text-[#B42318]">{nameError}</p>}
            </div>

            <div>
              <label htmlFor={`${ids}-category`} className="mb-1 block text-sm font-medium text-[#263544]">
                หมวด
              </label>
              <input
                id={`${ids}-category`}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                list={`${ids}-categories`}
                maxLength={60}
                placeholder="เช่น แต่งหน้า, วิก, คอนแทคเลนส์"
                className={inputClass}
              />
              <datalist id={`${ids}-categories`}>
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor={`${ids}-desc`} className="mb-1 block text-sm font-medium text-[#263544]">
                รายละเอียด
              </label>
              <textarea
                id={`${ids}-desc`}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
                maxLength={2000}
                placeholder="ขนาด สี วิธีใช้ ข้อควรระวัง"
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={`${ids}-price`} className="mb-1 block text-sm font-medium text-[#263544]">
                  ราคา (บาท) <span className="text-[#C92D67]">*</span>
                </label>
                <input
                  id={`${ids}-price`}
                  type="number"
                  inputMode="decimal"
                  min={1}
                  step="any"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className={`${inputClass} tabular-nums`}
                  aria-invalid={touched && !!priceError}
                />
                {touched && priceError && <p className="mt-1 text-xs text-[#B42318]">{priceError}</p>}
              </div>

              {!item && (
                <div>
                  <label htmlFor={`${ids}-stock`} className="mb-1 block text-sm font-medium text-[#263544]">
                    สต็อกตั้งต้น
                  </label>
                  <input
                    id={`${ids}-stock`}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    value={initialStock}
                    onChange={(e) => setInitialStock(e.target.value)}
                    className={`${inputClass} tabular-nums`}
                    aria-invalid={touched && !!stockError}
                  />
                  {touched && stockError && <p className="mt-1 text-xs text-[#B42318]">{stockError}</p>}
                </div>
              )}
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-[#FAFAFC] p-3">
              <input
                type="checkbox"
                checked={hygiene}
                onChange={(e) => setHygiene(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#E5457F]"
              />
              <span className="text-sm text-[#263544]">
                แกะแล้วคืนไม่ได้
                <span className="block text-xs text-[#6B7280]">
                  เครื่องสำอาง คอนแทคเลนส์ เน็ตคลุมผม กาว และของใช้ส่วนตัว · ลูกค้าจะเห็นป้ายนี้ก่อนซื้อ
                </span>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-[#FAFAFC] p-3">
              <input
                type="checkbox"
                checked={recommendAll}
                onChange={(e) => setRecommendAll(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#E5457F]"
              />
              <span className="text-sm text-[#263544]">
                แนะนำกับทุกชุด
                <span className="block text-xs text-[#6B7280]">
                  แสดงใน &ldquo;ซื้อคู่กัน&rdquo; ของหน้าชุดที่ไม่ได้เลือกสินค้าไว้เอง เช่น เน็ตคลุมผม กาวติดวิก · ของหมดจะไม่แสดง
                </span>
              </span>
            </label>

            <div>
              <p className="mb-1.5 text-sm font-medium text-[#263544]">สถานะ</p>
              <Segmented
                label="สถานะการขาย"
                options={[
                  { value: 'active', label: 'เปิดขาย' },
                  { value: 'hidden', label: 'ซ่อน' },
                ]}
                value={status}
                onChange={setStatus}
              />
              <p className="mt-1 text-xs text-[#6B7280]">ซ่อน = ลูกค้าไม่เห็นและซื้อไม่ได้ ออเดอร์เดิมไม่เปลี่ยน</p>
            </div>
          </section>

          {/* สต็อก (สินค้าเดิม) */}
          {item && (
            <section className="rounded-2xl border border-[#E4E3EA] bg-white p-4">
              <div className="flex items-baseline justify-between">
                <h3 className="text-sm font-semibold text-[#263544]">สต็อก</h3>
                <p className="text-sm text-[#5B6472]">
                  คงเหลือ{' '}
                  <span
                    className={`text-xl font-bold tabular-nums ${
                      stock === 0 ? 'text-[#B42318]' : stock <= LOW_STOCK ? 'text-[#875200]' : 'text-[#263544]'
                    }`}
                  >
                    {stock}
                  </span>{' '}
                  ชิ้น
                </p>
              </div>
              <p className="mt-0.5 text-xs text-[#6B7280]">ปรับทันทีที่กด ไม่ต้องกดบันทึก · ของที่ลูกค้าจองไว้ถูกตัดออกแล้ว</p>
              <div className="mt-3 flex items-center gap-2">
                <label htmlFor={`${ids}-delta`} className="sr-only">
                  จำนวนที่ปรับ
                </label>
                <input
                  id={`${ids}-delta`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  value={delta}
                  onChange={(e) => setDelta(e.target.value)}
                  placeholder="จำนวน"
                  className={`${inputClass} w-28 tabular-nums`}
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
            </section>
          )}

          {error && (
            <p role="alert" className="rounded-xl bg-[#FDE8E8] px-4 py-3 text-sm text-[#B42318]">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E4E3EA] bg-white px-5 py-4">
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            ยกเลิก
          </button>
          <button type="button" onClick={handleSave} disabled={saving || uploading} className={primaryButtonClass}>
            {saving ? 'กำลังบันทึก…' : uploading ? 'รอรูปอัปโหลด…' : item ? 'บันทึก' : 'เพิ่มสินค้า'}
          </button>
        </div>
      </div>
    </div>
  )
}
