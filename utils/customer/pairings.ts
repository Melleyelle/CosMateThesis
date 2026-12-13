import { createClient } from '@/utils/client'
import { fetchRatingSummaries } from '@/utils/customer/reviews'
import { fetchRecommendedForAll, fetchShopItemsByIds, type ShopItem } from '@/utils/customer/shop'

// "ซื้อคู่กัน" ในหน้าชุด (Step 45) · แสดงผลอย่างเดียว การเพิ่มลงตะกร้าใช้ตะกร้าเดิม
// ลำดับ: คู่ที่แอดมินผูกไว้ → ไม่มีพร็อพที่ผูก = พร็อพเรื่อง/ตัวละครเดียวกัน → ไม่มีสินค้าที่ผูก = สินค้า "แนะนำกับทุกชุด"
// ยังไม่ได้รัน Step 45 → ไม่มีคู่ที่ผูก ระบบยังเติมพร็อพเรื่องเดียวกันให้ได้

export const MAX_PAIRED = 4

export type PairedPropVariant = { id: string; size: string; price: number; availableUnits: number }

export type PairedProp = {
  id: string
  name: string
  coverImageUrl: string | null
  minPrice: number
  variants: PairedPropVariant[] // เฉพาะไซส์ที่มีตัวพร้อมเช่า
  // มีรองเท้าผูกในสิ่งที่ได้รับ (Step 19) → ต้องเลือกไซส์รองเท้าในหน้าพร็อพ เพิ่มลงตะกร้าจากที่นี่ไม่ได้
  hasSetShoes: boolean
  avgRating: number | null
  reviewCount: number
}

export type Pairings = { props: PairedProp[]; goods: ShopItem[]; curated: { props: boolean; goods: boolean } }

type PropRow = {
  id: string
  name: string
  cover_image_url: string | null
  product_variants: { id: string; size: string; package_price: number | string | null; product_items: { condition_status: string }[] | null }[] | null
}

const PROP_COLUMNS = 'id, name, cover_image_url, product_variants ( id, size, package_price, product_items ( condition_status ) )'

// ilike แบบตรงตัว (ไม่ให้ % _ ในชื่อกลายเป็น wildcard)
const exact = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)

async function fetchProps(ids: string[] | null, match: { series: string | null; character: string | null }, exclude: Set<string>) {
  const supabase = createClient()
  if (!supabase) return []

  let rows: PropRow[] = []
  if (ids) {
    if (ids.length === 0) return []
    const { data } = await supabase.from('products').select(PROP_COLUMNS).eq('status', 'active').in('id', ids)
    const byId = new Map(((data ?? []) as unknown as PropRow[]).map((r) => [r.id, r]))
    rows = ids.flatMap((id) => byId.get(id) ?? [])
  } else {
    // ตรงชื่อตัวละครมาก่อนตรงชื่อเรื่อง
    const queries = [match.character, match.series]
      .map((v, i) => ({ value: v?.trim(), column: i === 0 ? 'character_name' : 'series_name' }))
      .filter((q): q is { value: string; column: string } => !!q.value)
      .map((q) =>
        supabase
          .from('products')
          .select(PROP_COLUMNS)
          .eq('status', 'active')
          .eq('costume_category', 'props_shoes')
          .ilike(q.column, exact(q.value))
          .order('created_at', { ascending: false })
          .limit(MAX_PAIRED + exclude.size),
      )
    const results = await Promise.all(queries)
    const seen = new Set<string>()
    for (const { data } of results) {
      for (const r of (data ?? []) as unknown as PropRow[]) {
        if (!seen.has(r.id)) {
          seen.add(r.id)
          rows.push(r)
        }
      }
    }
  }

  const props = rows
    .filter((r) => !exclude.has(r.id))
    .map((r) => {
      const variants = (r.product_variants ?? [])
        .map((v) => ({
          id: v.id,
          size: v.size,
          price: Number(v.package_price ?? 0),
          availableUnits: (v.product_items ?? []).filter((i) => i.condition_status === 'available').length,
        }))
        .filter((v) => v.availableUnits > 0)
      return { row: r, variants }
    })
    .filter((p) => p.variants.length > 0)
    .slice(0, MAX_PAIRED)
  if (props.length === 0) return []

  const propIds = props.map((p) => p.row.id)
  const [ratings, shoesRes] = await Promise.all([
    fetchRatingSummaries(propIds),
    supabase.from('product_inclusions').select('product_id').in('product_id', propIds).not('shoe_product_id', 'is', null),
  ])
  // ยังไม่ได้รัน Step 19 = ไม่มีคอลัมน์ shoe_product_id = ไม่มีรองเท้าผูก
  const withShoes = new Set(shoesRes.error ? [] : (shoesRes.data ?? []).map((r) => r.product_id as string))

  return props.map(({ row, variants }): PairedProp => ({
    id: row.id,
    name: row.name,
    coverImageUrl: row.cover_image_url,
    minPrice: Math.min(...variants.map((v) => v.price)),
    variants,
    hasSetShoes: withShoes.has(row.id),
    avgRating: ratings[row.id]?.avgRating ?? null,
    reviewCount: ratings[row.id]?.reviewCount ?? 0,
  }))
}

async function fetchGoods(ids: string[] | null): Promise<ShopItem[]> {
  if (!ids) return fetchRecommendedForAll(MAX_PAIRED)
  const { data } = await fetchShopItemsByIds(ids)
  const byId = new Map(data.map((g) => [g.id, g]))
  return ids.flatMap((id) => byId.get(id) ?? []).filter((g) => g.stockQty > 0).slice(0, MAX_PAIRED)
}

export async function fetchPairings(costume: {
  id: string
  seriesName: string | null
  characterName: string | null
  excludeProductIds?: string[] // เช่น รองเท้าที่มากับชุดอยู่แล้ว
}): Promise<Pairings> {
  const supabase = createClient()
  const empty: Pairings = { props: [], goods: [], curated: { props: false, goods: false } }
  if (!supabase) return empty

  const { data, error } = await supabase
    .from('product_pairings')
    .select('paired_product_id, consumable_id')
    .eq('product_id', costume.id)
    .order('display_order')
  const rows = error ? [] : ((data ?? []) as { paired_product_id: string | null; consumable_id: string | null }[])
  const propIds = rows.flatMap((r) => r.paired_product_id ?? [])
  const goodsIds = rows.flatMap((r) => r.consumable_id ?? [])

  const exclude = new Set([costume.id, ...(costume.excludeProductIds ?? [])])
  const [props, goods] = await Promise.all([
    fetchProps(propIds.length > 0 ? propIds : null, { series: costume.seriesName, character: costume.characterName }, exclude),
    fetchGoods(goodsIds.length > 0 ? goodsIds : null),
  ])
  return { props, goods, curated: { props: propIds.length > 0, goods: goodsIds.length > 0 } }
}
