'use client'
/* eslint-disable @next/next/no-img-element */

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ImageIcon, MinusIcon, PlusIcon, TrashIcon, WarningCircleIcon } from '@phosphor-icons/react'
import CustomerLayout from '@/app/components/customer/CustomerLayout'
import CheckBadge from '@/app/components/customer/CheckBadge'
import EmptyState from '@/app/components/EmptyState'
import CostumeGridCard from '@/app/components/customer/CostumeGridCard'
import {
  MAX_ITEMS_PER_ORDER,
  cartKeyOf as keyOf,
  setCartItemSubstitute,
  encodeCheckoutItems,
  parseDelivery,
  removeFromCart,
  sameOrderRound,
  setCartDelivery,
  useCart,
  type CartItem,
} from '@/utils/customer/cart'
import { fetchPieces, priceLine, type PieceInfo } from '@/utils/customer/pieces'
import { quoteLines, type LineQuote } from '@/utils/customer/deposits'
import {
  fetchUnavailableDates,
  fetchVariantSummaries,
  unavailableKey,
  type VariantSummary,
} from '@/utils/customer/fetchVariantSummaries'
import { fetchCatalog, type CatalogCostume } from '@/utils/customer/fetchCatalog'
import { useRequireLogin } from '@/utils/customer/authUser'
import { useRiderOffer } from '@/utils/customer/riderOffer'
import {
  DEFAULT_BOOKING_SETTINGS,
  DELIVERY_LABEL,
  fetchBookingSettings,
  getRentalTimeline,
  minStartOffset,
  shippingFee,
  shippingFeeVaries,
  riderFeeNote,
  type BookingSettings,
  type DeliveryMethod,
} from '@/utils/customer/bookingSettings'
import { addDays, formatBaht, formatThaiDateLong, todayISO } from '@/utils/dateUtils'
import { MAX_QTY_PER_LINE, encodeGoods, removeGoods, setGoodsQty, useGoodsCart, type GoodsLine } from '@/utils/customer/goodsCart'
import { fetchShopItemsByIds, type ShopItem } from '@/utils/customer/shop'

type ItemStatus = 'ok' | 'closed' | 'pieces_changed' | 'too_soon' | 'booked' | 'bad_days' | 'shoe_busy'

const STATUS_MESSAGE: Record<Exclude<ItemStatus, 'ok'>, string> = {
  closed: 'ชุดหรือไซส์นี้ปิดให้เช่าแล้ว',
  pieces_changed: 'ชิ้นหรือรองเท้าที่เลือกไม่เปิดให้เช่าแล้ว กรุณาเลือกใหม่',
  too_soon: 'วันที่เลือกกระชั้นเกินไปแล้ว กรุณาเลือกวันใหม่',
  booked: 'วันที่เลือกถูกจองไปแล้ว กรุณาเลือกวันใหม่',
  bad_days: 'จำนวนวันเช่านี้ไม่เปิดให้จองแล้ว กรุณาเลือกใหม่',
  shoe_busy: 'รองเท้าไซส์ที่เลือกไม่ว่างช่วงนี้ เลือกไซส์อื่น หรือให้ร้านจัดหาคู่ใกล้เคียงให้',
}

type GoodsStatus = 'ok' | 'closed' | 'out' | 'short'

