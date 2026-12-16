import { createClient } from '@/utils/client'
import { colorKeysOf } from '@/utils/customer/filterOptions'
import type { SizeRange } from '@/utils/customer/sizeFit'
import { fetchNewCostumeIds } from '@/utils/customer/deposits'

export type CatalogCostume = {
  id: string
  name: string
  characterName: string | null
  seriesName: string | null
  franchiseType: string | null
  costumeCategory: string | null
  /** หมวดที่ลูกค้าเห็น: props_shoes แยกเป็น props / shoes ตาม size_system (ไม่ต้องแก้ข้อมูลในฐาน) */
  browseCategory: string | null
  genderTag: string | null
  coverImageUrl: string | null
  createdAt: string
  sizes: string[]
  /** ไซส์ที่มีชุดพร้อมเช่าอย่างน้อย 1 ตัว — ใช้เช็กวันว่างรายไซส์ */
  rentableVariants: { id: string; size: string; range: SizeRange | null }[] // range ใช้หา "ไซส์ที่พอดีกับคุณ"
  colorKeys: string[]
  themeKeys: string[]
  minPrice: number | null // ราคาเช่าวันแรกที่ถูกที่สุดในทุกไซส์
  avgRating: number | null
  reviewCount: number
  /** Step 49 · ยังไม่มีตัวไหนคืนทุน = ป้าย "ชุดใหม่" (ลูกค้าใหม่อาจใช้มัดจำสมาชิกใหม่) */
  isNewCostume: boolean
}

type ProductVariantRow = {
  id: string
  size: string | null
  package_price: number | string | null
  product_items: { condition_status: string }[] | null
  size_charts: SizeChartRow | SizeChartRow[] | null
}

type SizeChartRow = {
  chest_in: number | string | null
  waist_in: number | string | null
  hip_in: number | string | null
  recommended_height_min: number | string | null
  recommended_height_max: number | string | null
}

type SizeMaxRow = {
  variant_id: string
  chest_max_in: number | string | null
  waist_max_in: number | string | null
  hip_max_in: number | string | null
}

const toNum = (v: number | string | null | undefined) => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

// ค่าต่ำสุด (size_charts ฝังมากับไซส์) + ค่าสูงสุด (Step 18 ดึงแยก) → ช่วงสัดส่วนของไซส์ · ไม่มีข้อมูลเลย = null
function sizeRangeOf(chart: ProductVariantRow['size_charts'], max: SizeMaxRow | undefined): SizeRange | null {
  const c = Array.isArray(chart) ? chart[0] : chart
  const r: SizeRange = {
    chestMin: toNum(c?.chest_in),
    chestMax: toNum(max?.chest_max_in),
    waistMin: toNum(c?.waist_in),
    waistMax: toNum(max?.waist_max_in),
    hipMin: toNum(c?.hip_in),
    hipMax: toNum(max?.hip_max_in),
    heightMin: toNum(c?.recommended_height_min),
    heightMax: toNum(c?.recommended_height_max),
  }
  return Object.values(r).some((v) => v !== null) ? r : null
}

type ProductRow = {
  id: string
  name: string
  character_name: string | null
  series_name: string | null
  franchise_type: string | null
  costume_category: string | null
  size_system: string | null
  gender_tag: string | null
  color_tags: string[] | null
  theme_tags: string[] | null
  cover_image_url: string | null
  created_at: string
  product_variants: ProductVariantRow[] | null
}

type ReviewRow = { product_id: string; rating: number | string }

/** พร็อพกับรองเท้าเก็บหมวดเดียวกัน (props_shoes) แต่ลูกค้าหาคนละแบบ → แยกด้วยระบบไซส์ */
export function browseCategoryOf(category: string | null, sizeSystem: string | null): string | null {
  if (category !== 'props_shoes') return category
  return sizeSystem === 'shoes' ? 'shoes' : 'props'
}

function stringArray(values: string[] | null): string[] {
  return Array.isArray(values) ? Array.from(new Set(values.filter((value) => typeof value === 'string' && value))) : []
}

