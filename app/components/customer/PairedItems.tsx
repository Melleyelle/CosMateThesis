'use client'

// "ซื้อคู่กัน" ใต้ส่วนจองในหน้าชุด (Step 45) · ดึงคู่ด้วย utils/customer/pairings.ts
// พร็อพ: เลือกวันในหน้าชุดแล้ว + พร็อพมีไซส์เดียว + ไม่มีรองเท้าผูก → เพิ่มลงตะกร้าได้ทันที ใช้วันเดียวกับชุด
//        (วันเดียวกัน = รอบเดียวกันในตะกร้า ออกเป็นออเดอร์เดียว ค่าส่งครั้งเดียว) · นอกนั้นพาไปหน้าพร็อพพร้อมวันที่
// สินค้า: เพิ่มลงตะกร้าสินค้าทีละชิ้น · ของหมดไม่แสดง
// ปุ่มเหล่านี้ไม่ข้ามการตรวจใด ๆ ฐานข้อมูลตรวจซ้ำตอนสร้างออเดอร์เหมือนของที่ลูกค้าหาเอง

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CheckIcon, ImageIcon, PlusIcon, StarIcon } from '@phosphor-icons/react'
import { addToCart, cartKeyOf, setCartDelivery, useCart } from '@/utils/customer/cart'
import { addGoods, useGoodsCart } from '@/utils/customer/goodsCart'
import { fetchUnavailableDates, unavailableKey } from '@/utils/customer/fetchVariantSummaries'
import { fetchPairings, type PairedProp, type Pairings } from '@/utils/customer/pairings'
import type { ShopItem } from '@/utils/customer/shop'
import type { DeliveryMethod } from '@/utils/customer/bookingSettings'
import { loginHref } from '@/utils/customer/authUser'
import { formatBaht, formatThaiDate } from '@/utils/dateUtils'

type Props = {
  costume: { id: string; seriesName: string | null; characterName: string | null }
  excludeProductIds?: string[]
  activeDate: string | null
  rentalDays: number
  delivery: DeliveryMethod
  daysAhead: number
}

