import { useEffect, useState } from 'react'
import { createClient } from '@/utils/client'
import { translateRpcError } from '@/utils/bookingErrors'
import type { ProductPricing } from '@/app/components/admin/costume-form/types'

// ค่าเช่าที่แอดมินกรอกเอง + มัดจำตามตารางเดิมของร้าน (SQL Step 25 → Step 43 → Step 47)
// Step 43 เลิกลดราคาตามรอบเช่า (ทุกตัวอยู่ช่วง "ราคาปกติ" เสมอ)
// Step 47 ระบบเสนอค่าเช่าจากต้นทุน (แอดมินแก้ได้) + มัดจำสมาชิกใหม่ + ยอดเสี่ยงสุทธิ
// ตัวเลขมัดจำอยู่ในตาราง deposit_tiers · ตัวเลขนโยบายอยู่ใน app_settings · ราคา/มัดจำจริงตอนจองคิดในฐานข้อมูล
// (unit_price / unit_deposit / pieces_deposit / unit_net_risk) — ฟังก์ชันในไฟล์นี้ต้องให้ผลตรงกัน ใช้แสดงเท่านั้น

export type DepositTier = { rentMin: number; rentMax: number; deposit: number }

// ค่าตั้งช่วยตั้งราคา (app_settings · Step 47) · null = ยังไม่ได้รัน SQL
export type PricingSettings = {
  paybackTarget: number // เป้าคืนทุน (ครั้ง)
  riskMargin: number // ส่วนเผื่อความเสี่ยงในค่าเช่า (บาท)
  roundTo: number // ปัดค่าเช่าแนะนำขึ้นเป็นทวีคูณของค่านี้
  warnRounds: number // คืนทุนเกินกี่ครั้งให้เตือน
}

// ตรงกับ public.deposit_for_rent(): เทียร์ที่ rentMin ≤ ค่าเช่า สูงสุด · ต่ำกว่าเทียร์แรก = เทียร์แรก
export function depositForRent(tiers: DepositTier[], rent: number): number {
  if (tiers.length === 0) return 0
  const sorted = [...tiers].sort((a, b) => a.rentMin - b.rentMin)
  return [...sorted].reverse().find((t) => t.rentMin <= rent)?.deposit ?? sorted[0].deposit
}

// ค่าเช่าเกินเทียร์สุดท้าย → ตารางไม่ครอบคลุม (ใช้มัดจำเทียร์สุดท้าย) ควรกำหนดมัดจำเอง
export function beyondDepositTable(tiers: DepositTier[], rent: number): boolean {
  return tiers.length > 0 && rent > Math.max(...tiers.map((t) => t.rentMax))
}

// เช่ากี่รอบถึงคืนทุน (แสดงเป็นข้อมูลเท่านั้น ไม่มีผลกับราคา)
export function paybackRounds(cost: number, price: number): number | null {
  if (!(cost > 0) || !(price > 0)) return null
  return Math.ceil(cost / price)
}

// ค่าเช่าแนะนำ = ต้นทุน ÷ เป้าคืนทุน + ส่วนเผื่อความเสี่ยง แล้วปัดขึ้นเป็นทวีคูณของ roundTo
// เช่น ต้นทุน 3,000 เป้า 5 ครั้ง ส่วนเผื่อ 30 ปัด 50 → 600 + 30 = 630 → 650
export function suggestRent(cost: number, s: PricingSettings): number | null {
  if (!(cost > 0) || !(s.paybackTarget > 0)) return null
  const raw = cost / s.paybackTarget + s.riskMargin
  const step = s.roundTo > 0 ? s.roundTo : 1
  return Math.ceil(raw / step) * step
}

// ยอดเสี่ยงสุทธิครั้งแรกของชุดใหม่ (ยังไม่มีค่าเช่าสะสม) — ตรงกับ public.unit_net_risk() ตอนรายได้สะสม = 0
// ≤ 0 = ชุดคืนทุนตั้งแต่ครั้งแรก
export function firstRentalRisk(cost: number, rent: number, deposit: number): number {
  return cost - rent - deposit
}

// มัดจำเช่าแยกชิ้น — ตรงกับ public.pieces_deposit()
export function piecesDeposit(tiers: DepositTier[], fullDeposit: number, piecesTotal: number): number {
  return Math.min(fullDeposit, depositForRent(tiers, piecesTotal))
}

type TierRow = { rent_min: number | string; rent_max: number | string; deposit: number | string }

