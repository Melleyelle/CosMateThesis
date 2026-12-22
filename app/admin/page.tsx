'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  ArrowDownIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  ArrowUUpLeftIcon,
  CalendarCheckIcon,
  CheckCircleIcon,
  ClipboardTextIcon,
  CoinsIcon,
  PackageIcon,
  ReceiptIcon,
  ShoppingBagIcon,
} from '@phosphor-icons/react'
import AdminLayout from '../components/admin/AdminLayout'
import { Panel, Segmented, StatusBadge, secondaryButtonClass } from '../components/admin/ui'
import OccupancyBoard from '../components/admin/dashboard/OccupancyBoard'
import WeeklyRevenueChart from '../components/admin/dashboard/WeeklyRevenueChart'
import {
  BLOCKING,
  CONDITION_LABEL,
  dayDiff,
  fetchDashboard,
  shipByDate,
  utilization,
  weeklyRevenue,
  type DashboardData,
} from '@/utils/admin/fetchDashboard'
import { depositsHeld } from '@/utils/admin/dashboardInsights'
import type { Tone } from '@/utils/admin/statusTone'
import type { OrderSummary } from '@/utils/customer/fetchOrders'
import { formatBaht, formatThaiDateWithWeekday, todayISO, toISODate } from '@/utils/dateUtils'

// หน้าแรกหลังร้าน — จัดตามลำดับที่เจ้าของร้านใช้: งานวันนี้ → ตัวเลขหลัก → คิวงาน/ขั้นตอนออเดอร์ → รายได้/สต็อก → คิวชุด
// เก็บเฉพาะตัวเลขที่ดูแล้วรู้ว่าต้องทำอะไรต่อ (ตัดยอดย่อยรายเดือน, % หมดอายุ, ค่าปรับ, คะแนนรีวิวออกแล้ว)

type Kind = 'money' | 'ship' | 'back'
type Task = { order: OrderSummary; kind: Kind; tone: Tone; when: string; sort: number }

const KIND: Record<Kind, { label: string; icon: ReactNode; href: string }> = {
  money: { label: 'ตรวจยอด/คืนเงิน', icon: <ReceiptIcon size={16} />, href: '/admin/orders?tab=review' },
  ship: { label: 'แพ็กส่ง', icon: <PackageIcon size={16} />, href: '/admin/orders?tab=to_ship' },
  back: { label: 'รับคืน', icon: <ArrowUUpLeftIcon size={16} />, href: '/admin/orders?tab=returning' },
}

// ลำดับความด่วน: มีปัญหา → ต้องทำตอนนี้ → ที่เหลือ
const TONE_RANK: Record<Tone, number> = { problem: 0, action: 1, waiting: 2, progress: 3, done: 4, closed: 5 }

function relativeHours(timestamp: string) {
  const h = Math.floor((Date.now() - new Date(timestamp).getTime()) / 3_600_000)
  if (h < 1) return 'เมื่อสักครู่'
  if (h < 24) return `${h} ชม.ที่แล้ว`
  return `${Math.floor(h / 24)} วันที่แล้ว`
}

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'สวัสดีตอนเช้า' : h < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น'
}

const orderHref = (o: OrderSummary) => `/admin/orders?q=${o.orderNumber}`
const createdDay = (o: OrderSummary) => toISODate(new Date(o.createdAt))

