// utils/skuPrefix.ts
// กติการหัสอ้างอิงชุด — ต้องตรงกับ check constraint products_sku_prefix_format (Step 55)
//
// ระบบออกรหัสเอง แอดมินไม่ต้องพิมพ์: <หมวด>-<เลขรัน 4 หลัก>-<สี> เช่น CP-0042-BLACK → ป้ายชุดจริง CP-0042-BLACK-M-01
//   · หมวดมาจากหมวดหมู่สินค้า (CP/FC/PS) · สีเลือกจากรายการเดียวกับตัวกรองหน้าลูกค้า (COLOR_OPTIONS)
//   · เลขรันขอจากฐานข้อมูลตอนกดบันทึก (reserve_sku_number) — ระหว่างกรอกฟอร์มใช้ XXXX แทน
//   · รหัสที่บันทึกแล้วห้ามเปลี่ยน เพราะป้ายติดชุดจริงไปแล้ว
//   · ชื่อย่อจากชื่อตัวละคร (เช่น DOCTOR) ไม่อยู่ในรหัส — แสดงคู่กันเพื่อให้คนอ่านรู้ว่าเป็นชุดอะไร
// รหัสรูปแบบเดิม (NEZUKO · GANYU-BLUE) ของชุดเก่ายังใช้ต่อได้
import { createClient } from '@/utils/client'
import { COLOR_OPTIONS } from '@/utils/customer/filterOptions'

/** สีที่ใช้ในรหัส: คีย์ของ COLOR_OPTIONS เป็นตัวพิมพ์ใหญ่ (BLUE, BLACK …) */
export const SKU_COLORS = COLOR_OPTIONS.map((c) => ({ code: c.key.toUpperCase(), label: c.label, hex: c.hex }))

/** หมวดหมู่สินค้า → ตัวย่อในรหัส */
export const SKU_CATEGORY_CODE = { cosplay: 'CP', fancy: 'FC', props_shoes: 'PS' } as const
export type SkuCategory = keyof typeof SKU_CATEGORY_CODE

/** ตำแหน่งเลขรันในรหัสระหว่างกรอกฟอร์ม (ยังไม่ได้ขอเลขจริง) */
export const SKU_NUMBER_PLACEHOLDER = 'XXXX'

const NICKNAME_MAX = 6
const COLOR_RE = SKU_COLORS.map((c) => c.code).join('|')
const DRAFT_PATTERN = new RegExp(`^(CP|FC|PS)-${SKU_NUMBER_PLACEHOLDER}-(${COLOR_RE})$`)
const LEGACY_PATTERN = /^[A-Z0-9]{2,12}$/

/** รหัสระหว่างกรอกฟอร์ม เช่น CP-XXXX-BLACK (ยังไม่เลือกสี → CP-XXXX) */
export function draftSkuPrefix(category: SkuCategory, color: string): string {
  const head = `${SKU_CATEGORY_CODE[category]}-${SKU_NUMBER_PLACEHOLDER}`
  return color ? `${head}-${color}` : head
}

/** สีในรหัส (ส่วนท้าย) · รหัสที่ไม่มีสีได้ค่าว่าง */
export function skuColorOf(prefix: string): string {
  const last = prefix.split('-').pop() ?? ''
  return SKU_COLORS.some((c) => c.code === last) ? last : ''
}

/** ใส่เลขรันจริงแทน XXXX เช่น (CP-XXXX-BLACK, 42) → CP-0042-BLACK */
export function finalizeSkuPrefix(draft: string, n: number): string {
  return draft.replace(SKU_NUMBER_PLACEHOLDER, String(n).padStart(4, '0'))
}

export const isLegacySkuPrefix = (prefix: string) => LEGACY_PATTERN.test(prefix) && !prefix.includes('-')

/** ชื่อย่อจากชื่อตัวละคร เช่น "Nezuko Kamado" → NEZUKO · ชื่อภาษาไทยได้ค่าว่าง (ไม่ใช่ส่วนของรหัส) */
export function skuNickname(characterName: string): string {
  return characterName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, NICKNAME_MAX)
}

/**
 * คืนข้อความ error ภาษาไทย หรือ null ถ้าผ่าน
 * savedSku = รหัสที่บันทึกไว้แล้ว (หน้าแก้ไข) — ล็อกไว้ จึงผ่านเสมอถ้าไม่เปลี่ยน
 */
export function validateSkuPrefix(value: string, savedSku?: string): string | null {
  if (savedSku && value === savedSku) return null
  if (!skuColorOf(value)) return 'กรุณาเลือกสีหลักของชุด (ใช้ในรหัสอ้างอิงชุด)'
  if (!DRAFT_PATTERN.test(value)) return 'รหัสอ้างอิงชุดไม่ถูกต้อง ลองเลือกหมวดหมู่สินค้าใหม่'
  return null
}

/** ตัวอย่างรหัสชุดจริงที่จะพิมพ์บนป้าย เช่น CP-0042-BLACK-M-01 */
export function previewItemCode(prefix: string, size = 'M'): string {
  return `${prefix || `CP-${SKU_NUMBER_PLACEHOLDER}-BLACK`}-${size}-01`
}

/** ขอเลขรันใหม่จากฐานข้อมูล (แอดมินเท่านั้น) · เรียกตอนกดบันทึกชุดใหม่ */
export async function reserveSkuNumber(): Promise<{ n: number | null; error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { n: null, error: 'Supabase ยังไม่ได้ถูกตั้งค่าใน environment ของโปรเจค' }
  const { data, error } = await supabase.rpc('reserve_sku_number')
  if (error) return { n: null, error: error.message }
  return typeof data === 'number' ? { n: data, error: null } : { n: null, error: 'ขอเลขรันของรหัสไม่สำเร็จ' }
}

/**
 * รหัสอ้างอิงเปลี่ยน → เปลี่ยนรหัสชุดจริงที่ระบบตั้งจากรหัสเดิมให้ตามไปด้วย (เช่น CP-XXXX-M-01 → CP-XXXX-BLACK-M-01)
 * canRetag ใช้กันชุดที่บันทึกแล้วในหน้าแก้ไข (ป้ายติดชุดจริงไปแล้ว ห้ามเปลี่ยน)
 */
export function retagItemCodes<T extends { itemCode: string }>(
  items: T[],
  oldPrefix: string,
  newPrefix: string,
  canRetag: (item: T) => boolean = () => true,
): T[] {
  if (oldPrefix === newPrefix) return items
  // ก่อนมีรหัส ระบบตั้งชุดเป็น ITEM-<ไซส์>-NN (ดู nextItemCode)
  const from = `${oldPrefix || 'ITEM'}-`
  const to = `${newPrefix || 'ITEM'}-`
  return items.map((item) =>
    canRetag(item) && item.itemCode.startsWith(from) ? { ...item, itemCode: to + item.itemCode.slice(from.length) } : item,
  )
}
