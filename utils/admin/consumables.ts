import { createClient } from '@/utils/client'

// สินค้าสิ้นเปลืองที่ร้านขายขาด (Step 44) · หน้าแอดมิน /admin/consumables
// เพิ่ม/แก้ข้อมูลผ่านตารางตรง (RLS ให้เฉพาะแอดมิน) · สต็อกปรับผ่าน admin_adjust_consumable_stock เท่านั้น
// เพราะลูกค้าตัดสต็อกพร้อมกันได้ การเขียนทับยอดจากฟอร์มจะทำให้ยอดที่ขายไประหว่างนั้นหาย

export type ConsumableStatus = 'active' | 'hidden'

export type Consumable = {
  id: string
  name: string
  description: string | null
  category: string | null
  imageUrls: string[]
  price: number
  stockQty: number
  status: ConsumableStatus
  hygiene: boolean
  recommendAll: boolean // แนะนำในหน้าชุดทุกชุดที่ไม่ได้ผูกสินค้าไว้ (Step 45) · ยังไม่ได้รัน SQL = false
  updatedAt: string
  soldQty: number // ขายแล้ว (ไม่นับออเดอร์ยกเลิก/หมดอายุ และหักชิ้นที่คืนเงิน)
  orderCount: number // จำนวนออเดอร์ที่เคยมีสินค้านี้ (รวมที่ยกเลิก) · มี = ห้ามลบ
}

export type ConsumableInput = {
  name: string
  description: string
  category: string
  imageUrls: string[]
  price: number
  status: ConsumableStatus
  hygiene: boolean
}

// สต็อกเท่านี้หรือน้อยกว่า = ใกล้หมด
export const LOW_STOCK = 5

/** หมวดที่เคยใช้ (ไม่ซ้ำ เรียงตามตัวอักษรไทย) — ตัวเลือกให้พิมพ์ต่อในฟอร์ม */
export function categoriesOf(items: Consumable[]): string[] {
  return [...new Set(items.map((c) => c.category?.trim()).filter((c): c is string => !!c))].sort((a, b) =>
    a.localeCompare(b, 'th'),
  )
}

type Row = {
  id: string
  name: string
  description: string | null
  category: string | null
  image_urls: string[] | null
  price: number | string
  stock_qty: number
  status: ConsumableStatus
  hygiene: boolean
  updated_at: string
}

const NOT_MIGRATED = /consumables|admin_consumable_sales|admin_adjust_consumable_stock/

const ERRORS: Record<string, string> = {
  NOT_ADMIN: 'บัญชีนี้ไม่มีสิทธิ์แอดมิน',
  INSUFFICIENT_STOCK: 'ลดสต็อกเกินจำนวนที่มีอยู่',
  INVALID_QTY: 'จำนวนที่ปรับต้องไม่เป็น 0 และไม่เกิน 10,000',
  NOT_FOUND: 'ไม่พบสินค้านี้แล้ว อาจถูกลบไปก่อน',
  consumables_price_check: 'ราคาต้องมากกว่า 0',
  consumables_name_check: 'กรุณากรอกชื่อสินค้า',
}

export function translateConsumableError(message: string | null | undefined): string {
  if (!message) return 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ'
  for (const [code, text] of Object.entries(ERRORS)) {
    if (message.includes(code)) return text
  }
  if (NOT_MIGRATED.test(message) && /does not exist|schema cache/.test(message)) {
    return 'ฐานข้อมูลยังไม่มีระบบขายสินค้า กรุณารัน SQL Step 44 ก่อน'
  }
  return `เกิดข้อผิดพลาด: ${message}`
}

