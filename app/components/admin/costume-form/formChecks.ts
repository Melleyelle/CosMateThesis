// ส่วนของฟอร์มเพิ่ม/แก้ไขชุด เรียงตามลำดับการกรอก + ตัวเช็กว่าแต่ละส่วนยังขาดอะไร
// ใช้ทั้งแถบความคืบหน้า (FormProgress) และตอนกดบันทึก — กติกาเดียวกัน ไม่ต้องเขียนซ้ำในสองหน้า
import type { CostumeFormData } from './types'
import { pricingProblem } from '@/utils/rentalTiers'
import { validateShoeInclusion } from '@/utils/saveInclusionPrices'
import { validateSizeRanges } from '@/utils/sizeDefaults'
import { validateSkuPrefix } from '@/utils/skuPrefix'

export type SectionId = 'info' | 'images' | 'sizes' | 'pricing' | 'inclusions' | 'tags'

export const FORM_SECTIONS: { id: SectionId; label: string; required: boolean }[] = [
  { id: 'info', label: 'ข้อมูลชุด', required: true },
  { id: 'images', label: 'รูปภาพ', required: true },
  { id: 'sizes', label: 'ไซส์และสต็อก', required: true },
  { id: 'pricing', label: 'ต้นทุน ค่าเช่า และมัดจำ', required: true },
  { id: 'inclusions', label: 'สิ่งที่รวมอยู่ในชุด', required: false },
  { id: 'tags', label: 'แท็กช่วยค้นหา', required: false },
]

export type SectionProblems = Record<SectionId, string | null>

export function sectionProblems(
  f: CostumeFormData,
  // requireCost: ชุดใหม่ หรือชุดเดิมที่เคยกรอกต้นทุนแล้ว (Step 47)
  opts: { originalSku?: string; pricingConfigError?: string | null; requireCost?: boolean } = {},
): SectionProblems {
  const info = !f.basicInfo.name.trim()
    ? 'กรุณากรอกชื่อชุด'
    : validateSkuPrefix(f.basicInfo.skuPrefix, opts.originalSku)

  const images = !f.coverImage?.uploadedUrl
    ? f.coverImage?.uploading
      ? 'รอให้รูปหน้าปกอัปโหลดเสร็จก่อน'
      : 'กรุณาอัปโหลดรูปหน้าปก'
    : f.images.some((img) => img.uploading)
      ? 'รอให้รูปประกอบอัปโหลดเสร็จก่อน'
      : null

  const codes = f.items.map((i) => i.itemCode.trim())
  const sizes =
    f.variants.length === 0
      ? 'กรุณาเลือกอย่างน้อย 1 ไซส์'
      : f.items.length === 0
        ? 'กรุณาใส่จำนวนชุดที่มีอย่างน้อย 1 ตัว'
        : codes.some((c) => !c) || new Set(codes).size !== codes.length
          ? 'รหัสชุดจริงต้องไม่ว่างและต้องไม่ซ้ำกัน'
          : validateSizeRanges(f.variants)

  const pricing = opts.pricingConfigError
    ? 'ยังไม่ได้รัน SQL Step 25 จึงบันทึกค่าเช่าแบบใหม่ไม่ได้'
    : pricingProblem(f.pricing, { requireCost: opts.requireCost })

  return {
    info,
    images,
    sizes,
    pricing,
    inclusions: validateShoeInclusion(f.inclusions),
    tags: null,
  }
}

/** ส่วนแรก (ตามลำดับการกรอก) ที่ยังมีปัญหา — ใช้เลื่อนไปหาตอนกดบันทึก */
export function firstProblem(problems: SectionProblems): SectionId | null {
  return FORM_SECTIONS.find((s) => problems[s.id])?.id ?? null
}

/** ส่วนที่ไม่บังคับ: ถือว่า "กรอกแล้ว" เมื่อมีข้อมูล (ใช้แสดง ✓ ในแถบความคืบหน้า) */
export function sectionFilled(f: CostumeFormData, id: SectionId): boolean {
  if (id === 'inclusions') return f.inclusions.length > 0
  if (id === 'tags') return f.basicInfo.themeTags.length > 0
  return true
}
