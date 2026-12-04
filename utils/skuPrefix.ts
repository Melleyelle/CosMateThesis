// utils/skuPrefix.ts
// กติการหัสอ้างอิงชุด — ต้องตรงกับ check constraint products_sku_prefix_format (Step 36)
//
// รูปแบบใหม่: <ชื่อย่อ 2–6 ตัว>-<สี> เช่น GANYU-BLUE → รหัสชุดจริง GANYU-BLUE-M-01
//   สีเลือกจากชุดสีเดียวกับตัวกรองหน้าลูกค้า (COLOR_OPTIONS) สะกดตรงกันทุกชุด
// รูปแบบเดิม: A–Z/0–9 ยาว 2–12 ไม่มีขีด เช่น NEZUKO — ชุดเก่าใช้ต่อได้ แต่ชุดใหม่ต้องเป็นรูปแบบใหม่
import { createClient } from '@/utils/client'
import { COLOR_OPTIONS } from '@/utils/customer/filterOptions'

export const SKU_NAME_MIN = 2
export const SKU_NAME_MAX = 6

/** สีที่ใช้ในรหัส: คีย์ของ COLOR_OPTIONS เป็นตัวพิมพ์ใหญ่ (BLUE, MULTICOLOR …) */
export const SKU_COLORS = COLOR_OPTIONS.map((c) => ({ code: c.key.toUpperCase(), label: c.label, hex: c.hex }))

const NAME_RE = `[A-Z0-9]{${SKU_NAME_MIN},${SKU_NAME_MAX}}`
export const SKU_PREFIX_PATTERN = new RegExp(`^${NAME_RE}-(${SKU_COLORS.map((c) => c.code).join('|')})$`)
const LEGACY_PATTERN = /^[A-Z0-9]{2,12}$/

/** ช่องชื่อย่อ: ตัวพิมพ์ใหญ่ ตัดทุกอย่างที่ไม่ใช่ A–Z, 0–9 (ช่องว่าง ขีด ภาษาไทย) ไม่เกิน 6 ตัว */
export function normalizeSkuName(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, SKU_NAME_MAX)
}

/** ชื่อย่ออัตโนมัติจากชื่อตัวละคร เช่น "Nezuko Kamado" → NEZUKO · ชื่อภาษาไทยได้ค่าว่าง */
export function skuNameFromCharacter(characterName: string): string {
  return normalizeSkuName(characterName)
}

export function composeSkuPrefix(name: string, color: string): string {
  return color ? `${name}-${color}` : name
}

/** แยกรหัสเป็นชื่อย่อ + สี (รหัสรูปแบบเดิมไม่มีขีด → สีว่าง) */
export function splitSkuPrefix(prefix: string): { name: string; color: string } {
  const i = prefix.indexOf('-')
  return i < 0 ? { name: prefix, color: '' } : { name: prefix.slice(0, i), color: prefix.slice(i + 1) }
}

export const isLegacySkuPrefix = (prefix: string) => LEGACY_PATTERN.test(prefix) && !prefix.includes('-')

/**
 * คืนข้อความ error ภาษาไทย หรือ null ถ้าผ่าน
 * legacyAllowed = รหัสเดิมของชุดที่กำลังแก้ — ใช้รหัสรูปแบบเดิมต่อได้ถ้าไม่ได้เปลี่ยน
 */
export function validateSkuPrefix(value: string, legacyAllowed?: string): string | null {
  if (!value) return 'กรุณากรอกรหัสอ้างอิงชุด'
  if (legacyAllowed && value === legacyAllowed && isLegacySkuPrefix(value)) return null
  const { name, color } = splitSkuPrefix(value)
  if (name.length < SKU_NAME_MIN) return `ชื่อย่อในรหัสต้องมีอย่างน้อย ${SKU_NAME_MIN} ตัว`
  if (!color) return 'กรุณาเลือกสีของรหัสอ้างอิงชุด'
  if (!SKU_PREFIX_PATTERN.test(value)) return `ชื่อย่อใช้ได้เฉพาะ A–Z และ 0–9 ยาว ${SKU_NAME_MIN}–${SKU_NAME_MAX} ตัว`
  return null
}

/** ตัวอย่างรหัสชุดจริงที่จะพิมพ์บนป้าย เช่น GANYU-BLUE-M-01 */
export function previewItemCode(prefix: string, size = 'M'): string {
  return `${prefix || 'GANYU-BLUE'}-${size}-01`
}

/**
 * รหัสอ้างอิงเปลี่ยน → เปลี่ยนรหัสชุดจริงที่ระบบตั้งจากรหัสเดิมให้ตามไปด้วย (เช่น GANYU-M-01 → GANYU-BLUE-M-01)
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

// ---------- เช็กซ้ำกับชุดอื่นในระบบ ----------

/** ชุดอื่นที่ใช้รหัสนี้อยู่แล้ว (ไม่นับชุดที่กำลังแก้) */
export async function findSkuOwner(prefix: string, excludeProductId?: string): Promise<{ id: string; name: string } | null> {
  const supabase = createClient()
  if (!supabase || !prefix) return null
  let query = supabase.from('products').select('id, name').eq('sku_prefix', prefix).limit(1)
  if (excludeProductId) query = query.neq('id', excludeProductId)
  const { data } = await query.maybeSingle()
  return data ? { id: String(data.id), name: data.name as string } : null
}

/** ซ้ำแล้ว → เสนอรหัสว่างตัวแรกโดยต่อเลขท้ายชื่อย่อ เช่น GANYU-BLUE → GANYU2-BLUE (ไม่เกิน 6 ตัว) */
export async function suggestFreeSku(name: string, color: string, excludeProductId?: string): Promise<string | null> {
  const supabase = createClient()
  if (!supabase || !name || !color) return null
  const candidates = [2, 3, 4, 5, 6, 7, 8, 9].map((n) => composeSkuPrefix(`${name.slice(0, SKU_NAME_MAX - 1)}${n}`, color))
  let query = supabase.from('products').select('sku_prefix').in('sku_prefix', candidates)
  if (excludeProductId) query = query.neq('id', excludeProductId)
  const { data } = await query
  const taken = new Set((data ?? []).map((r: { sku_prefix: string }) => r.sku_prefix))
  return candidates.find((c) => !taken.has(c)) ?? null
}
