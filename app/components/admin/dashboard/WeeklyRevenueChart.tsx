'use client'

import { useState } from 'react'
import { addDays, formatBaht, formatThaiDate } from '@/utils/dateUtils'

type Week = { start: string; rental: number; goods: number; total: number; orders: number }

const HEIGHT = 168
const GAP = 2 // เส้นพื้นขาวคั่นระหว่างชั้นของแท่ง

// 2 ชุดข้อมูลตามสี v4: ดำ (ค่าเช่า) กับม่วงแบรนด์ (สินค้า) ต่างกันที่ความสว่างชัด อ่านได้แม้ตาบอดสี
// สีผูกกับชนิดรายได้เสมอ สัปดาห์ปัจจุบันบอกด้วยป้าย "สัปดาห์นี้" ไม่ใช้สีแยก
const SERIES = [
  { key: 'rental', label: 'ค่าเช่า + ค่าซัก', color: '#181818' },
  { key: 'goods', label: 'ขายสินค้า', color: '#706ED3' },
] as const

function niceMax(v: number) {
  if (v <= 0) return 1000
  const pow = 10 ** Math.floor(Math.log10(v))
  const steps = [1, 2, 2.5, 5, 10]
  return (steps.find((s) => s * pow >= v) ?? 10) * pow
}