export default function AdminDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [taskFilter, setTaskFilter] = useState<'all' | Kind>('all')

  useEffect(() => {
    fetchDashboard().then(({ data: d, error: e }) => {
      if (e) setError(e)
      else setData(d)
    })
  }, [])

  const today = todayISO()

  // ---------------- งานที่ต้องทำ (รวม 3 คิว) ----------------
  const tasks = useMemo(() => {
    if (!data) return null
    const s = data.settings
    const list: Task[] = []

    // เงิน: คืนเงินที่ค้าง (เงินลูกค้า) + คืนค่าสินค้า + ตรวจยอดที่แจ้งโอน
    for (const o of data.orders) {
      if (o.refundStatus === 'pending' || o.refundStatus === 'failed') {
        const failed = o.refundStatus === 'failed'
        list.push({
          order: o,
          kind: 'money',
          tone: failed ? 'problem' : 'action',
          when: failed ? 'โอนคืนไม่สำเร็จ' : `คืนเงิน ${formatBaht(o.refundAmount ?? 0)}`,
          sort: -1,
        })
      }
      if (o.goodsRefundStatus === 'pending' || o.goodsRefundStatus === 'failed') {
        const failed = o.goodsRefundStatus === 'failed'
        list.push({
          order: o,
          kind: 'money',
          tone: failed ? 'problem' : 'action',
          when: failed ? 'โอนคืนค่าสินค้าไม่สำเร็จ' : `คืนค่าสินค้า ${formatBaht(o.goodsRefundAmount)}`,
          sort: -1,
        })
      }
      if (o.status === 'manual_review') {
        list.push({ order: o, kind: 'money', tone: 'action', when: `แจ้งโอน ${relativeHours(o.updatedAt)}`, sort: 0 })
      }
    }

    // แพ็กส่ง: เรียงตามวันที่ต้องส่ง · ซื้ออย่างเดียวไม่มีวันใช้งาน ต่อท้าย
    for (const o of data.orders) {
      if (o.status !== 'paid') continue
      if (o.lines.length === 0) {
        if (o.purchases.length > 0)
          list.push({
            order: o,
            kind: 'ship',
            tone: 'waiting',
            when: o.deliveryMethod === 'pickup' ? 'สินค้า · รอลูกค้ามารับ' : 'สินค้า · ส่งได้เลย',
            sort: 99,
          })
        continue
      }
      const shipBy = o.lines.map((l) => shipByDate(l.startDate, s, o.deliveryMethod)).sort()[0]
      const diff = dayDiff(today, shipBy)
      const when =
        o.deliveryMethod === 'pickup'
          ? diff < 0 ? `ลูกค้ายังไม่มารับ ${-diff} วัน` : diff === 0 ? 'ลูกค้ามารับวันนี้' : `รับที่ร้าน ${formatThaiDateWithWeekday(shipBy)}`
          : diff < 0 ? `เลยกำหนดส่ง ${-diff} วัน` : diff === 0 ? 'ต้องส่งวันนี้' : diff === 1 ? 'ส่งพรุ่งนี้' : `ส่งภายใน ${formatThaiDateWithWeekday(shipBy)}`
      list.push({ order: o, kind: 'ship', tone: diff < 0 ? 'problem' : diff === 0 ? 'action' : 'waiting', when, sort: diff })
    }

    // รับคืน: กลับถึงร้านแล้วรอตรวจ + ใกล้/เลยกำหนดคืน (ภายใน 2 วัน)
    for (const o of data.orders) {
      if (o.status === 'returned' || o.status === 'inspecting') {
        list.push({ order: o, kind: 'back', tone: 'action', when: o.status === 'returned' ? 'ได้รับคืนแล้ว รอตรวจสภาพ' : 'กำลังตรวจสภาพ', sort: -100 })
      } else if ((o.status === 'shipped' || o.status === 'active') && o.lines.length > 0) {
        const returnBy = o.lines.map((l) => l.endDate).sort().slice(-1)[0]
        const diff = dayDiff(today, returnBy)
        if (diff > 2) continue
        const when =
          diff < -1 ? `เกินกำหนดคืน ${-diff - 1} วัน` : diff <= 0 ? 'ควรได้รับคืนวันนี้–พรุ่งนี้' : `ลูกค้าส่งคืนภายใน ${formatThaiDateWithWeekday(returnBy)}`
        list.push({ order: o, kind: 'back', tone: diff < -1 ? 'problem' : 'progress', when, sort: diff })
      }
    }

    return list.sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone] || a.sort - b.sort)
  }, [data, today])

  // งานที่ต้องลงมือจริง (ไม่นับชุดที่ยังอยู่กับลูกค้า)
  const todo = tasks?.filter((t) => t.tone !== 'progress') ?? null
  const urgent = todo?.filter((t) => t.tone === 'problem').length ?? 0

  // ---------------- ตัวเลขหลัก ----------------
  const kpi = useMemo(() => {
    if (!data) return null
    const monthStart = `${today.slice(0, 7)}-01`
    const y = Number(today.slice(0, 4))
    const m = Number(today.slice(5, 7))
    const d = Number(today.slice(8, 10))
    // เทียบช่วงเดียวกันของเดือนก่อน (วันที่ 1 ถึงวันนี้) ไม่ใช่ทั้งเดือน — กลางเดือนจะได้ไม่ดูเหมือนตกตลอด
    const lastStart = toISODate(new Date(y, m - 2, 1))
    const lastSameDay = toISODate(new Date(y, m - 2, Math.min(d, new Date(y, m - 1, 0).getDate())))
    const counted = (o: OrderSummary) => BLOCKING.includes(o.status)
    const ordersNow = data.orders.filter((o) => counted(o) && createdDay(o) >= monthStart).length
    const ordersLast = data.orders.filter((o) => counted(o) && createdDay(o) >= lastStart && createdDay(o) <= lastSameDay).length

    return {
      ordersNow,
      ordersLast,
      util: utilization(data, today, 30),
      rentable: data.items.filter((i) => i.productActive && i.condition === 'available').length,
      deposits: depositsHeld(data, today, 7),
    }
  }, [data, today])

  // ---------------- ออเดอร์ตามขั้นตอน ----------------
  const pipeline = useMemo(() => {
    if (!data) return null
    const n = (fn: (o: OrderSummary) => boolean) => data.orders.filter(fn).length
    return [
      { label: 'รอลูกค้าชำระ', count: n((o) => o.status === 'pending_payment'), href: '/admin/orders?tab=unpaid' },
      { label: 'ตรวจยอดชำระ', count: n((o) => o.status === 'manual_review'), href: '/admin/orders?tab=review' },
      { label: 'รอแพ็กส่ง', count: n((o) => o.status === 'paid'), href: '/admin/orders?tab=to_ship' },
      { label: 'อยู่กับลูกค้า', count: n((o) => o.status === 'shipped' || o.status === 'active'), href: '/admin/orders?tab=renting' },
      { label: 'รอตรวจสภาพ', count: n((o) => o.status === 'returned' || o.status === 'inspecting'), href: '/admin/orders?tab=returning' },
      {
        label: 'รอโอนเงินคืน',
        count: n(
          (o) =>
            o.refundStatus === 'pending' || o.refundStatus === 'failed' || o.goodsRefundStatus === 'pending' || o.goodsRefundStatus === 'failed',
        ),
        href: '/admin/orders?tab=refund',
      },
    ]
  }, [data])

  // ---------------- ชุดที่ยังไม่พร้อมเช่า ----------------
  const notReady = useMemo(() => {
    if (!data) return null
    const items = data.items.filter((i) => i.productActive && (i.condition === 'cleaning' || i.condition === 'damaged'))
    return {
      cleaning: items.filter((i) => i.condition === 'cleaning').length,
      damaged: items.filter((i) => i.condition === 'damaged').length,
      items,
    }
  }, [data])

  const weeks = useMemo(() => (data ? weeklyRevenue(data.orders, 8) : []), [data])

  const shownTasks = (tasks ?? []).filter((t) => taskFilter === 'all' || t.kind === taskFilter)
  const countOf = (k: Kind) => tasks?.filter((t) => t.kind === k).length ?? 0
  const dateLabel = new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const skeleton = (h = 'h-48') => <div className={`m-5 ${h} animate-pulse rounded-xl bg-[#F5F4F8]`} />

  return (
    <AdminLayout>
      <div className="px-5 py-7 sm:px-8">
        {/* ---------- หัวหน้า ---------- */}
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-[#5B6472]">{greeting()} · {dateLabel}</p>
            <h1 className="mt-1 text-[28px] font-bold leading-tight text-[#263544]">
              {!todo ? 'กำลังโหลด…' : todo.length === 0 ? 'วันนี้ไม่มีงานค้าง' : `วันนี้มีงานรอ ${todo.length} รายการ`}
            </h1>
            <p className="mt-1 text-sm text-[#5B6472]">
              {urgent > 0 ? `มี ${urgent} รายการที่เลยกำหนดหรือมีปัญหา ทำก่อนเป็นอันดับแรก` : 'ดูงานที่ต้องทำ คิวชุด และรายได้ได้จากหน้านี้'}
            </p>
          </div>
          <Link href="/admin/orders" className={secondaryButtonClass}>
            ไปหน้าออเดอร์
            <ArrowRightIcon size={16} />
          </Link>
        </header>

        {error && (
          <p role="alert" className="mb-6 rounded-xl bg-[#FDE8E8] px-4 py-3 text-sm text-[#B42318]">
            โหลดข้อมูลไม่สำเร็จ: {error}
          </p>
        )}

        {/* ---------- ตัวเลขหลัก 4 ใบ ---------- */}
        <section aria-label="ตัวเลขหลัก" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile
            label="งานรอวันนี้"
            icon={<ClipboardTextIcon size={18} />}
            value={todo ? todo.length : null}
            note={todo ? (urgent ? `ด่วน ${urgent} รายการ` : 'ไม่มีงานเลยกำหนด') : undefined}
            noteTone={urgent ? 'problem' : undefined}
          />
          <StatTile
            label="ออเดอร์ใหม่ เดือนนี้"
            icon={<ShoppingBagIcon size={18} />}
            value={kpi ? kpi.ordersNow : null}
            delta={kpi ? { now: kpi.ordersNow, before: kpi.ordersLast } : undefined}
            note="เทียบช่วงเดียวกันเดือนก่อน"
          />
          <StatTile
            label="ชุดถูกจอง 30 วันข้างหน้า"
            icon={<CalendarCheckIcon size={18} />}
            value={kpi ? (kpi.util != null ? `${Math.round(kpi.util * 100)}%` : '—') : null}
            meter={kpi?.util ?? undefined}
            note={kpi ? `จากชุดพร้อมเช่า ${kpi.rentable} ตัว · ต่ำ = ถึงเวลาโปรโมต` : undefined}
          />
          <StatTile
            label="มัดจำที่ต้องโอนคืนใน 7 วัน"
            icon={<CoinsIcon size={18} />}
            value={kpi ? formatBaht(kpi.deposits.dueSoon) : null}
            note={kpi ? `ร้านถือมัดจำอยู่ทั้งหมด ${formatBaht(kpi.deposits.held)}` : undefined}
          />
        </section>

        {/* ---------- งานที่ต้องทำ | ออเดอร์ตามขั้นตอน ---------- */}
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <Panel
            className="lg:col-span-2"
            bodyClassName=""
            title="งานที่ต้องทำ"
            description="เรียงจากเรื่องด่วนก่อน · กดเพื่อเปิดออเดอร์"
            action={
              <Segmented
                label="กรองงาน"
                value={taskFilter}
                onChange={setTaskFilter}
                options={[
                  { value: 'all', label: 'ทั้งหมด' },
                  { value: 'money', label: 'เงิน', count: countOf('money') },
                  { value: 'ship', label: 'ส่ง', count: countOf('ship') },
                  { value: 'back', label: 'รับคืน', count: countOf('back') },
                ]}
              />
            }
          >
            {!tasks ? (
              skeleton('h-40')
            ) : shownTasks.length === 0 ? (
              <p className="flex items-center gap-2 px-5 py-8 text-sm text-[#6B7280]">
                <CheckCircleIcon size={18} weight="fill" className="text-[#2E9E62]" />
                ไม่มีงานค้าง
              </p>
            ) : (
              <>
                <ul className="divide-y divide-[#EEEDF2]">
                  {shownTasks.slice(0, 7).map((t) => (
                    <li key={`${t.kind}-${t.order.id}-${t.when}`}>
                      <Link href={orderHref(t.order)} className="flex items-center gap-3 px-5 py-3 transition hover:bg-[#FAFAFC]">
                        <span
                          aria-hidden
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F5F4F8] text-[#5B6472]"
                        >
                          {KIND[t.kind].icon}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-[#263544]">{t.order.shipName}</span>
                          <span className="block text-xs tabular-nums text-[#6B7280]">
                            {KIND[t.kind].label} · {t.order.orderNumber} · {formatBaht(t.order.grandTotal)}
                          </span>
                        </span>
                        <StatusBadge tone={t.tone}>{t.when}</StatusBadge>
                      </Link>
                    </li>
                  ))}
                </ul>
                {shownTasks.length > 7 && (
                  <Link
                    href={taskFilter === 'all' ? '/admin/orders' : KIND[taskFilter].href}
                    className="block border-t border-[#EEEDF2] px-5 py-2.5 text-xs font-medium text-brand-strong hover:bg-[#FAFAFC]"
                  >
                    ดูทั้งหมด {shownTasks.length} รายการ
                  </Link>
                )}
              </>
            )}
          </Panel>

          <Panel title="ออเดอร์ตามขั้นตอน" description="ออเดอร์ที่ยังไม่ปิด · กดเพื่อดูรายการ">
            {!pipeline ? (
              <div className="h-40 animate-pulse rounded-xl bg-[#F5F4F8]" />
            ) : (
              <MeterList rows={pipeline} />
            )}
          </Panel>
        </div>

        {/* ---------- รายได้ | ชุดไม่พร้อมเช่า ---------- */}
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <Panel
            className="lg:col-span-2"
            bodyClassName=""
            title="รายได้รายสัปดาห์"
            description="ค่าเช่า + ค่าซัก และยอดขายสินค้า จากออเดอร์ที่ชำระแล้ว (ไม่รวมมัดจำและค่าส่ง)"
          >
            {data ? <WeeklyRevenueChart weeks={weeks} /> : skeleton()}
          </Panel>

          <Panel
            title="ชุดที่ยังไม่พร้อมเช่า"
            description="ซักหรือซ่อมให้เสร็จ ชุดจะกลับมาจองได้"
            action={
              <Link href="/admin/inventory" className="text-xs font-medium text-brand-strong hover:underline">
                ดูสต็อก
              </Link>
            }
          >
            {!notReady ? (
              <div className="h-40 animate-pulse rounded-xl bg-[#F5F4F8]" />
            ) : notReady.items.length === 0 ? (
              <p className="flex items-center gap-2 py-3 text-sm text-[#6B7280]">
                <CheckCircleIcon size={18} weight="fill" className="text-[#2E9E62]" />
                ทุกชุดพร้อมเช่า
              </p>
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-3">
                  {(['cleaning', 'damaged'] as const).map((c) => (
                    <div key={c} className="rounded-xl bg-[#F7F6FA] px-3 py-2.5">
                      <dt className="text-xs text-[#6B7280]">{CONDITION_LABEL[c]}</dt>
                      <dd className="text-xl font-bold tabular-nums text-[#263544]">{notReady[c]}</dd>
                    </div>
                  ))}
                </dl>
                <ul className="mt-3 divide-y divide-[#EEEDF2]">
                  {notReady.items.slice(0, 5).map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate text-[#263544]">{i.productName}</span>
                        <span className="block text-xs tabular-nums text-[#6B7280]">
                          {i.itemCode}
                          {i.size ? ` · ${i.size}` : ''}
                        </span>
                      </span>
                      <StatusBadge tone={i.condition === 'damaged' ? 'problem' : 'action'}>{CONDITION_LABEL[i.condition]}</StatusBadge>
                    </li>
                  ))}
                </ul>
                {notReady.items.length > 5 && (
                  <p className="mt-2 text-xs text-[#6B7280]">และอีก {notReady.items.length - 5} ชุด</p>
                )}
              </>
            )}
          </Panel>
        </div>

        {/* ---------- คิวชุด (กว้างเต็ม เพราะเป็นตาราง 21 วัน) ---------- */}
        <Panel
          className="mt-4"
          bodyClassName=""
          title="คิวชุด 3 สัปดาห์"
          description="ชุดแต่ละตัวถูกจองวันไหน → ช่วงที่ว่างเยอะให้โปรโมต · ชี้แถบเพื่อดูรายละเอียด กดเพื่อเปิดออเดอร์"
        >
          {data ? <OccupancyBoard data={data} /> : skeleton()}
        </Panel>
      </div>
    </AdminLayout>
  )
}