export default function PairedItems({ costume, excludeProductIds, activeDate, rentalDays, delivery, daysAhead }: Props) {
  const router = useRouter()
  const [pairings, setPairings] = useState<{ key: string; data: Pairings } | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const excludeKey = (excludeProductIds ?? []).join(',')
  const loadKey = `${costume.id}|${excludeKey}`

  useEffect(() => {
    let cancelled = false
    fetchPairings({ ...costume, excludeProductIds: excludeKey ? excludeKey.split(',') : [] }).then((data) => {
      if (!cancelled) setPairings({ key: loadKey, data })
    })
    return () => {
      cancelled = true
    }
    // costume เป็น object ใหม่ทุก render · ใช้ loadKey แทน
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadKey])

  const data = pairings?.key === loadKey ? pairings.data : null
  const props = data?.props ?? []
  const goods = data?.goods ?? []

  // พร็อพที่เพิ่มจากที่นี่ได้ทันที: ตรวจว่าว่างวันเดียวกับชุดไหม (ไม่ล็อกชุด แค่บอกลูกค้า)
  const quickProps = props.filter(canQuickAdd)
  const checkKey =
    activeDate && quickProps.length > 0
      ? `${quickProps.map((p) => p.variants[0].id).join(',')}|${rentalDays}|${delivery}`
      : null
  const [busy, setBusy] = useState<{ key: string; dates: Record<string, Set<string>> } | null>(null)
  useEffect(() => {
    if (!checkKey) return
    const [ids, days, method] = checkKey.split('|')
    let cancelled = false
    fetchUnavailableDates(
      ids.split(',').map((id) => ({ variantId: id, rentalDays: Number(days), delivery: method as DeliveryMethod })),
      daysAhead,
    ).then((dates) => {
      if (!cancelled) setBusy({ key: checkKey, dates })
    })
    return () => {
      cancelled = true
    }
  }, [checkKey, daysAhead])
  const busyDates = busy && busy.key === checkKey ? busy.dates : null

  const { items: cartItems } = useCart()
  const { lines: goodsLines } = useGoodsCart()

  if (props.length === 0 && goods.length === 0) return null

  function propState(p: PairedProp): 'link' | 'checking' | 'busy' | 'ready' | 'inCart' {
    if (!activeDate || !canQuickAdd(p)) return 'link'
    const v = p.variants[0]
    const key = cartKeyOf({ variantId: v.id, startDate: activeDate, rentalDays })
    if (cartItems.some((i) => cartKeyOf(i) === key)) return 'inCart'
    if (!busyDates) return 'checking'
    return busyDates[unavailableKey(v.id, rentalDays, delivery)]?.has(activeDate) ? 'busy' : 'ready'
  }

  function propHref(p: PairedProp) {
    return activeDate ? `/costumes/${p.id}?start=${activeDate}&days=${rentalDays}` : `/costumes/${p.id}`
  }

  function addProp(p: PairedProp) {
    if (!activeDate) return
    const v = p.variants[0]
    let result = addToCart(v.id, activeDate, rentalDays, delivery)
    if (result === 'mismatch') {
      const label = delivery === 'pickup' ? 'รับเองที่ร้าน' : 'จัดส่ง'
      const current = delivery === 'pickup' ? 'จัดส่ง' : 'รับเองที่ร้าน'
      if (!confirm(`ตะกร้าของคุณเป็นแบบ "${current}"\nเปลี่ยนทั้งตะกร้าเป็น "${label}" ไหม?`)) return
      setCartDelivery(delivery)
      result = addToCart(v.id, activeDate, rentalDays, delivery)
    }
    if (result === 'login') return router.push(loginHref(window.location.pathname + window.location.search))
    setMessage({ ok: true, text: `เพิ่ม "${p.name}" ลงตะกร้าแล้ว ใช้วันเดียวกับชุด` })
  }

  function addItem(g: ShopItem) {
    const result = addGoods(g.id, 1, g.stockQty)
    if (result === 'login') return router.push(loginHref(window.location.pathname + window.location.search))
    if (result === 'full') return setMessage({ ok: false, text: `ใส่ "${g.name}" เพิ่มไม่ได้แล้ว ครบจำนวนที่มีหรือครบ 10 ชิ้น` })
    setMessage({ ok: true, text: `เพิ่ม "${g.name}" ลงตะกร้าแล้ว` })
  }

  return (
    <section id="paired" className="mt-12 scroll-mt-24 border-t border-line pt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-h2 font-bold text-ink">ซื้อคู่กันกับชุดนี้</h2>
          <p className="mt-1 text-base text-[#263544]/60">
            {activeDate
              ? `พร็อพที่เพิ่มจากตรงนี้ใช้วันเดียวกับชุด (${formatThaiDate(activeDate)} · ${rentalDays} วัน) ส่งมาในกล่องเดียวกัน`
              : 'เลือกวันใช้งานด้านบนก่อน แล้วเพิ่มพร็อพลงตะกร้าพร้อมชุดได้ทันที'}
          </p>
        </div>
        {message && (
          <p role="status" className={`text-base font-medium ${message.ok ? 'text-[#1F7A4D]' : 'text-[#B42318]'}`}>
            {message.text}
            {message.ok && (
              <Link href="/cart" className="ml-2 font-semibold text-brand hover:underline">
                ไปที่ตะกร้า
              </Link>
            )}
          </p>
        )}
      </div>

      {props.length > 0 && (
        <>
          <h3 className="mt-6 text-base font-bold text-ink">พร็อพเช่าเข้าชุด</h3>
          <ul className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {props.map((p) => {
              const state = propState(p)
              return (
                <li key={p.id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white">
                  <Link href={propHref(p)} className="focus-ring group block">
                    <Thumb url={p.coverImageUrl} alt={p.name} />
                    <div className="px-3 pt-3">
                      <p className="line-clamp-2 text-base font-semibold text-ink group-hover:underline">{p.name}</p>
                      <Rating avg={p.avgRating} count={p.reviewCount} />
                      <p className="mt-1 text-base font-bold text-brand">เช่า เริ่มต้น {formatBaht(p.minPrice)}</p>
                      <p className="text-sm text-[#263544]/55">
                        {p.variants.length > 1 ? `${p.variants.length} ไซส์` : `ไซส์ ${p.variants[0].size}`} · มีมัดจำ
                      </p>
                    </div>
                  </Link>
                  <div className="mt-auto p-3">
                    {state === 'ready' ? (
                      <ActionButton onClick={() => addProp(p)}>
                        <PlusIcon size={16} weight="bold" />
                        เพิ่มพร้อมชุด
                      </ActionButton>
                    ) : state === 'inCart' ? (
                      <Done>อยู่ในตะกร้าแล้ว</Done>
                    ) : state === 'busy' ? (
                      <p className="rounded-full bg-sunken py-2 text-center text-sm text-[#263544]/70">ไม่ว่างวันที่เลือก</p>
                    ) : state === 'checking' ? (
                      <p className="py-2 text-center text-sm text-[#263544]/50">กำลังเช็กวันว่าง…</p>
                    ) : (
                      <Link
                        href={propHref(p)}
                        className="lift focus-ring block rounded-full border border-line bg-white py-2 text-center text-sm font-bold text-ink"
                      >
                        {activeDate ? 'เลือกไซส์' : 'ดูพร็อพ'}
                      </Link>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}

      {goods.length > 0 && (
        <>
          <h3 className="mt-8 text-base font-bold text-ink">สินค้าที่ใช้คู่กัน (ซื้อขาด ไม่ต้องคืน)</h3>
          <ul className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {goods.map((g) => {
              const inCart = goodsLines.find((l) => l.consumableId === g.id)?.qty ?? 0
              return (
                <li key={g.id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white">
                  <Link href={`/shop/${g.id}`} className="focus-ring group block">
                    <Thumb url={g.imageUrls[0] ?? null} alt={g.name} />
                    <div className="px-3 pt-3">
                      <p className="line-clamp-2 text-base font-semibold text-ink group-hover:underline">{g.name}</p>
                      <Rating avg={g.avgRating} count={g.reviewCount} />
                      <p className="mt-1 text-base font-bold text-brand">{formatBaht(g.price)}</p>
                      {g.hygiene && <p className="text-sm text-[#263544]/55">แกะแล้วคืนไม่ได้</p>}
                    </div>
                  </Link>
                  <div className="mt-auto p-3">
                    {inCart > 0 ? (
                      <button
                        type="button"
                        onClick={() => addItem(g)}
                        className="focus-ring flex w-full items-center justify-center gap-1.5 rounded-full bg-brand-soft py-2 text-sm font-bold text-ink"
                      >
                        <CheckIcon size={16} weight="bold" />
                        ในตะกร้า {inCart} ชิ้น · เพิ่มอีก
                      </button>
                    ) : (
                      <ActionButton onClick={() => addItem(g)}>
                        <PlusIcon size={16} weight="bold" />
                        ใส่ตะกร้า
                      </ActionButton>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
          <p className="mt-3 text-sm text-[#263544]/55">
            ซื้อพร้อมชุดได้เลย ระบบรวมเป็นออเดอร์เดียวกับวันเช่าที่เลือกในตะกร้า ค่าส่งไม่เพิ่ม
          </p>
        </>
      )}
    </section>
  )
}

// ไซส์เดียว + ไม่มีรองเท้าผูก = ไม่มีอะไรให้เลือกแล้ว เพิ่มจากที่นี่ได้เลย
function canQuickAdd(p: PairedProp) {
  return p.variants.length === 1 && !p.hasSetShoes
}

function Thumb({ url, alt }: { url: string | null; alt: string }) {
  return (
    <div className="aspect-square overflow-hidden bg-[#FDE3EE]">
      {url ? (
        <img src={url} alt={alt} className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]" />
      ) : (
        <div className="flex h-full items-center justify-center text-[#E5457F]/50">
          <ImageIcon size={36} />
        </div>
      )}
    </div>
  )
}

function Rating({ avg, count }: { avg: number | null; count: number }) {
  if (!count || avg == null) return null
  return (
    <p className="mt-0.5 flex items-center gap-1 text-sm text-[#263544]/70">
      <StarIcon size={14} weight="fill" className="text-[#F5B400]" />
      {avg.toFixed(1)} ({count})
    </p>
  )
}

function ActionButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="lift focus-ring flex w-full items-center justify-center gap-1.5 rounded-full border border-line bg-white py-2 text-sm font-bold text-ink"
    >
      {children}
    </button>
  )
}

function Done({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center justify-center gap-1.5 rounded-full bg-brand-soft py-2 text-sm font-bold text-ink">
      <CheckIcon size={16} weight="bold" />
      {children}
    </p>
  )
}