export async function fetchCatalog(limit?: number): Promise<{ data: CatalogCostume[]; error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { data: [], error: 'Supabase ยังไม่ได้ถูกตั้งค่าใน environment ของโปรเจค' }

  let query = supabase
    .from('products')
    .select(
      `
      id, name, character_name, series_name, franchise_type, costume_category, size_system, gender_tag,
      color_tags, theme_tags, cover_image_url, created_at,
      product_variants (
        id, size, package_price, product_items ( condition_status ),
        size_charts ( chest_in, waist_in, hip_in, recommended_height_min, recommended_height_max )
      )
    `,
    )
    .eq('status', 'active')
    .order('created_at', { ascending: false })

  if (limit != null && Number.isFinite(limit) && limit > 0) query = query.limit(Math.floor(limit))

  const { data, error } = await query
  if (error) return { data: [], error: error.message }

  const products = (data ?? []) as unknown as ProductRow[]

  // ค่าสูงสุดของช่วงไซส์ (Step 18) — ยังไม่ได้รัน SQL ก็ไม่พัง ใช้ค่าต่ำสุดอย่างเดียว (เผื่อ ±1 นิ้ว)
  const maxByVariant = new Map<string, SizeMaxRow>()
  const variantIds = products.flatMap((p) => (p.product_variants ?? []).map((v) => v.id))
  if (variantIds.length > 0) {
    const { data: maxRows, error: maxError } = await supabase
      .from('size_charts')
      .select('variant_id, chest_max_in, waist_max_in, hip_max_in')
      .in('variant_id', variantIds)
    if (!maxError) for (const r of (maxRows ?? []) as SizeMaxRow[]) maxByVariant.set(r.variant_id, r)
  }

  const newCostumes = await fetchNewCostumeIds(products.map((product) => product.id))

  const ratings = new Map<string, { sum: number; count: number }>()
  if (products.length > 0) {
    const { data: reviews, error: reviewError } = await supabase
      .from('product_reviews')
      .select('product_id, rating')
      .in('product_id', products.map((product) => product.id))
      .eq('is_hidden', false)

    if (!reviewError) {
      for (const review of (reviews ?? []) as ReviewRow[]) {
        const rating = Number(review.rating)
        if (!Number.isFinite(rating)) continue
        const summary = ratings.get(review.product_id) ?? { sum: 0, count: 0 }
        summary.sum += rating
        summary.count += 1
        ratings.set(review.product_id, summary)
      }
    }
  }

  const mapped = products.map((product): CatalogCostume => {
    const variants = product.product_variants ?? []
    const prices = variants
      .filter((variant) => variant.package_price != null)
      .map((variant) => Number(variant.package_price))
      .filter((price) => Number.isFinite(price))
    const rating = ratings.get(product.id)
    const rentableVariants = variants
      .filter((variant) => (variant.product_items ?? []).some((item) => item.condition_status === 'available'))
      .filter((variant): variant is ProductVariantRow & { size: string } => !!variant.size)
      .map((variant) => ({
        id: variant.id,
        size: variant.size,
        range: sizeRangeOf(variant.size_charts, maxByVariant.get(variant.id)),
      }))

    return {
      id: product.id,
      name: product.name,
      characterName: product.character_name,
      seriesName: product.series_name,
      franchiseType: product.franchise_type,
      costumeCategory: product.costume_category,
      browseCategory: browseCategoryOf(product.costume_category, product.size_system),
      genderTag: product.gender_tag,
      coverImageUrl: product.cover_image_url,
      createdAt: product.created_at,
      sizes: Array.from(new Set(rentableVariants.map((variant) => variant.size))),
      rentableVariants,
      colorKeys: colorKeysOf(product.color_tags), // รองรับทั้งคีย์ (pink) และชื่อไทย (ชมพู) ที่บันทึกไว้แบบเก่า
      themeKeys: stringArray(product.theme_tags),
      minPrice: prices.length > 0 ? Math.min(...prices) : null,
      avgRating: rating && rating.count > 0 ? rating.sum / rating.count : null,
      reviewCount: rating?.count ?? 0,
      isNewCostume: newCostumes.has(product.id),
    }
  })

  return { data: mapped, error: null }
}

/**
 * วันที่ชุดจริงทุกตัวของไซส์ถูกจองไปใส่หมด (Step 31) ใช้กับตัวกรองหน้ารวมชุด
 * ไม่นับวันขนส่ง/ซัก และไม่สนว่าวันนั้นยังจองได้ไหม ตัวที่จองได้จริงตรวจอีกครั้งที่หน้าชุดและตอนจอง
 */
export async function fetchFullyWornDates(
  variantIds: string[],
  daysAhead: number,
): Promise<{ data: Map<string, Set<string>>; error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { data: new Map(), error: 'Supabase ยังไม่ได้ถูกตั้งค่าใน environment ของโปรเจค' }

  const ids = Array.from(new Set(variantIds))
  const { data, error } = await supabase.rpc('get_fully_worn_dates', { p_variant_ids: ids, p_days_ahead: daysAhead })
  if (error) return { data: new Map(), error: error.message }

  const result = new Map(ids.map((id) => [id, new Set<string>()]))
  for (const row of (data ?? []) as { variant_id: string; worn_date: string }[]) {
    result.get(row.variant_id)?.add(String(row.worn_date).slice(0, 10))
  }
  return { data: result, error: null }
}