// การ์ดตัวเลข: ป้าย + ไอคอน · ตัวเลขใหญ่ · เทียบเดือนก่อน (ลูกศร + ข้อความ ไม่ใช้สีอย่างเดียว) หรือแถบสัดส่วน
function StatTile({
  label,
  icon,
  value,
  note,
  noteTone,
  delta,
  meter,
}: {
  label: string
  icon: ReactNode
  value: ReactNode | null
  note?: string
  noteTone?: 'problem'
  delta?: { now: number; before: number }
  meter?: number
}) {
  const change = delta && delta.before > 0 ? Math.round(((delta.now - delta.before) / delta.before) * 100) : null
  return (
    <div className="flex flex-col rounded-2xl border border-[#E4E3EA] bg-white px-5 py-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-[#5B6472]">{label}</p>
        <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F5F4F8] text-[#5B6472]">
          {icon}
        </span>
      </div>
      {value === null ? (
        <div className="mt-2 h-8 w-20 animate-pulse rounded-lg bg-[#F5F4F8]" />
      ) : (
        <p className="mt-1 text-[28px] font-bold leading-tight tabular-nums tracking-tight text-[#263544]">{value}</p>
      )}
      {meter !== undefined && (
        <div
          role="meter"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(meter * 100)}
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#EEEDF2]"
        >
          <div className="h-full rounded-full bg-[#263544]" style={{ width: `${Math.min(100, meter * 100)}%` }} />
        </div>
      )}
      <p className={`mt-auto flex flex-wrap items-center gap-x-1.5 pt-2 text-xs ${noteTone === 'problem' ? 'font-medium text-[#B42318]' : 'text-[#6B7280]'}`}>
        {delta && (
          <span className="inline-flex items-center gap-0.5 font-semibold text-[#263544]">
            {change === null ? (
              delta.before === 0 && delta.now > 0 ? 'ใหม่' : '—'
            ) : (
              <>
                {change > 0 ? <ArrowUpIcon size={12} weight="bold" /> : change < 0 ? <ArrowDownIcon size={12} weight="bold" /> : null}
                {change > 0 ? '+' : ''}
                {change}%
              </>
            )}
          </span>
        )}
        {note}
      </p>
    </div>
  )
}

// รายการพร้อมแถบความยาว เรียงตามขั้นตอนจริง (ไม่ใช้โดนัท — เทียบค่าที่ใกล้กันได้แม่นกว่า) · สีเดียว
function MeterList({ rows }: { rows: { label: string; count: number; href: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count))
  const total = rows.reduce((s, r) => s + r.count, 0)
  return (
    <>
      <p className="mb-3 text-sm text-[#5B6472]">
        <span className="text-2xl font-bold tabular-nums text-[#263544]">{total}</span> ออเดอร์ในระบบ
      </p>
      <ul className="space-y-1">
        {rows.map((r) => (
          <li key={r.label}>
            <Link href={r.href} className="-mx-2 block rounded-lg px-2 py-1.5 transition hover:bg-[#FAFAFC]">
              <span className="flex items-baseline justify-between gap-3 text-sm">
                <span className={r.count ? 'text-[#263544]' : 'text-[#9AA3AF]'}>{r.label}</span>
                <span className="font-semibold tabular-nums text-[#263544]">{r.count}</span>
              </span>
              <span aria-hidden className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[#EEEDF2]">
                <span className="block h-full rounded-full bg-[#263544]" style={{ width: `${(r.count / max) * 100}%` }} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
