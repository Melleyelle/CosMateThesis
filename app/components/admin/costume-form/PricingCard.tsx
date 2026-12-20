'use client'

import { useState } from 'react'
import SectionCard from './Sectioncard'
import { FormField } from './FormFields'
import type { ProductPricing } from './types'
import {
  beyondDepositTable,
  depositForRent,
  firstRentalRisk,
  paybackRounds,
  suggestRent,
  type DepositTier,
  type PricingSettings,
} from '@/utils/rentalTiers'
import { formatBaht } from '@/utils/dateUtils'

type Props = {
  pricing: ProductPricing
  onChange: (pricing: ProductPricing) => void
  tiers: DepositTier[]
  settings: PricingSettings | null // null = ยังไม่ได้รัน Step 47 → ไม่เสนอค่าเช่า
  requireCost?: boolean
  configError: string | null
}

const num = (v: string) => (v.trim() ? Number(v) : null)

// ระบบเสนอ แอดมินตัดสิน (Step 47):
//   ค่าเช่าแนะนำ = ต้นทุน ÷ เป้าคืนทุน + ส่วนเผื่อความเสี่ยง ปัดขึ้น (ค่าตั้งใน app_settings)
//   เติมให้เองเฉพาะตอนช่องค่าเช่ายังว่าง หรือค่าที่อยู่ในช่องมาจากการเติมอัตโนมัติ · แอดมินพิมพ์เองแล้วไม่ทับ
//   มัดจำปกติ = กำหนดเอง หรือตามตารางมัดจำ · มัดจำสมาชิกใหม่ ว่าง = เท่ามัดจำปกติ
export default function PricingCard({ pricing, onChange, tiers, settings, requireCost = false, configError }: Props) {
  // ค่าเช่าในช่องมาจากการเติมอัตโนมัติ (ยังไม่ได้แก้เอง) → แก้ต้นทุนแล้วอัปเดตตาม
  const [autoPrice, setAutoPrice] = useState(false)

  const cost = num(pricing.costPrice)
  const price = num(pricing.price)
  const override = num(pricing.depositOverride)
  const newMemberInput = num(pricing.depositNewMember)
  const normalDeposit = price == null ? null : (override ?? depositForRent(tiers, price))
  const newMemberDeposit = newMemberInput ?? normalDeposit
  const suggested = cost != null && settings ? suggestRent(cost, settings) : null
  const rounds = cost != null && price != null ? paybackRounds(cost, price) : null
  const slowPayback = rounds != null && settings != null && rounds > settings.warnRounds
  const beyondTable = override == null && price != null && beyondDepositTable(tiers, price)
  const newMemberLower = newMemberInput != null && normalDeposit != null && newMemberInput < normalDeposit
  const riskNew = cost != null && price != null && newMemberDeposit != null ? firstRentalRisk(cost, price, newMemberDeposit) : null
  const riskRegular = cost != null && price != null && normalDeposit != null ? firstRentalRisk(cost, price, normalDeposit) : null

  function changeCost(value: string) {
    const next = { ...pricing, costPrice: value }
    if (settings && (autoPrice || !pricing.price.trim())) {
      const n = num(value)
      const s = n != null ? suggestRent(n, settings) : null
      next.price = s != null ? String(s) : ''
      setAutoPrice(s != null)
    }
    onChange(next)
  }

  function changePrice(value: string) {
    setAutoPrice(false)
    onChange({ ...pricing, price: value })
  }

  return (
    <SectionCard
      title="ต้นทุน ค่าเช่า และมัดจำ"
      subtitle="ใช้กับทุกไซส์ ระบบเสนอค่าเช่าจากต้นทุน แอดมินแก้ได้ทุกช่อง"
    >
      {configError ? (
        <p className="rounded-xl bg-[#FFF8EB] px-4 py-2.5 text-xs text-[#875200]">
          ยังไม่ได้รัน SQL Step 25 — บันทึกค่าเช่าและมัดจำแบบใหม่ไม่ได้
        </p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              id="cost-price"
              label="ต้นทุนชุด (บาท)"
              type="number"
              min="0"
              step="1"
              required={requireCost}
              placeholder={requireCost ? undefined : 'ชุดเดิมยังไม่มีต้นทุน'}
              hint="ใช้คิดว่าชุดจริงแต่ละตัวคืนทุนหรือยัง"
              value={pricing.costPrice}
              onChange={(e) => changeCost(e.target.value)}
            />
            <div className="space-y-1.5">
              <FormField
                id="rent-price"
                label="ค่าเช่า (บาท)"
                type="number"
                min="0"
                step="1"
                required
                value={pricing.price}
                onChange={(e) => changePrice(e.target.value)}
              />
              {suggested != null && String(suggested) !== pricing.price.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setAutoPrice(true)
                    onChange({ ...pricing, price: String(suggested) })
                  }}
                  className="text-xs font-medium text-brand-strong underline-offset-2 hover:underline"
                >
                  ใช้ค่าแนะนำ {formatBaht(suggested)}
                </button>
              )}
              {suggested != null && String(suggested) === pricing.price.trim() && (
                <p className="text-xs text-gray-500">
                  ค่าแนะนำ = ต้นทุน ÷ {settings!.paybackTarget} ครั้ง + {formatBaht(settings!.riskMargin)} ปัดขึ้นทีละ{' '}
                  {settings!.roundTo}
                </p>
              )}
            </div>
            <FormField
              id="deposit-override"
              label="มัดจำปกติ"
              type="number"
              min="0"
              step="1"
              placeholder={price != null ? `ตามตาราง ${formatBaht(depositForRent(tiers, price))}` : 'เว้นว่าง = ตามตารางมัดจำ'}
              hint="ลูกค้าประจำ และชุดที่คืนทุนแล้ว"
              value={pricing.depositOverride}
              onChange={(e) => onChange({ ...pricing, depositOverride: e.target.value })}
            />
            <FormField
              id="deposit-new-member"
              label="มัดจำสมาชิกใหม่"
              type="number"
              min="0"
              step="1"
              placeholder={normalDeposit != null ? `เว้นว่าง = ${formatBaht(normalDeposit)}` : 'เว้นว่าง = เท่ามัดจำปกติ'}
              hint="ลูกค้าใหม่ที่ได้ชุดจริงตัวที่ยังไม่คืนทุน"
              value={pricing.depositNewMember}
              onChange={(e) => onChange({ ...pricing, depositNewMember: e.target.value })}
            />
          </div>

          {price != null && (
            <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 rounded-xl bg-gray-50 px-4 py-3 text-xs tabular-nums text-gray-600 sm:grid-cols-3">
              <div>
                <dt>คืนทุนในประมาณ</dt>
                <dd className="text-sm font-semibold text-gray-900">{rounds != null ? `${rounds} ครั้ง` : '— (ยังไม่มีต้นทุน)'}</dd>
              </div>
              <div>
                <dt>ยอดเสี่ยงสุทธิครั้งแรก · ลูกค้าใหม่</dt>
                <dd className="text-sm font-semibold text-gray-900">{riskLabel(riskNew)}</dd>
              </div>
              <div>
                <dt>ยอดเสี่ยงสุทธิครั้งแรก · ลูกค้าประจำ</dt>
                <dd className="text-sm font-semibold text-gray-900">{riskLabel(riskRegular)}</dd>
              </div>
            </dl>
          )}

          {slowPayback && (
            <p className="rounded-xl bg-[#FFF8EB] px-4 py-2.5 text-xs text-[#875200]">
              ชุดนี้ต้องเช่า {rounds} ครั้งถึงคืนทุน (เกิน {settings!.warnRounds} ครั้ง) ยังบันทึกได้ แต่ลองพิจารณาค่าเช่าอีกครั้ง
            </p>
          )}
          {newMemberLower && (
            <p className="rounded-xl bg-[#FFF8EB] px-4 py-2.5 text-xs text-[#875200]">
              มัดจำสมาชิกใหม่ต่ำกว่ามัดจำปกติ ลูกค้าใหม่จะจ่ายมัดจำน้อยกว่าลูกค้าประจำ
            </p>
          )}
          {beyondTable && (
            <p className="rounded-xl bg-[#FFF8EB] px-4 py-2.5 text-xs text-[#875200]">
              ค่าเช่าเกินตารางมัดจำ ระบบใช้มัดจำเทียร์สูงสุด ถ้าต้องการมากกว่านี้ให้ใส่มัดจำปกติเอง
            </p>
          )}
          {!settings && (
            <p className="text-xs text-gray-500">ยังไม่ได้รัน SQL Step 47 ฟอร์มจึงยังไม่เสนอค่าเช่าจากต้นทุน</p>
          )}
        </div>
      )}
    </SectionCard>
  )
}

// ≤ 0 = ชุดคืนทุนตั้งแต่ครั้งแรก แม้ลูกค้าไม่คืนชุด
function riskLabel(risk: number | null): string {
  if (risk == null) return '—'
  if (risk <= 0) return 'ไม่มี (คืนทุนตั้งแต่ครั้งแรก)'
  return formatBaht(risk)
}
