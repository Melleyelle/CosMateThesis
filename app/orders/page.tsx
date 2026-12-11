'use client'
/* eslint-disable @next/next/no-img-element */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { CaretRightIcon, ImageIcon, StarIcon } from '@phosphor-icons/react'
import CustomerLayout from '@/app/components/customer/CustomerLayout'
import EmptyState from '@/app/components/EmptyState'
import { fetchMyOrders, type OrderSummary } from '@/utils/customer/fetchOrders'
import { ORDER_STATUS_BADGE, ORDER_STATUS_LABEL } from '@/utils/orderStatus'
import { formatBaht, formatThaiDateWithWeekday } from '@/utils/dateUtils'
import { fetchMyConsumableReviews, fetchMyReviewsByOrderItem } from '@/utils/customer/reviews'

export default function MyOrdersPage() {
  const [orders, setOrders] = useState<OrderSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reviewedItemIds, setReviewedItemIds] = useState<Set<string>>(new Set())
  const [reviewedPurchaseIds, setReviewedPurchaseIds] = useState<Set<string>>(new Set())

  useEffect(() => {
    fetchMyOrders().then(async ({ data, error }) => {
      if (error) setLoadError(error)
      else {
        setOrders(data)
        const completedItemIds = data.filter((o) => o.status === 'completed').flatMap((o) => o.lines.map((l) => l.id))
        // สินค้าซื้อขาด (Step 44): นับเฉพาะออเดอร์ที่จบแล้ว ให้ป้าย "รอรีวิว" ขึ้นที่เดียวกับชุด
        const completedPurchaseIds = data
          .filter((o) => o.status === 'completed')
          .flatMap((o) => o.purchases.filter((p) => p.consumableId && p.refundedQty < p.qty).map((p) => p.id))
        const [reviews, goodsReviews] = await Promise.all([
          fetchMyReviewsByOrderItem(completedItemIds),
          fetchMyConsumableReviews(completedPurchaseIds),
        ])
        setReviewedItemIds(new Set(Object.keys(reviews)))
        setReviewedPurchaseIds(new Set(Object.keys(goodsReviews)))
      }
      setLoading(false)
    })
  }, [])

  const pendingCount = orders.filter((o) => o.status === 'pending_payment').length
  const needsReview = (o: OrderSummary) =>
    o.status === 'completed' &&
    (o.lines.some((l) => !l.bundledWith && !reviewedItemIds.has(l.id)) ||
      o.purchases.some((p) => p.consumableId && p.refundedQty < p.qty && !reviewedPurchaseIds.has(p.id)))
  const toReviewCount = orders.filter(needsReview).length

  return (
    <CustomerLayout>
      {/* design v2 (design-system.md): เส้น 1px · เงาแข็งเฉพาะตอน hover (.lift) */}
      <div className="theme-v2">
      <h1 className="text-2xl font-bold text-[#263544]">ออเดอร์ของฉัน</h1>
      <p className="mb-6 text-base text-[#263544]/60">ติดตามสถานะการเช่า การจัดส่ง และการคืนชุด</p>

      {pendingCount > 0 && (
        <p className="mb-4 rounded-card border border-line bg-[#FFF3B0] px-4 py-3 text-base text-[#263544]">
          มี {pendingCount} ออเดอร์ที่ยังไม่ได้ชำระเงิน กดเข้าไปเพื่อชำระหรือยกเลิกได้เลย
        </p>
      )}

      {toReviewCount > 0 && (
        <p className="mb-4 flex items-center gap-2 rounded-card border border-line bg-[#FDE3EE] px-4 py-3 text-base text-[#263544]">
          <StarIcon size={18} weight="fill" className="flex-shrink-0 text-[#F5B400]" />
          มี {toReviewCount} ออเดอร์ที่จบการเช่าแล้ว รอคุณรีวิวอยู่
        </p>
      )}

      {loading && (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-gray-100" />
          ))}
        </div>
      )}

      {!loading && loadError && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-6 text-center text-base text-red-600">
          {loadError}
        </p>
      )}

      {!loading && !loadError && orders.length === 0 && (
        // empty state ตาม design v2: ไม่มีกรอบและไม่มีพื้น
        <EmptyState
          title="ยังไม่มีออเดอร์"
          action={
            <Link href="/costumes" className="font-semibold text-[#E5457F] hover:underline">
              เริ่มเลือกชุดกันเลย
            </Link>
          }
        />
      )}

      {!loading && !loadError && orders.length > 0 && (
        <ul className="space-y-3">
          {orders.map((order) => {
            const first = order.lines[0]
            // ออเดอร์ซื้ออย่างเดียว (Step 44): ไม่มีรายการเช่า ใช้สินค้าชิ้นแรกแทน
            const firstGoods = first ? null : order.purchases[0]
            const goodsCount = order.purchases.length
            return (
              <li key={order.id}>
                <Link
                  href={`/orders/${order.id}`}
                  className="lift focus-ring flex items-center gap-4 rounded-card border border-line bg-white p-4"
                >
                  <div className="h-20 w-16 flex-shrink-0 overflow-hidden rounded-xl bg-[#FDE3EE]">
                    {first?.coverImageUrl || firstGoods?.imageUrl ? (
                      <img src={first?.coverImageUrl ?? firstGoods?.imageUrl ?? ''} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[#E5457F]/40">
                        <ImageIcon size={22} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-bold text-[#263544]">{order.orderNumber}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${ORDER_STATUS_BADGE[order.status]}`}>
                        {ORDER_STATUS_LABEL[order.status]}
                      </span>
                      {needsReview(order) && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-line bg-[#FFF3B0] px-2.5 py-0.5 text-sm font-semibold text-[#263544]">
                          <StarIcon size={12} weight="fill" className="text-[#F5B400]" />
                          รอรีวิว
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-base text-[#263544]">
                      {first
                        ? `${first.productName}${first.size ? ` · ไซส์ ${first.size}` : ''}`
                        : firstGoods
                          ? `${firstGoods.name} × ${firstGoods.qty}`
                          : '—'}
                      {order.lines.length > 1 && ` และอีก ${order.lines.length - 1} ชุด`}
                      {first && goodsCount > 0 && ` · สินค้า ${goodsCount} รายการ`}
                      {!first && goodsCount > 1 && ` และอีก ${goodsCount - 1} รายการ`}
                    </p>
                    {first && (
                      <p className="text-base text-[#263544]/60">ใช้งาน {formatThaiDateWithWeekday(first.startDate)}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-brand">{formatBaht(order.grandTotal)}</p>
                    <CaretRightIcon size={18} className="ml-auto mt-1 text-[#263544]/40" />
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      </div>
    </CustomerLayout>
  )
}