export async function fetchDepositTiers(): Promise<{ data: DepositTier[]; error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { data: [], error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { data, error } = await supabase.from('deposit_tiers').select('*').order('rent_min')
  if (error) return { data: [], error: error.message }
  return {
    data: ((data ?? []) as TierRow[]).map((r) => ({
      rentMin: Number(r.rent_min),
      rentMax: Number(r.rent_max),
      deposit: Number(r.deposit),
    })),
    error: null,
  }
}

// ค่าตั้งช่วยตั้งราคา (แอดมินเท่านั้น) · ค่าที่ขาดหรือยังไม่ได้รัน Step 47 = null (ฟอร์มไม่เสนอค่าเช่า)
export async function fetchPricingSettings(): Promise<PricingSettings | null> {
  const supabase = createClient()
  if (!supabase) return null
  const { data, error } = await supabase.rpc('admin_pricing_settings')
  if (error || !data) return null
  const v = data as Record<string, unknown>
  const n = (k: string) => (v[k] == null ? NaN : Number(v[k]))
  const s = {
    paybackTarget: n('rent_payback_target'),
    riskMargin: n('rent_risk_margin'),
    roundTo: n('rent_round_to'),
    warnRounds: n('payback_warn_rounds'),
  }
  return Object.values(s).every(Number.isFinite) ? s : null
}

// ฟอร์มชุด: โหลดตารางมัดจำและค่าตั้งครั้งเดียว · error = ยังไม่ได้รัน Step 25
export function usePricingConfig() {
  const [state, setState] = useState<{ tiers: DepositTier[]; settings: PricingSettings | null; error: string | null }>({
    tiers: [],
    settings: null,
    error: null,
  })
  useEffect(() => {
    let cancelled = false
    Promise.all([fetchDepositTiers(), fetchPricingSettings()]).then(([tiers, settings]) => {
      if (!cancelled) setState({ tiers: tiers.data, settings, error: tiers.error })
    })
    return () => {
      cancelled = true
    }
  }, [])
  return state
}

const toNumber = (v: string) => (v.trim() ? Number(v) : null)

// ปัญหาของราคาที่กรอก (null = ใช้ได้)
// requireCost: ชุดใหม่ หรือชุดที่เคยกรอกต้นทุนแล้ว (ล้างทิ้งไม่ได้ ฐานข้อมูลตอบ COST_REQUIRED)
export function pricingProblem(p: ProductPricing, opts: { requireCost?: boolean } = {}): string | null {
  if (opts.requireCost && !p.costPrice.trim()) return 'กรุณากรอกต้นทุนชุด'
  if (p.costPrice.trim() && !(Number(p.costPrice) >= 0)) return 'ต้นทุนต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป'
  if (!p.price.trim()) return 'กรุณากรอกค่าเช่า'
  if (!(Number(p.price) >= 0)) return 'ค่าเช่าต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป'
  if (p.depositOverride.trim() && !(Number(p.depositOverride) >= 0)) return 'มัดจำปกติต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป'
  if (p.depositNewMember.trim() && !(Number(p.depositNewMember) >= 0)) return 'มัดจำสมาชิกใหม่ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป'
  return null
}

// มัดจำปกติ: กำหนดเอง หรือตามตารางมัดจำ
export function normalDepositOf(p: ProductPricing, tiers: DepositTier[]): number {
  return toNumber(p.depositOverride) ?? depositForRent(tiers, Number(p.price) || 0)
}

// มัดจำที่เก็บลงไซส์ตอนบันทึกฟอร์ม (ระบบคำนวณใหม่ให้เองหลังบันทึกราคา)
export function variantDepositOf(p: ProductPricing, tiers: DepositTier[]): string {
  return String(normalDepositOf(p, tiers))
}

// บันทึกต้นทุน ค่าเช่า มัดจำปกติ และมัดจำสมาชิกใหม่ หลัง create_costume / update_costume
export async function saveProductPricing(productId: string, p: ProductPricing): Promise<string | null> {
  const supabase = createClient()
  if (!supabase) return 'Supabase ยังไม่ได้ถูกตั้งค่า'
  const { error } = await supabase.rpc('admin_set_product_pricing', {
    p_product_id: productId,
    p_cost_price: toNumber(p.costPrice),
    p_deposit_override: toNumber(p.depositOverride),
    p_deposit_new_member: toNumber(p.depositNewMember),
    p_price: toNumber(p.price),
  })
  if (!error) return null
  // ยังไม่ได้รัน Step 47 = ไม่พบฟังก์ชันตัวที่รับ p_deposit_new_member
  if (/Could not find the function|deposit_new_member/.test(error.message)) {
    return 'บันทึกราคาไม่สำเร็จ: ยังไม่ได้รัน SQL Step 47'
  }
  return `บันทึกราคาไม่สำเร็จ: ${translateRpcError(error.message)}`
}
