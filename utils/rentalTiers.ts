import { useEffect, useState } from 'react'
import { createClient } from '@/utils/client'
import type { ProductPricing } from '@/app/components/admin/costume-form/types'

// ค่าเช่าที่แอดมินกรอกเอง + มัดจำตามตารางเดิมของร้าน (SQL Step 25 → Step 43)
// Step 43 เลิกระบบคิดราคาอัตโนมัติ: ไม่เติมราคาจากต้นทุน ไม่ลดราคาตามรอบเช่า (ทุกตัวอยู่ช่วง "ราคาปกติ" เสมอ)
// ตัวเลขมัดจำอยู่ในตาราง deposit_tiers ที่เดียว · ราคา/มัดจำจริงตอนจองคิดในฐานข้อมูล
// (unit_price / unit_deposit / pieces_deposit) — ฟังก์ชันในไฟล์นี้ต้องให้ผลตรงกัน ใช้แสดงเท่านั้น

// ออเดอร์เก่าก่อน Step 43 ยังมีช่วงราคาบันทึกไว้ (order_items) จึงเก็บชื่อช่วงไว้แสดง
export type PricePhase = 'new' | 'normal' | 'old'

export const PHASE_LABEL: Record<PricePhase, string> = {
  new: 'ชุดใหม่',
  normal: 'ราคาปกติ',
  old: 'ชุดเก่า',
}

export type DepositTier = { rentMin: number; rentMax: number; deposit: number }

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

// ฟอร์มชุด: โหลดตารางมัดจำครั้งเดียว · error = ยังไม่ได้รัน Step 25
export function usePricingConfig() {
  const [state, setState] = useState<{ tiers: DepositTier[]; error: string | null }>({ tiers: [], error: null })
  useEffect(() => {
    let cancelled = false
    fetchDepositTiers().then((tiers) => {
      if (!cancelled) setState({ tiers: tiers.data, error: tiers.error })
    })
    return () => {
      cancelled = true
    }
  }, [])
  return state
}

const toNumber = (v: string) => (v.trim() ? Number(v) : null)

// ปัญหาของราคาที่กรอก (null = ใช้ได้)
export function pricingProblem(p: ProductPricing): string | null {
  if (!p.price.trim()) return 'กรุณากรอกค่าเช่า'
  if (!(Number(p.price) >= 0)) return 'ค่าเช่าต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป'
  if (p.costPrice.trim() && !(Number(p.costPrice) >= 0)) return 'ต้นทุนต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป'
  if (p.depositOverride.trim() && !(Number(p.depositOverride) >= 0)) return 'มัดจำกำหนดเองต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป'
  return null
}

// มัดจำที่เก็บลงไซส์ตอนบันทึกฟอร์ม (ระบบคำนวณใหม่ให้เองหลังบันทึกราคา)
export function variantDepositOf(p: ProductPricing, tiers: DepositTier[]): string {
  const override = toNumber(p.depositOverride)
  return String(override ?? depositForRent(tiers, Number(p.price) || 0))
}

// บันทึกต้นทุน ค่าเช่า และมัดจำกำหนดเอง หลัง create_costume / update_costume
// RPC ยังรับ 3 ช่วงราคา (Step 25) → ส่งราคาเดียวกันทั้ง 3 ช่อง และไม่ล็อกราคา
export async function saveProductPricing(productId: string, p: ProductPricing): Promise<string | null> {
  const supabase = createClient()
  if (!supabase) return 'Supabase ยังไม่ได้ถูกตั้งค่า'
  const price = toNumber(p.price)
  const { error } = await supabase.rpc('admin_set_product_pricing', {
    p_product_id: productId,
    p_cost_price: toNumber(p.costPrice),
    p_deposit_override: toNumber(p.depositOverride),
    p_price_new: price,
    p_price_normal: price,
    p_price_old: price,
    p_price_locked: false,
  })
  if (!error) return null
  return /admin_set_product_pricing|price_new/.test(error.message)
    ? 'บันทึกราคาไม่สำเร็จ: ยังไม่ได้รัน SQL Step 25'
    : `บันทึกราคาไม่สำเร็จ: ${error.message}`
}
