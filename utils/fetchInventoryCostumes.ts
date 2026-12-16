import { createClient } from '@/utils/client'
import type { InventoryCostume, InventoryUnit } from '@/app/components/admin/inventory/CostumeCard'
import type { DateRange } from '@/app/components/admin/inventory/DateRangeFilter'

// ดึงรายการชุดทั้งหมดสำหรับหน้าคลังชุด พร้อมสรุปสต็อกและราคาเริ่มต้นต่อชุด
// ต้องเรียกจากฝั่งแอดมินเท่านั้น (RLS ยอมให้แอดมินเห็นชุด inactive ด้วย ผู้ใช้ทั่วไปจะเห็นแค่ active)
export async function fetchInventoryCostumes(dateRange: DateRange): Promise<{
  data: InventoryCostume[]
  error: string | null
}> {
  const supabase = createClient()
  if (!supabase) {
    return { data: [], error: 'Supabase ยังไม่ได้ถูกตั้งค่าใน environment ของโปรเจค' }
  }

  let query = supabase
    .from('products')
    .select(
      `
      id, name, character_name, series_name, franchise_type, costume_category,
      cover_image_url, status, created_at, cost_price,
      product_variants (
        package_price,
        product_items ( condition_status )
      )
    `,
    )
    .order('created_at', { ascending: false })

  // กรองตามวันที่อัปโหลด (created_at) — to ต้องบวก 1 วันเพื่อให้รวมทั้งวันสุดท้ายที่เลือก
  if (dateRange.from) {
    query = query.gte('created_at', dateRange.from)
  }
  if (dateRange.to) {
    const toExclusive = new Date(dateRange.to)
    toExclusive.setDate(toExclusive.getDate() + 1)
    query = query.lt('created_at', toExclusive.toISOString().slice(0, 10))
  }

  // สถิติชุดจริงรายตัว (Step 47) — ยังไม่ได้รัน SQL ก็ยังเปิดหน้าคลังได้ แค่ไม่มีข้อมูลคืนทุน
  const [{ data, error }, statsRes] = await Promise.all([query, supabase.rpc('admin_inventory_unit_stats')])

  if (error) {
    return { data: [], error: error.message }
  }

  type StatRow = {
    product_id: string
    item_id: string
    item_code: string
    size: string
    condition_status: string
    completed_rentals: number
    rental_income: number | string
    net_risk: number | string | null
    recovered: boolean
  }
  const unitsByProduct = new Map<string, InventoryUnit[]>()
  for (const r of (statsRes.error ? [] : (statsRes.data ?? [])) as StatRow[]) {
    const list = unitsByProduct.get(r.product_id) ?? []
    list.push({
      id: r.item_id,
      code: r.item_code,
      size: r.size,
      condition: r.condition_status,
      completed: r.completed_rentals,
      income: Number(r.rental_income),
      netRisk: r.net_risk == null ? null : Number(r.net_risk),
      recovered: r.recovered === true,
    })
    unitsByProduct.set(r.product_id, list)
  }

  const mapped: InventoryCostume[] = (data ?? []).map((p) => {
    const variants = p.product_variants ?? []
    const allItems = variants.flatMap((v) => v.product_items ?? [])
    const prices = variants.map((v) => v.package_price).filter((n): n is number => n !== null)

    return {
      id: p.id,
      name: p.name,
      characterName: p.character_name,
      seriesName: p.series_name,
      franchiseType: p.franchise_type,
      costumeCategory: p.costume_category,
      coverImageUrl: p.cover_image_url,
      status: p.status,
      createdAt: p.created_at,
      totalUnits: allItems.length,
      availableUnits: allItems.filter((i) => i.condition_status === 'available').length,
      minPrice: prices.length > 0 ? Math.min(...prices) : null,
      costPrice: p.cost_price == null ? null : Number(p.cost_price),
      units: unitsByProduct.get(p.id) ?? [],
    }
  })

  return { data: mapped, error: null }
}