export default function CartPage() {
  const router = useRouter()
  const loggedIn = useRequireLogin()
  const { items: cart, delivery: cartDelivery, ready } = useCart()
  const { lines: goodsLines, ready: goodsReady } = useGoodsCart()

  // สินค้าซื้อขาด (Step 44): ราคา/สต็อกล่าสุดจากฐานข้อมูลทุกครั้งที่เปิดตะกร้า
  const [shopItems, setShopItems] = useState<Record<string, ShopItem> | null>(null)
  const [goodsError, setGoodsError] = useState<string | null>(null)
  // เก็บรายการที่ "ไม่เลือก" แทน → สินค้าในตะกร้าถูกเลือกไว้ให้เป็นค่าเริ่มต้น
  const [goodsExcluded, setGoodsExcluded] = useState<string[]>([])
  const goodsKey = useMemo(() => goodsLines.map((l) => l.consumableId).sort().join(','), [goodsLines])

  useEffect(() => {
    if (!goodsReady) return
    let cancelled = false
    fetchShopItemsByIds(goodsKey ? goodsKey.split(',') : []).then(({ data, error }) => {
      if (cancelled) return
      setShopItems(Object.fromEntries(data.map((g) => [g.id, g])))
      setGoodsError(error)
    })
    return () => {
      cancelled = true
    }
  }, [goodsReady, goodsKey])

  function goodsStatusOf(line: GoodsLine): GoodsStatus {
    const g = shopItems?.[line.consumableId]
    if (!g) return 'closed'
    if (g.stockQty <= 0) return 'out'
    if (line.qty > g.stockQty) return 'short'
    return 'ok'
  }
  const selectedGoods = goodsLines.filter((l) => !goodsExcluded.includes(l.consumableId) && goodsStatusOf(l) === 'ok')
  const goodsTotal = selectedGoods.reduce((sum, l) => sum + (shopItems?.[l.consumableId]?.price ?? 0) * l.qty, 0)
  const okGoodsIds = goodsLines.filter((l) => goodsStatusOf(l) === 'ok').map((l) => l.consumableId)
  const allGoodsSelected = okGoodsIds.length > 0 && okGoodsIds.every((id) => !goodsExcluded.includes(id))

  function toggleGoods(id: string) {
    setGoodsExcluded((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const [variants, setVariants] = useState<Record<string, VariantSummary>>({})
  const [unavailable, setUnavailable] = useState<Record<string, Set<string>>>({})
  const [pieces, setPieces] = useState<Record<string, PieceInfo>>({})
  const [settings, setSettings] = useState<BookingSettings>(DEFAULT_BOOKING_SETTINGS)
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<string[]>([])
  const [selectionReady, setSelectionReady] = useState(false)
  const [recommended, setRecommended] = useState<CatalogCostume[]>([])
  // ค่าเช่า/มัดจำตามชุดจริงตัวที่จะได้ (Step 25) ของรายการที่เลือก · ไม่มี = ใช้ราคาเริ่มต้นของไซส์
  const [quotes, setQuotes] = useState<Record<string, LineQuote | null>>({})

  // ร้านปิดรับเอง/ไรเดอร์ หรือที่อยู่หลักนอกพื้นที่ไรเดอร์ → ถือเป็นจัดส่ง แม้ตะกร้าเคยตั้งไว้
  const riderShown = useRiderOffer(settings)
  const delivery: DeliveryMethod =
    cartDelivery === 'pickup' && settings.pickupLocation
      ? 'pickup'
      : cartDelivery === 'rider' && riderShown
        ? 'rider'
        : 'ship'
  const deliveryOptions = (['ship', 'rider', 'pickup'] as const).filter(
    (m) => m === 'ship' || (m === 'rider' ? riderShown : !!settings.pickupLocation),
  )

  // แบ่งรายการตามออเดอร์ที่จะเกิด (วันใส่และจำนวนวันเดียวกัน) · วันใส่ใกล้สุดก่อน
  const rounds = useMemo(() => {
    const groups = new Map<string, CartItem[]>()
    for (const item of cart) {
      const key = `${item.startDate}:${item.rentalDays}`
      groups.set(key, [...(groups.get(key) ?? []), item])
    }
    return Array.from(groups, ([key, items]) => ({ key, items })).sort((a, b) => a.key.localeCompare(b.key))
  }, [cart])

  // โหลดใหม่เมื่อ (ไซส์, จำนวนวัน, วิธีรับ) ในตะกร้าเปลี่ยน — วันที่ว่างขึ้นกับทั้งจำนวนวันและวิธีรับ
  // ไซส์รองเท้าเช็กแยกจากไซส์ชุด: รองเท้าไม่ว่างไม่ทำให้ชุดจองไม่ได้ (Step 29)
  const requestKey = useMemo(
    () =>
      Array.from(
        new Set(
          cart.flatMap((i) =>
            [i.variantId, i.shoeVariantId].filter((id): id is string => !!id).map((id) => unavailableKey(id, i.rentalDays, cartDelivery)),
          ),
        ),
      )
        .sort()
        .join(','),
    [cart, cartDelivery],
  )

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    const requests = (requestKey ? requestKey.split(',') : []).map((k) => {
      const [variantId, days, method] = k.split(':')
      return { variantId, rentalDays: Number(days), delivery: parseDelivery(method) }
    })
    // ไซส์รองเท้าโหลดมาพร้อมไซส์ชุด เพื่อแสดงไซส์ และรู้ว่ารองเท้ายังเปิดให้เช่าอยู่ไหม
    const ids = Array.from(new Set(requests.map((r) => r.variantId)))
    Promise.all([fetchVariantSummaries(ids), fetchUnavailableDates(requests), fetchBookingSettings()]).then(
      async ([v, u, s]) => {
        const p = await fetchPieces(Object.values(v.data).map((x) => x.productId))
        if (cancelled) return
        setVariants(v.data)
        setUnavailable(u)
        setPieces(p)
        setSettings(s)
        setLoading(false)
        // ร้านปิดรับเองแล้ว แต่ตะกร้ายังตั้งเป็นรับเอง → กลับเป็นจัดส่ง (โหลดวันว่างแบบจัดส่งใหม่เอง)
        if (!s.pickupLocation && requests.some((r) => r.delivery === 'pickup')) setCartDelivery('ship')
        // ร้านปิดไรเดอร์ (Step 53) → กลับเป็นจัดส่งเหมือนกัน
        if (!s.rider.enabled && requests.some((r) => r.delivery === 'rider')) setCartDelivery('ship')
      },
    )
    return () => {
      cancelled = true
    }
  }, [ready, requestKey])

  const minStart = addDays(todayISO(), minStartOffset(settings, delivery))
  const priceOf = (v: VariantSummary, item: CartItem) =>
    priceLine(v, item.pieces, pieces, item.rentalDays, settings, item.shoeVariantId, quotes[keyOf(item)])

  function statusOf(item: CartItem): ItemStatus {
    const v = variants[item.variantId]
    if (!v) return 'closed'
    // รองเท้าที่เลือกไว้ถูกปิดขาย/ลบ หรือแอดมินเอารองเท้าออกจากชุด
    if (priceOf(v, item).invalid || (item.shoeVariantId && !variants[item.shoeVariantId])) return 'pieces_changed'
    if (item.rentalDays < settings.minRentalDays || item.rentalDays > settings.maxRentalDays) return 'bad_days'
    if (item.startDate < minStart) return 'too_soon'
    if (unavailable[unavailableKey(item.variantId, item.rentalDays, delivery)]?.has(item.startDate)) {
      return 'booked'
    }
    if (shoeBusy(item) && !item.shoeSubstitute) return 'shoe_busy'
    return 'ok'
  }

  function shoeBusy(item: CartItem): boolean {
    return !!item.shoeVariantId && !!unavailable[unavailableKey(item.shoeVariantId, item.rentalDays, delivery)]?.has(item.startDate)
  }

  // ครั้งแรกที่โหลดเสร็จ เลือกกลุ่มแรกที่ยังจองได้ไว้ให้ (สูงสุด 10 รายการต่อออเดอร์)
  // (ปรับ state ระหว่าง render ตามแนวทางของ React แทนการใช้ effect)
  if (!loading && !selectionReady) {
    setSelectionReady(true)
    const firstRound = rounds.map((r) => r.items.filter((i) => statusOf(i) === 'ok')).find((ok) => ok.length > 0) ?? []
    setSelected(firstRound.slice(0, MAX_ITEMS_PER_ORDER).map(keyOf))
  }

  // ชุดแนะนำ: ไม่ซ้ำกับของที่อยู่ในตะกร้า
  useEffect(() => {
    if (loading) return
    const inCart = new Set(Object.values(variants).map((v) => v.productId))
    fetchCatalog(12).then(({ data }) => setRecommended(data.filter((c) => !inCart.has(c.id)).slice(0, 4)))
  }, [loading, variants])

  const selectedItems = cart.filter((i) => selected.includes(keyOf(i)) && statusOf(i) === 'ok')

  // ถามค่าเช่า/มัดจำของรายการที่เลือกพร้อมกัน — ไซส์เดียวกันวันทับกันจะได้คนละตัว เหมือนตอนจองจริง
  const quoteRequest = JSON.stringify({
    delivery,
    items: selectedItems.map((i) => ({ key: keyOf(i), variantId: i.variantId, startDate: i.startDate, rentalDays: i.rentalDays, pieces: i.pieces })),
  })
  useEffect(() => {
    const req = JSON.parse(quoteRequest) as { delivery: typeof delivery; items: ({ key: string } & Parameters<typeof quoteLines>[0][number])[] }
    let cancelled = false
    quoteLines(req.items, req.delivery).then((res) => {
      if (!cancelled) setQuotes(res ? Object.fromEntries(req.items.map((i, idx) => [i.key, res[idx]])) : {})
    })
    return () => {
      cancelled = true
    }
  }, [quoteRequest])
  const totals = selectedItems.reduce(
    (acc, i) => {
      const v = variants[i.variantId]
      if (!v) return acc
      const p = priceOf(v, i)
      return {
        rental: acc.rental + p.rental,
        deposit: acc.deposit + p.deposit,
        laundry: acc.laundry + p.laundry,
      }
    },
    { rental: 0, deposit: 0, laundry: 0 },
  )
  const hasRental = selectedItems.length > 0
  const selectedCount = selectedItems.length + selectedGoods.length
  // ค่าส่งคิดต่อออเดอร์: สินค้าที่ซื้อส่งไปกล่องเดียวกับชุด ไม่คิดเพิ่ม
  const shipping = selectedCount > 0 ? shippingFee(settings, delivery) : 0
  const grandTotal = totals.rental + totals.deposit + totals.laundry + goodsTotal + shipping

  // เลือกรายการกลุ่มอื่น = ย้ายไปจองกลุ่มนั้น รายการกลุ่มเดิมหลุดจากที่เลือก
  function toggleItem(item: CartItem) {
    const k = keyOf(item)
    setSelected((prev) => {
      if (prev.includes(k)) return prev.filter((x) => x !== k)
      const sameRound = cart.filter((i) => prev.includes(keyOf(i)) && sameOrderRound(i, item)).map(keyOf)
      if (sameRound.length >= MAX_ITEMS_PER_ORDER) {
        alert(`เลือกได้สูงสุด ${MAX_ITEMS_PER_ORDER} รายการต่อออเดอร์`)
        return prev
      }
      return [...sameRound, k]
    })
  }

  function toggleRound(keys: string[], allSelected: boolean) {
    setSelected(allSelected ? [] : keys.slice(0, MAX_ITEMS_PER_ORDER))
  }

  function handleRemove(item: CartItem) {
    removeFromCart([item])
    setSelected((prev) => prev.filter((x) => x !== keyOf(item)))
  }

  // ชิ้นที่ไม่ว่างวันนั้น (ร้านหาของทดแทน) ตามตัวที่จะได้จริง · ต้องยอมรับก่อนไปชำระเงิน
  const substitutesOf = (item: CartItem) => quotes[keyOf(item)]?.substitutes ?? []
  const needsConsent = selectedItems.some((i) => substitutesOf(i).length > 0 && !i.substitute)

  function acceptSubstitute(item: CartItem) {
    const next = setCartItemSubstitute(item, true)
    setSelected((prev) => prev.map((x) => (x === keyOf(item) ? keyOf(next) : x)))
  }

  function handleCheckout() {
    if (selectedCount === 0 || needsConsent) return
    const params = new URLSearchParams()
    if (hasRental) params.set('items', encodeCheckoutItems(selectedItems))
    if (selectedGoods.length > 0) params.set('goods', encodeGoods(selectedGoods))
    params.set('delivery', delivery)
    router.push(`/checkout?${params.toString()}`)
  }

  const cartEmpty = cart.length === 0 && goodsLines.length === 0
  const showSkeleton =
    !loggedIn || !ready || !goodsReady || (cart.length > 0 && loading) || (goodsLines.length > 0 && shopItems === null)

  return (
    <CustomerLayout>
      {/* design v4 (design-system-v4.md): เส้น 1px · เงาแข็ง = ชี้อยู่ กดได้ (.lift/.opt) · เลือกแล้ว = พื้น selected + ✓ */}
      <div className="theme-v2 text-ink">
      <h1 className="mb-6 text-3xl font-extrabold text-ink">ตะกร้าของฉัน</h1>

      {showSkeleton ? (
        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          <div className="space-y-4">
            <div className="h-44 animate-pulse rounded-card bg-sunken" />
            <div className="h-44 animate-pulse rounded-card bg-sunken" />
          </div>
          <div className="h-80 animate-pulse rounded-card bg-sunken" />
        </div>
      ) : cartEmpty ? (
        <EmptyState
          className="rounded-3xl"
          title="ตะกร้ายังว่างอยู่เลย"
          description={<>ไปเลือกชุดที่ชอบหรือสินค้าที่ต้องใช้ แล้วกด &quot;เพิ่มลงตะกร้า&quot; ได้เลยนะ</>}
          action={
            <Link
              href="/costumes"
              className="lift lift-cta focus-ring inline-flex min-h-12 items-center rounded-full border-[1.5px] border-ink bg-brand px-7 text-[19px] font-bold text-on-brand active:bg-brand-strong"
            >
              สำรวจชุด
            </Link>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          <div>
            {rounds.length > 1 && (
              <p className="mb-4 rounded-xl bg-canvas px-3 py-2 text-base text-ink">
                ออเดอร์หนึ่งต้องใช้วันใส่และจำนวนวันเช่าเดียวกัน จึงจองได้ทีละกลุ่ม กลุ่มที่เหลือจะรออยู่ในตะกร้าให้จองเป็นออเดอร์ใหม่
              </p>
            )}
            <div className="space-y-8">
              {rounds.map((round) => {
                const roundKeys = round.items.filter((i) => statusOf(i) === 'ok').map(keyOf)
                const roundSelected = roundKeys.length > 0 && roundKeys.every((k) => selected.includes(k))

                return (
                  <section key={round.key}>
                    <label className="mb-4 flex w-fit cursor-pointer items-center gap-2.5 text-base font-semibold text-ink">
                      <input
                        type="checkbox"
                        checked={roundSelected}
                        onChange={() => toggleRound(roundKeys, roundSelected)}
                        disabled={roundKeys.length === 0}
                        className="h-5 w-5 accent-brand-strong"
                      />
                      ใส่วัน {formatThaiDateLong(round.items[0].startDate)} · เช่า {round.items[0].rentalDays} วัน{' '}
                      <span className="font-normal text-muted">({roundKeys.length})</span>
                    </label>

                    <ul className="space-y-4">
                      {round.items.map((item) => {
                        const v = variants[item.variantId]
                        const status = statusOf(item)
                        const isSelected = selected.includes(keyOf(item)) && status === 'ok'
                        const timeline = v ? getRentalTimeline(item.startDate, item.rentalDays, settings, delivery) : null
                        const line = v ? priceOf(v, item) : null
        
                        return (
                          <li
                            key={keyOf(item)}
                            // เลือกอยู่ = เส้นเข้ม · ไม่ได้เลือก = เส้นจาง (กล่องกดไม่ได้ จึงไม่มีเงา)
                            className={`flex gap-4 rounded-card bg-surface p-4 transition ${
                              isSelected ? 'border-[1.5px] border-ink' : 'border border-line-subtle'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              disabled={status !== 'ok'}
                              onChange={() => toggleItem(item)}
                              aria-label="เลือกรายการนี้"
                              className="mt-1 h-5 w-5 flex-shrink-0 accent-brand-strong disabled:opacity-30"
                            />
                            <div className="h-28 w-24 flex-shrink-0 overflow-hidden rounded-xl border border-line bg-sunken sm:h-32 sm:w-28">
                              {v?.coverImageUrl ? (
                                <img src={v.coverImageUrl} alt="" className="h-full w-full object-cover" />
                              ) : (
                                <div className="flex h-full items-center justify-center text-muted">
                                  <ImageIcon size={28} />
                                </div>
                              )}
                            </div>
        
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  {v ? (
                                    <Link
                                      href={`/costumes/${v.productId}`}
                                      className="line-clamp-2 text-lg font-bold text-ink underline-offset-2 hover:underline"
                                    >
                                      {v.productName}
                                    </Link>
                                  ) : (
                                    <p className="text-lg font-semibold text-muted">ชุดที่ไม่เปิดให้เช่าแล้ว</p>
                                  )}
                                  {v && <p className="text-base text-secondary">ไซส์: {v.size}</p>}
                                  {item.shoeVariantId && variants[item.shoeVariantId] && (
                                    <p className="text-base text-secondary">
                                      รองเท้า: EU {variants[item.shoeVariantId].size}
                                      {item.shoeSubstitute && shoeBusy(item) && ' · ไซส์นี้ไม่ว่าง ร้านจัดหาคู่ใกล้เคียงให้'}
                                    </p>
                                  )}
                                  {!!line?.shoeDiscount && (
                                    <p className="text-base text-secondary">ไม่รับรองเท้า (−{formatBaht(line.shoeDiscount)})</p>
                                  )}
                                  {substitutesOf(item).length > 0 && item.substitute && (
                                    <p className="text-base text-secondary">
                                      ร้านหาของทดแทน: {substitutesOf(item).map((p) => p.name).join(', ')}
                                    </p>
                                  )}
                                  {line?.pieceNames && (
                                    <p className="text-base text-secondary">
                                      เช่าแยกชิ้น: <span className="text-ink">{line.pieceNames.join(', ')}</span>
                                    </p>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleRemove(item)}
                                  aria-label="ลบออกจากตะกร้า"
                                  className="nudge focus-ring flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-muted hover:text-danger"
                                >
                                  <TrashIcon size={22} />
                                </button>
                              </div>
        
                              <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                                {timeline && (
                                  <div className="rounded-xl bg-canvas px-3 py-2 text-base text-ink">
                                    <p className="font-semibold">
                                      {formatThaiDateLong(timeline.useDate)} – {formatThaiDateLong(timeline.returnBy)}
                                    </p>
                                    <p className="text-sm text-muted">
                                      {delivery === 'pickup'
                                        ? 'รับชุดที่ร้านวันใส่'
                                        : delivery === 'rider' && timeline.receiveDate === timeline.useDate
                                          ? 'ไรเดอร์ส่งถึงวันใส่'
                                          : `ชุดถึงมือคุณ ${formatThaiDateLong(timeline.receiveDate)} (ไม่นับวันเช่า)`}
                                    </p>
                                  </div>
                                )}
                                {v && line && (
                                  <div className="text-right">
                                    <p className="text-xl font-extrabold tabular-nums text-brand-strong">
                                      {formatBaht(line.rental)}
                                      <span className="text-base font-semibold text-muted"> / {line.rentalDays} วัน</span>
                                    </p>
                                    {line.rentalDays > 1 && (
                                      <p className="text-sm text-muted">
                                        วันแรก {formatBaht(line.baseRental)} + {line.rentalDays - 1} วัน ×{' '}
                                        {formatBaht(line.dayRate)}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
        
                              {status === 'ok' && substitutesOf(item).length > 0 && !item.substitute && (
                                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-warning-subtle px-3 py-2 text-base text-ink">
                                  <WarningCircleIcon size={16} className="flex-shrink-0" />
                                  วันนั้น {substitutesOf(item).map((p) => p.name).join(', ')} ไม่อยู่ที่ร้าน ร้านจะหาของใกล้เคียงมาแทน (ราคาเท่าเดิม หาไม่ได้คืนค่าชิ้น)
                                  <button type="button" onClick={() => acceptSubstitute(item)} className="font-semibold underline">
                                    ยอมรับของทดแทน
                                  </button>
                                </div>
                              )}
                              {status !== 'ok' && (
                                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-warning-subtle px-3 py-2 text-base text-ink">
                                  <WarningCircleIcon size={16} className="flex-shrink-0" />
                                  {STATUS_MESSAGE[status]}
                                  {v && status !== 'closed' && (
                                    <Link href={`/costumes/${v.productId}`} className="font-semibold underline">
                                      {status === 'pieces_changed'
                                        ? 'เลือกชิ้นใหม่'
                                        : status === 'bad_days' || status === 'shoe_busy'
                                          ? 'เลือกใหม่'
                                          : 'เลือกวันใหม่'}
                                    </Link>
                                  )}
                                </div>
                              )}
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                )
              })}

              {goodsLines.length > 0 && (
                <section>
                  <label className="mb-4 flex w-fit cursor-pointer items-center gap-2.5 text-base font-semibold text-ink">
                    <input
                      type="checkbox"
                      checked={allGoodsSelected}
                      onChange={() => setGoodsExcluded(allGoodsSelected ? okGoodsIds : [])}
                      disabled={okGoodsIds.length === 0}
                      className="h-5 w-5 accent-brand-strong"
                    />
                    สินค้าซื้อขาด · ไม่ต้องส่งคืน{' '}
                    <span className="font-normal text-muted">({okGoodsIds.length})</span>
                  </label>
                  {goodsError && (
                    <p className="mb-4 rounded-xl bg-warning-subtle px-3 py-2 text-base text-ink">{goodsError}</p>
                  )}
                  <ul className="space-y-4">
                    {goodsLines.map((line) => {
                      const g = shopItems?.[line.consumableId]
                      const status = goodsStatusOf(line)
                      const isSelected = status === 'ok' && !goodsExcluded.includes(line.consumableId)
                      const maxQty = g ? Math.min(MAX_QTY_PER_LINE, g.stockQty) : 0
                      return (
                        <li
                          key={line.consumableId}
                          className={`flex gap-4 rounded-card bg-surface p-4 transition ${
                            isSelected ? 'border-[1.5px] border-ink' : 'border border-line-subtle'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={status !== 'ok'}
                            onChange={() => toggleGoods(line.consumableId)}
                            aria-label="เลือกรายการนี้"
                            className="mt-1 h-5 w-5 flex-shrink-0 accent-brand-strong disabled:opacity-30"
                          />
                          <div className="h-28 w-24 flex-shrink-0 overflow-hidden rounded-xl border border-line bg-sunken sm:h-32 sm:w-28">
                            {g?.imageUrls[0] ? (
                              <img src={g.imageUrls[0]} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <div className="flex h-full items-center justify-center text-muted">
                                <ImageIcon size={28} />
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                {g ? (
                                  <Link
                                    href={`/shop/${g.id}`}
                                    className="line-clamp-2 text-lg font-bold text-ink underline-offset-2 hover:underline"
                                  >
                                    {g.name}
                                  </Link>
                                ) : (
                                  <p className="text-lg font-semibold text-muted">สินค้าที่ไม่ขายแล้ว</p>
                                )}
                                {g?.category && <p className="text-base text-secondary">{g.category}</p>}
                                {g && <p className="text-base text-secondary">ชิ้นละ {formatBaht(g.price)}</p>}
                              </div>
                              <button
                                type="button"
                                onClick={() => removeGoods([line.consumableId])}
                                aria-label="ลบออกจากตะกร้า"
                                className="nudge focus-ring flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-muted hover:text-danger"
                              >
                                <TrashIcon size={22} />
                              </button>
                            </div>

                            {g && status !== 'out' && (
                              <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setGoodsQty(line.consumableId, line.qty - 1)}
                                    disabled={line.qty <= 1}
                                    aria-label="ลดจำนวน"
                                    className="opt flex h-11 w-11 items-center justify-center rounded-xl text-ink"
                                  >
                                    <MinusIcon size={16} weight="bold" />
                                  </button>
                                  <span className="min-w-10 text-center text-[20px] font-extrabold tabular-nums text-ink" aria-live="polite">{line.qty}</span>
                                  <button
                                    type="button"
                                    onClick={() => setGoodsQty(line.consumableId, line.qty + 1)}
                                    disabled={line.qty >= maxQty}
                                    aria-label="เพิ่มจำนวน"
                                    className="opt flex h-11 w-11 items-center justify-center rounded-xl text-ink"
                                  >
                                    <PlusIcon size={16} weight="bold" />
                                  </button>
                                </div>
                                <p className="text-xl font-extrabold tabular-nums text-brand-strong">{formatBaht(g.price * line.qty)}</p>
                              </div>
                            )}

                            {status !== 'ok' && (
                              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-warning-subtle px-3 py-2 text-base text-ink">
                                <WarningCircleIcon size={16} className="flex-shrink-0" />
                                {status === 'closed'
                                  ? 'สินค้านี้ไม่ขายแล้ว'
                                  : status === 'out'
                                    ? 'สินค้าหมดแล้ว'
                                    : `เหลือเพียง ${g?.stockQty} ชิ้น`}
                                {status === 'short' && g && (
                                  <button
                                    type="button"
                                    onClick={() => setGoodsQty(line.consumableId, g.stockQty)}
                                    className="font-semibold underline"
                                  >
                                    ปรับเป็น {g.stockQty} ชิ้น
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )}
            </div>
          </div>

          <aside className="h-fit rounded-[16px] border border-line bg-surface p-6 lg:sticky lg:top-24">
            <h2 className="mb-4 border-b border-line-subtle pb-4 text-2xl font-bold text-ink">
              สรุปยอด <span className="text-brand">{selectedCount} รายการ</span>
            </h2>
            {deliveryOptions.length > 1 && (
              <fieldset className="mb-5 border-b border-line-subtle pb-5">
                <legend className="mb-2 text-[17px] font-bold text-ink">{cart.length > 0 ? 'รับชุดยังไง' : 'รับสินค้ายังไง'}</legend>
                <div
                  role="radiogroup"
                  aria-label="วิธีรับของ"
                  className={`grid gap-2 ${deliveryOptions.length > 2 ? 'grid-cols-3' : 'grid-cols-2'}`}
                >
                  {deliveryOptions.map((method) => [method, DELIVERY_LABEL[method]] as const).map(([method, label]) => (
                    <button
                      key={method}
                      type="button"
                      role="radio"
                      aria-checked={delivery === method}
                      onClick={() => setCartDelivery(method)}
                      // v4 .opt: เลือกแล้ว = พื้น selected + ✓ วงดำมุมขวาบน (แบบเดียวกับหน้ารายละเอียดชุด)
                      className="opt min-h-11 rounded-xl px-1 py-2 text-base font-semibold text-ink"
                    >
                      {delivery === method && <CheckBadge />}
                      {label}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-sm text-muted">
                  {delivery === 'rider'
                    ? `${riderFeeNote(settings, cart.length > 0 ? 'ชุด' : 'สินค้า')} · ไม่รวมในยอดชำระ`
                    : cart.length === 0
                      ? delivery === 'pickup' && settings.pickupLocation
                        ? `รับที่ ${settings.pickupLocation.name} หลังชำระเงิน · ให้ไรเดอร์มารับแทนได้`
                        : 'ส่งหลังชำระเงิน'
                      : delivery === 'pickup' && settings.pickupLocation
                        ? `รับชุดวันใส่ที่ ${settings.pickupLocation.name} · ให้ไรเดอร์มารับแทนได้`
                        : `ได้รับชุด ${settings.bufferDaysBefore} วันก่อนวันใส่`}
                  {' · '}ใช้วิธีเดียวกันทั้งตะกร้า
                </p>
              </fieldset>
            )}
            <dl className="space-y-2 text-base">
              {cart.length > 0 && (
                <>
                  <Row label="ค่าเช่าชุด" value={formatBaht(totals.rental)} />
                  <Row label="ค่ามัดจำ (ได้คืนหลังตรวจชุด)" value={formatBaht(totals.deposit)} />
                  <Row label="ค่าซักรีด" value={formatBaht(totals.laundry)} />
                </>
              )}
              {goodsLines.length > 0 && <Row label="ค่าสินค้า" value={formatBaht(goodsTotal)} />}
              <Row
                label={
                  delivery === 'rider'
                    ? 'ค่าจัดส่ง (จ่ายไรเดอร์ตอนรับ)'
                    : delivery === 'ship' && shippingFeeVaries(settings)
                      ? 'ค่าจัดส่ง (เริ่มต้น)'
                      : 'ค่าจัดส่ง'
                }
                value={formatBaht(shipping)}
              />
              <div className="flex items-center justify-between border-t border-dashed border-line-subtle pt-3">
                <dt className="font-bold text-ink">ยอดชำระทั้งหมด</dt>
                <dd className="text-3xl font-extrabold text-brand">{formatBaht(grandTotal)}</dd>
              </div>
            </dl>
            {hasRental && selectedGoods.length > 0 && (
              <p className="mt-3 text-sm text-muted">สินค้าที่ซื้อ{delivery === 'pickup' ? 'รับพร้อมชุด' : 'ส่งไปกล่องเดียวกับชุด'} ไม่เสียค่าส่งเพิ่ม</p>
            )}
            <button
              type="button"
              onClick={handleCheckout}
              disabled={selectedCount === 0 || needsConsent}
              className="lift lift-cta focus-ring mt-5 w-full rounded-full border-[1.5px] border-ink bg-brand py-4 text-[19px] font-bold text-on-brand active:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-40"
            >
              {selectedCount === 0 ? 'เลือกรายการก่อน' : needsConsent ? 'ยอมรับของทดแทนก่อน' : 'ไปชำระเงิน'}
            </button>
          </aside>
        </div>
      )}

      {recommended.length > 0 && (
        <section className="mt-12 border-t border-line pt-10">
          <h2 className="mb-6 text-2xl font-bold text-ink">ชุดที่คุณอาจสนใจ</h2>
          <div className="grid grid-cols-2 gap-x-5 gap-y-8 lg:grid-cols-4">
            {recommended.map((c) => (
              <CostumeGridCard
                key={c.id}
                variant="gumroad"
                costume={c}
              />
            ))}
          </div>
        </section>
      )}
      </div>
    </CustomerLayout>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-secondary">{label}</dt>
      <dd className="font-medium text-ink">{value}</dd>
    </div>
  )
}
