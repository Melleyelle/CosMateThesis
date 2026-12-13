import { createClient } from '@/utils/client'

// "ซื้อคู่กัน" ของชุดหนึ่ง (Step 45) · แอดมินเลือกพร็อพเช่า (หมวด props_shoes) และสินค้าซื้อขาด
// บันทึกทั้งชุดด้วย admin_set_product_pairings (ลบของเดิม แล้วใส่ใหม่ตามลำดับ)

export const MAX_PAIRINGS = 8 // ต้องตรงกับ admin_set_product_pairings

export type PairingOption = { id: string; name: string; imageUrl: string | null; hidden: boolean }

export type PairingState = {
  propOptions: PairingOption[]
  goodsOptions: PairingOption[]
  propIds: string[]
  goodsIds: string[]
  error: string | null
}

const NOT_MIGRATED = /product_pairings|admin_set_product_pairings|recommend_all/

function translate(message: string): string {
  if (message.includes('NOT_ADMIN')) return 'บัญชีนี้ไม่มีสิทธิ์แอดมิน'
  if (message.includes('PRODUCT_NOT_FOUND')) return 'ไม่พบชุดนี้ในระบบแล้ว'
  if (message.includes('TOO_MANY_PAIRINGS')) return `เลือกได้ไม่เกิน ${MAX_PAIRINGS} รายการต่อประเภท`
  if (message.includes('SELF_PAIRING')) return 'แนะนำชุดตัวเองไม่ได้'
  if (NOT_MIGRATED.test(message) && /does not exist|schema cache|Could not find/.test(message)) {
    return 'ฐานข้อมูลยังไม่มีระบบซื้อคู่กัน กรุณารัน SQL Step 45 ก่อน'
  }
  return `เกิดข้อผิดพลาด: ${message}`
}

export async function fetchPairingState(productId: string): Promise<PairingState> {
  const empty: PairingState = { propOptions: [], goodsOptions: [], propIds: [], goodsIds: [], error: null }
  const supabase = createClient()
  if (!supabase) return { ...empty, error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }

  const [pairRes, propRes, goodsRes] = await Promise.all([
    supabase.from('product_pairings').select('paired_product_id, consumable_id').eq('product_id', productId).order('display_order'),
    supabase
      .from('products')
      .select('id, name, cover_image_url, status')
      .eq('costume_category', 'props_shoes')
      .neq('id', productId)
      .order('name'),
    supabase.from('consumables').select('id, name, image_urls, status').order('name'),
  ])
  if (pairRes.error) return { ...empty, error: translate(pairRes.error.message) }

  const rows = (pairRes.data ?? []) as { paired_product_id: string | null; consumable_id: string | null }[]
  return {
    propOptions: ((propRes.data ?? []) as { id: string; name: string; cover_image_url: string | null; status: string }[]).map((p) => ({
      id: p.id,
      name: p.name,
      imageUrl: p.cover_image_url,
      hidden: p.status !== 'active',
    })),
    goodsOptions: ((goodsRes.data ?? []) as { id: string; name: string; image_urls: string[] | null; status: string }[]).map((g) => ({
      id: g.id,
      name: g.name,
      imageUrl: g.image_urls?.[0] ?? null,
      hidden: g.status !== 'active',
    })),
    propIds: rows.flatMap((r) => r.paired_product_id ?? []),
    goodsIds: rows.flatMap((r) => r.consumable_id ?? []),
    error: propRes.error || goodsRes.error ? translate((propRes.error ?? goodsRes.error)!.message) : null,
  }
}

export async function savePairings(productId: string, propIds: string[], goodsIds: string[]): Promise<{ error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { error } = await supabase.rpc('admin_set_product_pairings', {
    p_product_id: productId,
    p_product_ids: propIds,
    p_consumable_ids: goodsIds,
  })
  return { error: error ? translate(error.message) : null }
}
