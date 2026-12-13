import { createClient } from '@/utils/client'

// หน้าร้านสินค้าสิ้นเปลือง (Step 44) · RLS ให้ลูกค้าเห็นเฉพาะสินค้า status = 'active'

export type ShopItem = {
  id: string
  name: string
  description: string | null
  category: string | null
  imageUrls: string[]
  price: number
  stockQty: number
  hygiene: boolean
  avgRating: number | null
  reviewCount: number
  createdAt: string
}

export type ShopReview = {
  id: string
  rating: number
  comment: string | null
  imageUrls: string[]
  reviewerName: string
  createdAt: string
}

type Row = {
  id: string
  name: string
  description: string | null
  category: string | null
  image_urls: string[] | null
  price: number | string
  stock_qty: number
  hygiene: boolean
  created_at: string
}

const COLUMNS = 'id, name, description, category, image_urls, price, stock_qty, hygiene, created_at'

function notReady(message: string) {
  return /consumable/.test(message) && /does not exist|schema cache/.test(message)
}

async function ratingsOf(ids: string[]) {
  const map = new Map<string, { avg: number; count: number }>()
  const supabase = createClient()
  if (!supabase || ids.length === 0) return map
  const { data } = await supabase
    .from('consumable_rating_summary')
    .select('consumable_id, review_count, avg_rating')
    .in('consumable_id', ids)
  for (const r of (data ?? []) as { consumable_id: string; review_count: number; avg_rating: number | string }[]) {
    map.set(r.consumable_id, { avg: Number(r.avg_rating), count: r.review_count })
  }
  return map
}

function toItem(r: Row, rating?: { avg: number; count: number }): ShopItem {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    category: r.category,
    imageUrls: r.image_urls ?? [],
    price: Number(r.price),
    stockQty: r.stock_qty,
    hygiene: r.hygiene,
    avgRating: rating ? rating.avg : null,
    reviewCount: rating?.count ?? 0,
    createdAt: r.created_at,
  }
}

export async function fetchShopItems(): Promise<{ data: ShopItem[]; error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { data: [], error: 'ระบบยังไม่พร้อมใช้งาน' }
  const { data, error } = await supabase.from('consumables').select(COLUMNS).eq('status', 'active')
  if (error) return { data: [], error: notReady(error.message) ? 'ร้านยังไม่เปิดขายสินค้า' : 'โหลดสินค้าไม่สำเร็จ ลองใหม่อีกครั้ง' }
  const rows = (data ?? []) as Row[]
  const ratings = await ratingsOf(rows.map((r) => r.id))
  return { data: rows.map((r) => toItem(r, ratings.get(r.id))), error: null }
}

// ใช้ทั้งหน้าสินค้าและตะกร้า (ตรวจราคา/สต็อกล่าสุด) · id ที่ถูกซ่อนหรือลบจะไม่กลับมา
export async function fetchShopItemsByIds(ids: string[]): Promise<{ data: ShopItem[]; error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { data: [], error: 'ระบบยังไม่พร้อมใช้งาน' }
  if (ids.length === 0) return { data: [], error: null }
  const { data, error } = await supabase.from('consumables').select(COLUMNS).eq('status', 'active').in('id', ids)
  if (error) return { data: [], error: 'โหลดสินค้าไม่สำเร็จ ลองใหม่อีกครั้ง' }
  const rows = (data ?? []) as Row[]
  const ratings = await ratingsOf(rows.map((r) => r.id))
  return { data: rows.map((r) => toItem(r, ratings.get(r.id))), error: null }
}

// สินค้าที่แอดมินติ๊ก "แนะนำกับทุกชุด" (Step 45) และยังมีของ · ยังไม่ได้รัน Step 45 = ว่าง
export async function fetchRecommendedForAll(limit: number): Promise<ShopItem[]> {
  const supabase = createClient()
  if (!supabase) return []
  const { data, error } = await supabase
    .from('consumables')
    .select(COLUMNS)
    .eq('status', 'active')
    .eq('recommend_all', true)
    .gt('stock_qty', 0)
    .order('updated_at', { ascending: false })
    .limit(limit)
  if (error) return []
  const rows = (data ?? []) as Row[]
  const ratings = await ratingsOf(rows.map((r) => r.id))
  return rows.map((r) => toItem(r, ratings.get(r.id)))
}

export async function fetchShopReviews(consumableId: string): Promise<ShopReview[]> {
  const supabase = createClient()
  if (!supabase) return []
  const { data } = await supabase
    .from('consumable_reviews')
    .select('id, rating, comment, image_urls, reviewer_name, created_at')
    .eq('consumable_id', consumableId)
    .order('created_at', { ascending: false })
    .limit(50)
  return ((data ?? []) as {
    id: string
    rating: number
    comment: string | null
    image_urls: string[] | null
    reviewer_name: string
    created_at: string
  }[]).map((r) => ({
    id: r.id,
    rating: r.rating,
    comment: r.comment,
    imageUrls: r.image_urls ?? [],
    reviewerName: r.reviewer_name,
    createdAt: r.created_at,
  }))
}
