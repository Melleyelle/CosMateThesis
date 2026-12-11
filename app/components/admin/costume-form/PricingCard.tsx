'use client'

import SectionCard from './Sectioncard'
import { FormField } from './FormFields'
import type { ProductPricing } from './types'
import { beyondDepositTable, depositForRent, paybackRounds, type DepositTier } from '@/utils/rentalTiers'
import { formatBaht } from '@/utils/dateUtils'

type Props = {
  pricing: ProductPricing
  onChange: (pricing: ProductPricing) => void
  tiers: DepositTier[]
  configError: string | null
}

// ค่าเช่าที่แอดมินกรอกเอง ใช้กับทุกไซส์และทุกรอบเช่า (Step 43 เลิกเติมราคาจากต้นทุนและลดราคาตามรอบ)
// มัดจำคิดจากตารางมัดจำตามค่าเช่า หรือกำหนดเอง · ต้นทุนใช้ดูการคืนทุนเท่านั้น
export default function PricingCard({ pricing, onChange, tiers, configError }: Props) {
  const cost = pricing.costPrice.trim() ? Number(pricing.costPrice) : null
  const price = pricing.price.trim() ? Number(pricing.price) : null
  const override = pricing.depositOverride.trim() ? Number(pricing.depositOverride) : null
  const deposit = price == null ? null : (override ?? depositForRent(tiers, price))
  const rounds = cost != null && price != null ? paybackRounds(cost, price) : null
  const beyondTable = override == null && price != null && beyondDepositTable(tiers, price)

  return (
    <SectionCard title="ต้นทุน ค่าเช่า และมัดจำ" subtitle="ใช้กับทุกไซส์ มัดจำคิดจากค่าเช่าตามตารางมัดจำ หรือกำหนดเอง">
      {configError ? (
        <p className="rounded-xl bg-[#FFF8EB] px-4 py-2.5 text-xs text-[#875200]">
          ยังไม่ได้รัน SQL Step 25 — บันทึกค่าเช่าและมัดจำแบบใหม่ไม่ได้
        </p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField
              id="rent-price"
              label="ค่าเช่า (บาท)"
              type="number"
              min="0"
              step="1"
              required
              value={pricing.price}
              onChange={(e) => onChange({ ...pricing, price: e.target.value })}
            />
            <FormField
              id="deposit-override"
              label="มัดจำกำหนดเอง"
              type="number"
              min="0"
              step="1"
              placeholder="เว้นว่าง = ตามตารางมัดจำ"
              value={pricing.depositOverride}
              onChange={(e) => onChange({ ...pricing, depositOverride: e.target.value })}
            />
            <FormField
              id="cost-price"
              label="ต้นทุนชุด (บาท)"
              type="number"
              min="0"
              step="1"
              placeholder="ไม่บังคับ"
              value={pricing.costPrice}
              onChange={(e) => onChange({ ...pricing, costPrice: e.target.value })}
            />
          </div>

          <p className="text-xs tabular-nums text-gray-600">
            มัดจำ <span className="font-semibold text-gray-900">{deposit != null ? formatBaht(deposit) : '—'}</span>
            {override == null && deposit != null && <span className="text-gray-500"> (ตามตารางมัดจำ)</span>}
            {rounds != null && <span className="text-gray-500"> · คืนทุนหลังเช่าประมาณ {rounds} รอบ</span>}
          </p>

          {beyondTable && (
            <p className="rounded-xl bg-[#FFF8EB] px-4 py-2.5 text-xs text-[#875200]">
              ค่าเช่าเกินตารางมัดจำ ระบบใช้มัดจำเทียร์สูงสุด ถ้าต้องการมากกว่านี้ให้ใส่มัดจำกำหนดเอง
            </p>
          )}
        </div>
      )}
    </SectionCard>
  )
}