const short = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString('th-TH', { maximumFractionDigits: 1 })}k` : `${n}`)

// แท่งซ้อนรายได้รายสัปดาห์: ค่าเช่าอยู่ล่าง สินค้าอยู่บน · ยอดรวมแสดงบนแท่งสัปดาห์นี้ แท่งสูงสุด และแท่งที่ชี้
export default function WeeklyRevenueChart({ weeks }: { weeks: Week[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = niceMax(Math.max(...weeks.map((w) => w.total)))
  const peak = weeks.reduce((best, w, i) => (w.total > weeks[best].total ? i : best), 0)
  const last = weeks.length - 1
  const hasData = weeks.some((w) => w.total > 0)
  const hasGoods = weeks.some((w) => w.goods > 0)

  return (
    <div className="px-5 pb-4 pt-4">
      {/* legend: 2 ชุดข้อมูล ป้ายเป็นสีข้อความ สีอยู่ที่จุดหน้าป้าย */}
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#5B6472]">
        {SERIES.map((s) => (
          <li key={s.key} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
            {s.label}
          </li>
        ))}
      </ul>

      <div className="relative" style={{ height: HEIGHT + 28 }} onMouseLeave={() => setHover(null)}>
        {/* เส้นกริด (จางมาก) */}
        {[0, 0.5, 1].map((f) => (
          <div key={f} className="absolute inset-x-0 flex translate-y-1/2 items-center gap-2" style={{ bottom: 28 + f * HEIGHT }}>
            <span className="w-10 text-right text-[10px] tabular-nums text-[#9AA3AF]">{short(max * f)}</span>
            <span className={`h-px flex-1 ${f === 0 ? 'bg-[#D5D9E0]' : 'bg-[#EEEDF2]'}`} />
          </div>
        ))}

        <div className="absolute bottom-0 left-12 right-0 flex items-end justify-around" style={{ height: HEIGHT + 28 }}>
          {weeks.map((w, i) => {
            const rentalH = w.rental > 0 ? Math.max(3, (w.rental / max) * HEIGHT) : 0
            const goodsH = w.goods > 0 ? Math.max(3, (w.goods / max) * HEIGHT) : 0
            const current = i === last
            const showValue = w.total > 0 && (current || i === peak || hover === i)
            const dim = hover !== null && hover !== i
            return (
              <button
                key={w.start}
                type="button"
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                aria-label={`สัปดาห์ ${formatThaiDate(w.start)}: ค่าเช่า + ค่าซัก ${formatBaht(w.rental)} · ขายสินค้า ${formatBaht(w.goods)} · รวม ${formatBaht(w.total)} จาก ${w.orders} ออเดอร์`}
                className="group relative flex h-full flex-1 flex-col items-center justify-end outline-none"
              >
                <span
                  className={`mb-1 text-[11px] font-semibold tabular-nums text-[#263544] transition-opacity ${
                    showValue ? 'opacity-100' : 'opacity-0'
                  }`}
                >
                  {short(w.total)}
                </span>
                <span
                  className={`flex w-[60%] max-w-[30px] flex-col transition-opacity ${dim ? 'opacity-60' : ''} group-focus-visible:ring-2 group-focus-visible:ring-[#263544] group-focus-visible:ring-offset-2`}
                >
                  {goodsH > 0 && (
                    <span
                      className="rounded-t-[4px]"
                      style={{ height: goodsH, background: SERIES[1].color, marginBottom: rentalH > 0 ? GAP : 0 }}
                    />
                  )}
                  {rentalH > 0 && (
                    <span className={goodsH > 0 ? '' : 'rounded-t-[4px]'} style={{ height: rentalH, background: SERIES[0].color }} />
                  )}
                </span>
                <span className={`mt-2 h-[18px] text-[10px] tabular-nums ${current ? 'font-bold text-[#263544]' : 'text-[#6B7280]'}`}>
                  {current ? 'สัปดาห์นี้' : formatThaiDate(w.start)}
                </span>
              </button>
            )
          })}
        </div>

        {hover !== null && (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 w-52 -translate-x-1/2 rounded-xl border border-[#E4E3EA] bg-white p-3 text-xs shadow-[0_8px_24px_rgba(38,53,68,0.14)]"
            style={{ left: `calc(3rem + (100% - 3rem) * ${(hover + 0.5) / weeks.length})`, top: 0 }}
          >
            <p className="text-[#6B7280]">
              {formatThaiDate(weeks[hover].start)} – {formatThaiDate(addDays(weeks[hover].start, 6))}
            </p>
            <p className="mt-1 text-base font-bold tabular-nums text-[#263544]">{formatBaht(weeks[hover].total)}</p>
            <dl className="mt-1 flex flex-col gap-0.5">
              {SERIES.map((s) => (
                <div key={s.key} className="flex items-center justify-between gap-3">
                  <dt className="inline-flex items-center gap-1.5 text-[#5B6472]">
                    <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />
                    {s.label}
                  </dt>
                  <dd className="tabular-nums text-[#263544]">{formatBaht(weeks[hover][s.key])}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-1 text-[#5B6472]">{weeks[hover].orders} ออเดอร์</p>
          </div>
        )}

        {!hasData && (
          <p className="absolute inset-x-12 top-1/3 text-center text-sm text-[#6B7280]">
            ยังไม่มีออเดอร์ที่ชำระเงินแล้วใน 8 สัปดาห์นี้
          </p>
        )}
      </div>

      {hasData && !hasGoods && <p className="mt-2 text-xs text-[#6B7280]">ยังไม่มียอดขายสินค้าใน 8 สัปดาห์นี้</p>}

      {/* ตารางสำหรับโปรแกรมอ่านหน้าจอ — ใส่ sr-only ที่ div เพราะ <table> ไม่ถูกตัดด้วย overflow จะดันหน้ายาวเกินพื้นหลัง */}
      <div className="sr-only">
        <table>
          <caption>รายได้รายสัปดาห์ แยกค่าเช่า + ค่าซัก และยอดขายสินค้า</caption>
          <thead>
            <tr>
              <th>สัปดาห์</th>
              <th>ค่าเช่า + ค่าซัก</th>
              <th>ขายสินค้า</th>
              <th>รวม</th>
              <th>ออเดอร์</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.start}>
                <th>{formatThaiDate(w.start)}</th>
                <td>{formatBaht(w.rental)}</td>
                <td>{formatBaht(w.goods)}</td>
                <td>{formatBaht(w.total)}</td>
                <td>{w.orders}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