export async function fetchConsumables(): Promise<{ data: Consumable[]; error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { data: [], error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }

  const [itemsRes, salesRes, recommendRes] = await Promise.all([
    supabase
      .from('consumables')
      .select('id, name, description, category, image_urls, price, stock_qty, status, hygiene, updated_at')
      .order('name'),
    supabase.rpc('admin_consumable_sales'),
    // แยก query: ยังไม่ได้รัน Step 45 หน้าคลังสินค้ายังใช้ได้
    supabase.from('consumables').select('id, recommend_all'),
  ])

  if (itemsRes.error) return { data: [], error: translateConsumableError(itemsRes.error.message) }
  if (salesRes.error) return { data: [], error: translateConsumableError(salesRes.error.message) }

  const sales = new Map<string, { sold: number; orders: number }>()
  for (const s of (salesRes.data ?? []) as { consumable_id: string; sold_qty: number; order_count: number }[]) {
    sales.set(s.consumable_id, { sold: Number(s.sold_qty), orders: Number(s.order_count) })
  }

  const recommended = new Set(
    recommendRes.error ? [] : ((recommendRes.data ?? []) as { id: string; recommend_all: boolean }[]).filter((r) => r.recommend_all).map((r) => r.id),
  )

  return {
    data: ((itemsRes.data ?? []) as Row[]).map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      category: r.category,
      imageUrls: r.image_urls ?? [],
      price: Number(r.price),
      stockQty: r.stock_qty,
      status: r.status,
      hygiene: r.hygiene,
      recommendAll: recommended.has(r.id),
      updatedAt: r.updated_at,
      soldQty: sales.get(r.id)?.sold ?? 0,
      orderCount: sales.get(r.id)?.orders ?? 0,
    })),
    error: null,
  }
}

function toRow(input: ConsumableInput) {
  return {
    name: input.name.trim(),
    description: input.description.trim() || null,
    category: input.category.trim() || null,
    image_urls: input.imageUrls,
    price: input.price,
    status: input.status,
    hygiene: input.hygiene,
    updated_at: new Date().toISOString(),
  }
}

// สินค้าใหม่: ใส่สต็อกตั้งต้นได้ตรง ๆ (ยังไม่มีใครซื้อได้)
export async function createConsumable(
  input: ConsumableInput,
  initialStock: number,
): Promise<{ id: string | null; error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { id: null, error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { data, error } = await supabase
    .from('consumables')
    .insert({ ...toRow(input), stock_qty: initialStock })
    .select('id')
    .single()
  if (error) return { id: null, error: translateConsumableError(error.message) }
  return { id: (data as { id: string }).id, error: null }
}

// ติ๊ก "แนะนำกับทุกชุด" (Step 45) · บันทึกแยกจากข้อมูลสินค้า ยังไม่ได้รัน SQL แค่ช่องนี้บันทึกไม่ได้
export async function setConsumableRecommendAll(id: string, value: boolean): Promise<{ error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { error } = await supabase.from('consumables').update({ recommend_all: value }).eq('id', id)
  if (!error) return { error: null }
  return {
    error: /recommend_all/.test(error.message)
      ? 'บันทึกข้อมูลสินค้าแล้ว แต่ช่อง "แนะนำกับทุกชุด" ต้องรัน SQL Step 45 ก่อน'
      : translateConsumableError(error.message),
  }
}

// แก้ข้อมูล (ไม่แตะสต็อก) · ปรับสต็อกแยกด้วย adjustConsumableStock
export async function updateConsumable(id: string, input: ConsumableInput): Promise<{ error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { error } = await supabase.from('consumables').update(toRow(input)).eq('id', id)
  return { error: error ? translateConsumableError(error.message) : null }
}

export async function setConsumableStatus(id: string, status: ConsumableStatus): Promise<{ error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { error } = await supabase
    .from('consumables')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id)
  return { error: error ? translateConsumableError(error.message) : null }
}

export async function adjustConsumableStock(
  id: string,
  delta: number,
): Promise<{ stock: number | null; error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { stock: null, error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { data, error } = await supabase.rpc('admin_adjust_consumable_stock', { p_id: id, p_delta: delta })
  if (error) return { stock: null, error: translateConsumableError(error.message) }
  return { stock: Number(data), error: null }
}

// ลบได้เฉพาะสินค้าที่ไม่เคยอยู่ในออเดอร์ (หน้าเว็บเช็ก orderCount ก่อน) · เคยขายแล้วให้ซ่อนแทน
// เพื่อไม่ให้รีวิวหายไปด้วย (consumable_reviews ลบตามสินค้า)
export async function deleteConsumable(id: string): Promise<{ error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { error } = await supabase.from('consumables').delete().eq('id', id)
  return { error: error ? translateConsumableError(error.message) : null }
}
