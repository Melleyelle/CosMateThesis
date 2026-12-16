'use client'
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import {
  ArrowLeftIcon,
  ArrowUUpLeftIcon,
  CaretDownIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CheckCircleIcon,
  ImageIcon,
  MagnifyingGlassPlusIcon,
  MinusIcon,
  PackageIcon,
  PlusIcon,
  RulerIcon,
  ShoppingCartSimpleIcon,
  StarIcon,
  XIcon,
} from '@phosphor-icons/react'
import CustomerLayout from '@/app/components/customer/CustomerLayout'
import BookingCalendar, { type SizeBooking } from '@/app/components/customer/BookingCalendar'
import { sortSizes } from '@/utils/sizeStock'
import FavoriteButton from '@/app/components/customer/FavoriteButton'
import MeasureGuideButton from '@/app/components/customer/MeasureGuide'
import ProductReviews from '@/app/components/customer/ProductReviews'
import PairedItems from '@/app/components/customer/PairedItems'
import { StarDisplay } from '@/app/components/customer/StarRating'
import { fetchRatingSummaries, type RatingSummary } from '@/utils/customer/reviews'
import { addToCart, cartDelivery, encodeCheckoutItems, setCartDelivery } from '@/utils/customer/cart'
import { useRiderOffer } from '@/utils/customer/riderOffer'
import { loginHref } from '@/utils/customer/authUser'
import { formatRange } from '@/utils/sizeDefaults'
import { fetchCostumeDetail, type CostumeDetail } from '@/utils/customer/fetchCostumeDetail'
import {
  DEFAULT_BOOKING_SETTINGS,
  DELIVERY_LABEL,
  bufferBefore,
  clampRentalDays,
  fetchBookingSettings,
  getRentalTimeline,
  minStartOffset,
  riderAreaText,
  riderFeeNote,
  shippingFee,
  shippingFeeText,
  shippingFeeVaries,
  type BookingSettings,
  type DeliveryMethod,
} from '@/utils/customer/bookingSettings'
import { CATEGORY_LABEL, FRANCHISE_LABEL, GENDER_LABEL } from '@/utils/customer/labels'
import { fetchEvents, type CalendarEvent } from '@/utils/customer/events'
import { addDays, formatBaht, formatThaiDateWithWeekday, isISODate, todayISO } from '@/utils/dateUtils'
import {
  fetchNewCostumeIds,
  fetchPriceRanges,
  quoteLines,
  type LineQuote,
  type PriceRange,
  type Range,
} from '@/utils/customer/deposits'
import { calcRentalPrice, capPiecesTotal, piecePrices } from '@/utils/customer/rentalPrice'
import { createClient } from '@/utils/client'
import { fetchUnavailableDates, unavailableKey } from '@/utils/customer/fetchVariantSummaries'

const DAYS_AHEAD = 120

export default function CostumeDetailPage() {
  const params = useParams()
  const productId = String(params.id)
  const router = useRouter()

  const [detail, setDetail] = useState<CostumeDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [settings, setSettings] = useState<BookingSettings>(DEFAULT_BOOKING_SETTINGS)
  const [activeImage, setActiveImage] = useState(0)
  const thumbsRef = useRef<HTMLDivElement>(null)
  const imageCount = detail?.images.length ?? 0
  // ลูกศรบนรูปใหญ่: วนกลับหัว/ท้ายได้
  const stepImage = useCallback(
    (dir: 1 | -1) => setActiveImage((i) => (imageCount ? (i + dir + imageCount) % imageCount : 0)),
    [imageCount],
  )
  // เลื่อนแถบรูปย่อให้เห็นรูปที่เลือกอยู่ (เลื่อนเฉพาะในแถบ ไม่เลื่อนทั้งหน้า)
  useEffect(() => {
    const strip = thumbsRef.current
    const thumb = strip?.querySelector<HTMLElement>(`[data-thumb="${activeImage}"]`)
    if (!strip || !thumb) return
    strip.scrollTo({
      top: thumb.offsetTop - strip.offsetTop - (strip.clientHeight - thumb.offsetHeight) / 2,
      left: thumb.offsetLeft - strip.offsetLeft - (strip.clientWidth - thumb.offsetWidth) / 2,
      behavior: 'smooth',
    })
  }, [activeImage])

  const [variantId, setVariantId] = useState<string | null>(null)
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  // จำนวนวันเช่า: rentalDays เปลี่ยนทันทีตามปุ่ม · queryDays ตามหลัง 300ms ใช้ยิง RPC (กดรัว ๆ ไม่ยิงทุกครั้ง)
  const [rentalDays, setRentalDays] = useState(1)
  const [queryDays, setQueryDays] = useState(1)
  // วันเริ่มเช่าไม่ได้ ตาม (ไซส์, จำนวนวัน) — เก็บไว้ทุกค่าที่เคยโหลด สลับกลับไปมาไม่ต้องโหลดซ้ำ · 'error' = โหลดไม่สำเร็จ
  const [unavailableCache, setUnavailableCache] = useState<Map<string, Set<string> | 'error'>>(new Map())
  // วันที่ถูกจองจริงของทุกไซส์ (variant id → วันที่) — ไม่ขึ้นกับจำนวนวัน โหลดครั้งเดียวต่อชุด
  const [occupiedByVariant, setOccupiedByVariant] = useState<Map<string, Set<string>>>(new Map())
  const [rating, setRating] = useState<RatingSummary | null>(null)
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [previewInclusion, setPreviewInclusion] = useState<{ url: string; name: string } | null>(null)
  const [rentMode, setRentMode] = useState<'set' | 'pieces'>('set')
  const [selectedPieces, setSelectedPieces] = useState<Set<string>>(new Set())
  // รองเท้าที่มากับชุด: id ไซส์รองเท้า / 'none' = ไม่รับรองเท้า / null = ยังไม่ได้เลือก
  const [shoeChoice, setShoeChoice] = useState<string | null>(null)
  const [chartTab, setChartTab] = useState<'clothing' | 'shoes'>('clothing')
  const [deliveryChoice, setDeliveryChoice] = useState<DeliveryMethod>('ship')
  // ส่งด่วนไรเดอร์ (Step 53): ร้านเปิด + ที่อยู่หลักไม่อยู่นอกพื้นที่
  const riderShown = useRiderOffer(settings)
  // ตัวเลือกที่ร้านไม่เปิด → จัดส่ง
  const delivery: DeliveryMethod =
    deliveryChoice === 'pickup' && settings.pickupLocation
      ? 'pickup'
      : deliveryChoice === 'rider' && riderShown
        ? 'rider'
        : 'ship'
  const hasDeliveryChoice = !!settings.pickupLocation || riderShown

  // กด Esc ปิดหน้าต่างดูรูป
  useEffect(() => {
    if (!previewInclusion) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPreviewInclusion(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [previewInclusion])

  useEffect(() => {
    fetchRatingSummaries([productId]).then((r) => setRating(r[productId] ?? null))
  }, [productId])

  useEffect(() => {
    fetchEvents().then(({ events }) => setEvents(events))
  }, [])

  useEffect(() => {
    let cancelled = false
    Promise.all([fetchCostumeDetail(productId), fetchBookingSettings()]).then(([res, s]) => {
      if (cancelled) return
      setSettings(s)
      setRentalDays(s.minRentalDays)
      setQueryDays(s.minRentalDays)
      if (res.error || !res.data) {
        setLoadError(res.error ?? 'ไม่พบชุดนี้')
      } else {
        setDetail(res.data)
        // เลือกไซส์แรกที่ยังมีชุดพร้อมให้เช่าไว้ให้ก่อน ลดขั้นตอนลูกค้า
        // ไม่มีไซส์ไหนพร้อมเลย (เช่น ชุดไซส์เดียวที่เพิ่งคืนมาและอยู่ระหว่างซัก/ซ่อม) ก็ยังเลือกไซส์แรก ให้ปฏิทินแสดงวันที่ไม่ว่างตามเดิม
        const firstAvailable = res.data.variants.find((v) => v.availableUnits > 0) ?? res.data.variants[0]
        setVariantId(firstAvailable?.id ?? null)
        // รองเท้าปิดขายอยู่ → เลือกได้แค่ไม่รับรองเท้า เลือกไว้ให้เลย
        if (res.data.shoes && res.data.shoes.variants.length === 0) setShoeChoice('none')
        // มาจาก "ซื้อคู่กัน" ของชุดอื่น (?start=&days=) → เลือกวันเดียวกันไว้ให้ · วันไม่ว่างปฏิทินตัดออกเองด้วย selectedInvalid
        const q = new URLSearchParams(window.location.search)
        const start = q.get('start')
        if (isISODate(start) && start >= todayISO()) {
          const days = clampRentalDays(q.get('days') ?? s.minRentalDays, s)
          setSelectedDate(start)
          setRentalDays(days)
          setQueryDays(days)
        }
      }
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [productId])

  useEffect(() => {
    const t = setTimeout(() => setQueryDays(rentalDays), 300)
    return () => clearTimeout(t)
  }, [rentalDays])

  // รองเท้าที่จะจองไปด้วย: ทั้งชุด = ไซส์ที่เลือก (ไม่ใช่ 'none') · แยกชิ้น = เฉพาะตอนติ๊กชิ้นรองเท้า
  const setShoes = detail?.shoes ?? null
  const shoePieceTicked = !!setShoes && rentMode === 'pieces' && selectedPieces.has(setShoes.inclusionId)
  const wantsShoe = !!setShoes && (rentMode === 'set' || shoePieceTicked)
  const shoeVariantId = wantsShoe && shoeChoice && shoeChoice !== 'none' ? shoeChoice : null

  // วันเริ่มเช่าไม่ได้ของ (ไซส์ชุด, จำนวนวัน, วิธีรับ) ที่เลือก · ผลของคำขอเก่าที่ตอบช้าก็เก็บลง cache ตาม key ของมันเอง ไม่ทับค่าปัจจุบัน
  // ปฏิทินดูเฉพาะชุดหลัก — รองเท้าไม่ว่างไม่ล็อกชุด ร้านจัดหาคู่ใกล้เคียงให้ได้ (Step 29)
  const cacheKey = variantId ? `${variantId}:${queryDays}:${delivery}` : null
  const inflight = useRef(new Set<string>())
  // จัดส่งปกติ: โหลดวันของไรเดอร์ด้วย เพื่อบอกวันที่ได้เฉพาะแบบไรเดอร์ (Step 53)
  const alsoRider = delivery === 'ship' && riderShown
  useEffect(() => {
    if (!variantId) return
    const supabase = createClient()
    if (!supabase) return
    const methods: DeliveryMethod[] = alsoRider ? [delivery, 'rider'] : [delivery]
    for (const method of methods) {
      const key = `${variantId}:${queryDays}:${method}`
      if (unavailableCache.has(key) || inflight.current.has(key)) continue
      inflight.current.add(key)
      supabase
        .rpc('get_unavailable_start_dates', {
          p_variant_id: variantId,
          p_days_ahead: DAYS_AHEAD,
          p_rental_days: queryDays,
          p_delivery_method: method,
        })
        .then(({ data, error }) => {
          const value = error ? ('error' as const) : new Set(((data ?? []) as string[]).map((d) => String(d).slice(0, 10)))
          inflight.current.delete(key)
          setUnavailableCache((prev) => new Map(prev).set(key, value))
        })
    }
  }, [variantId, queryDays, delivery, alsoRider, unavailableCache])

  // วันไม่ว่างของรองเท้าทุกไซส์ (ตามจำนวนวัน/วิธีรับเดียวกับชุด) — ใช้บอกว่าไซส์ไหนไม่ว่างในวันที่เลือก ไม่ได้ใช้ล็อกปฏิทิน
  const [shoeUnavailable, setShoeUnavailable] = useState<{ key: string; dates: Record<string, Set<string>> } | null>(null)
  // ยอมรับให้ร้านจัดหาคู่ใกล้เคียง เมื่อรองเท้าไซส์ที่เลือกไม่ว่าง
  const [shoeSubstitute, setShoeSubstitute] = useState(false)
  // ยอมรับของทดแทน เมื่อบางชิ้นของชุดไม่ว่างวันนั้น (Step 41)
  const [pieceSubstitute, setPieceSubstitute] = useState(false)
  const shoeIdsKey = setShoes?.variants.map((v) => v.id).join(',') ?? ''
  const shoeQueryKey = shoeIdsKey ? `${shoeIdsKey}|${queryDays}|${delivery}` : null
  useEffect(() => {
    if (!shoeQueryKey) return
    const [ids, days, method] = shoeQueryKey.split('|')
    let cancelled = false
    fetchUnavailableDates(
      ids.split(',').map((id) => ({ variantId: id, rentalDays: Number(days), delivery: method as DeliveryMethod })),
      DAYS_AHEAD,
    ).then((res) => {
      if (!cancelled) setShoeUnavailable({ key: shoeQueryKey, dates: res })
    })
    return () => {
      cancelled = true
    }
  }, [shoeQueryKey])

  // วันที่ถูกจองจริงของทุกไซส์ ครั้งเดียวต่อชุด · ไซส์ไหนโหลดไม่สำเร็จก็แค่ไม่แสดงพื้นเทา/ป้ายไซส์นั้น ปฏิทินยังใช้ได้
  useEffect(() => {
    const supabase = createClient()
    const variantIds = detail?.variants.map((v) => v.id) ?? []
    if (!supabase || variantIds.length === 0) return

    let cancelled = false
    Promise.all(
      variantIds.map((id) =>
        supabase
          .rpc('get_occupied_dates', { p_variant_id: id, p_days_ahead: DAYS_AHEAD })
          .then(({ data, error }) => [id, error ? null : ((data ?? []) as string[])] as const),
      ),
    ).then((rows) => {
      if (cancelled) return
      const map = new Map<string, Set<string>>()
      for (const [id, dates] of rows) if (dates) map.set(id, new Set(dates.map((d) => String(d).slice(0, 10))))
      setOccupiedByVariant(map)
    })
    return () => {
      cancelled = true
    }
  }, [detail])

  const sizeBookings = useMemo<SizeBooking[]>(
    () =>
      sortSizes(detail?.variants ?? [])
        .filter((v) => occupiedByVariant.has(v.id))
        .map((v) => ({ size: v.size, occupied: occupiedByVariant.get(v.id)! })),
    [detail, occupiedByVariant],
  )

  const variant = useMemo(
    () => detail?.variants.find((v) => v.id === variantId) ?? null,
    [detail, variantId],
  )

  const cached = cacheKey ? unavailableCache.get(cacheKey) : undefined
  const datesError = cached === 'error' ? 'โหลดปฏิทินไม่สำเร็จ ลองรีเฟรชหน้าอีกครั้ง' : null
  // ระหว่างรอ debounce หรือรอ RPC ถือว่ายังโหลดอยู่ — ห้ามใช้ผลของจำนวนวันเดิมตัดสินวันที่เลือก
  const datesLoading = !!variantId && (rentalDays !== queryDays || cached === undefined)
  const unavailable = useMemo(() => (cached instanceof Set ? cached : new Set<string>()), [cached])
  const occupied = useMemo(() => (variantId && occupiedByVariant.get(variantId)) || new Set<string>(), [variantId, occupiedByVariant])

  // วันที่จัดส่งปกติไม่ทัน/ไม่ว่าง แต่ส่งด่วนไรเดอร์ได้ (3 วันแรกใน 2 สัปดาห์)
  const riderCached = alsoRider && variantId ? unavailableCache.get(`${variantId}:${queryDays}:rider`) : undefined
  const riderOnlyDates = useMemo(() => {
    if (!(riderCached instanceof Set) || !(cached instanceof Set)) return []
    const out: string[] = []
    for (let i = 0; i < 14 && out.length < 3; i++) {
      const d = addDays(todayISO(), i)
      if (cached.has(d) && !riderCached.has(d)) out.push(d)
    }
    return out
  }, [cached, riderCached])

  // เปลี่ยนจำนวนวัน/วิธีรับแล้ววันใส่ที่เลือกไว้ใช้ไม่ได้ → ไม่นับว่าเลือกไว้ และบอกลูกค้าให้เลือกใหม่
  // (ไม่ลบ state ทิ้ง ถ้าเปลี่ยนกลับ วันเดิมจะกลับมาเป็นที่เลือก)
  const lastStart = addDays(todayISO(), DAYS_AHEAD - rentalDays) // วันคืน = วันใส่ + จำนวนวันเช่า
  const selectedInvalid =
    !!selectedDate && !datesLoading && (unavailable.has(selectedDate) || selectedDate > lastStart)
  const activeDate = selectedInvalid ? null : selectedDate

  // รองเท้าไซส์นี้ไม่ว่างในวันที่เลือก → จองชุดได้ แต่ต้องเปลี่ยนไซส์ / ไม่รับ / ยอมรับคู่ใกล้เคียงที่ร้านจัดหาให้
  const shoeDates = shoeUnavailable?.key === shoeQueryKey ? shoeUnavailable.dates : null
  const shoeBusyOn = (shoeId: string) =>
    !!activeDate && !!shoeDates?.[unavailableKey(shoeId, queryDays, delivery)]?.has(activeDate)
  const selectedShoeBusy = !!shoeVariantId && shoeBusyOn(shoeVariantId)
  const useShoeSubstitute = selectedShoeBusy && shoeSubstitute

  const getTimeline = useCallback(
    (useDate: string) => getRentalTimeline(useDate, rentalDays, settings, delivery),
    [rentalDays, settings, delivery],
  )

  const timeline = useMemo(
    () => (variant && activeDate ? getTimeline(activeDate) : null),
    [variant, activeDate, getTimeline],
  )

  function selectVariant(id: string) {
    if (id === variantId) return
    setVariantId(id)
    setSelectedDate(null)
  }

  function changeDays(next: number) {
    setRentalDays(clampRentalDays(next, settings))
  }

  const hasSizeChart = detail?.variants.some((v) => v.chart) ?? false
  const isShoes = detail?.sizeSystem === 'shoes'

  // ราคาต่างกันตามไซส์ไหม → ถ้าต่าง แสดงราคาใต้ปุ่มไซส์และในตารางไซส์ ถ้าเท่ากันไม่ต้องแสดงซ้ำ
  const variantPrices = detail?.variants.map((v) => v.packagePrice) ?? []
  const minPrice = variantPrices.length ? Math.min(...variantPrices) : 0
  const maxPrice = variantPrices.length ? Math.max(...variantPrices) : 0
  const pricesVary = minPrice !== maxPrice

  // โหมดแยกชิ้น → ส่ง id ชิ้นที่เลือกไปด้วย (ราคาจริงคำนวณใหม่ในฐานข้อมูลตอนจอง)
  const chosenPieces = (): string[] | undefined =>
    rentMode === 'pieces' && selectedPieces.size > 0 ? Array.from(selectedPieces) : undefined

  // ค่าเช่า/มัดจำขึ้นกับชุดจริงตัวที่จะได้ (Step 25): ก่อนเลือกวันแสดงช่วงของไซส์ · เลือกวันแล้วถามตัวที่จะได้จริง
  const [priceRanges, setPriceRanges] = useState<Record<string, PriceRange>>({})
  const [quote, setQuote] = useState<{ key: string; line: LineQuote | null } | null>(null)
  const variantIdsKey = detail?.variants.map((v) => v.id).join(',') ?? ''
  useEffect(() => {
    if (!variantIdsKey) return
    let cancelled = false
    fetchPriceRanges(variantIdsKey.split(',')).then((r) => {
      if (!cancelled) setPriceRanges(r)
    })
    return () => {
      cancelled = true
    }
  }, [variantIdsKey])

  // Step 49 · ชุดที่ยังไม่มีตัวไหนคืนทุน → ป้าย "ชุดใหม่"
  const [isNewCostume, setIsNewCostume] = useState(false)
  const detailId = detail?.id
  useEffect(() => {
    if (!detailId) return
    let cancelled = false
    fetchNewCostumeIds([detailId]).then((ids) => {
      if (!cancelled) setIsNewCostume(ids.has(detailId))
    })
    return () => {
      cancelled = true
    }
  }, [detailId])

  const piecesKey = rentMode === 'pieces' ? Array.from(selectedPieces).sort().join(',') : ''
  const quoteKey = variantId && activeDate ? `${variantId}|${activeDate}|${rentalDays}|${delivery}|${piecesKey}` : null
  useEffect(() => {
    if (!quoteKey) return
    const [vid, start, days, method, pieceIds] = quoteKey.split('|')
    let cancelled = false
    quoteLines(
      [{ variantId: vid, startDate: start, rentalDays: Number(days), pieces: pieceIds ? pieceIds.split(',') : undefined }],
      method as DeliveryMethod,
    ).then((res) => {
      if (!cancelled) setQuote({ key: quoteKey, line: res?.[0] ?? null })
    })
    return () => {
      cancelled = true
    }
  }, [quoteKey])
  // คำตอบของวัน/ชิ้นที่เลือกอยู่ตอนนี้เท่านั้น (กันค่าเก่าค้างระหว่างรอ)
  const quoted = quote && quote.key === quoteKey ? quote.line : null
  // ชิ้นที่ไม่ว่างวันที่เลือก (มีคนเช่าแยกไปแล้ว) — ยังจองได้ ร้านหาของใกล้เคียงให้ ถ้าลูกค้ายอมรับ
  const substitutes = quoted?.substitutes ?? []
  const useSubstitute = substitutes.length > 0 && pieceSubstitute

  function handleRent() {
    if (!variant || !activeDate) return
    router.push(
      `/checkout?items=${encodeCheckoutItems([
        {
          variantId: variant.id,
          startDate: activeDate,
          rentalDays,
          pieces: chosenPieces()?.sort(),
          shoeVariantId: shoeVariantId ?? undefined,
          shoeSubstitute: useShoeSubstitute || undefined,
          substitute: useSubstitute || undefined,
        },
      ])}&delivery=${delivery}`,
    )
  }

  function handleAddToCart() {
    if (!variant || !activeDate) return
    let result = addToCart(variant.id, activeDate, rentalDays, delivery, chosenPieces(), shoeVariantId ?? undefined, useShoeSubstitute, useSubstitute)
    // ตะกร้าใช้วิธีรับเดียวทั้งตะกร้า → ถามก่อนเปลี่ยน (ยกเลิก = ไม่เพิ่ม)
    if (result === 'mismatch') {
      const label = DELIVERY_LABEL[delivery]
      const current = DELIVERY_LABEL[cartDelivery()]
      if (!confirm(`ตะกร้าของคุณเป็นแบบ "${current}"\nเปลี่ยนทั้งตะกร้าเป็น "${label}" ไหม?`)) return
      setCartDelivery(delivery)
      result = addToCart(variant.id, activeDate, rentalDays, delivery, chosenPieces(), shoeVariantId ?? undefined, useShoeSubstitute, useSubstitute)
    }
    // ยังไม่ล็อกอิน → ไปเข้าสู่ระบบก่อน แล้วกลับมาหน้านี้
    if (result === 'login') {
      router.push(loginHref(window.location.pathname + window.location.search))
    }
  }

  if (loading) {
    return (
      <CustomerLayout>
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="aspect-[3/4] animate-pulse rounded-3xl bg-gray-100" />
          <div className="h-96 animate-pulse rounded-3xl bg-gray-100" />
        </div>
      </CustomerLayout>
    )
  }

  if (loadError || !detail) {
    return (
      <CustomerLayout>
        <div className="rounded-3xl bg-[#F7F7F8] px-6 py-16 text-center">
          <p className="text-[#263544]/60">{loadError}</p>
          <Link href="/costumes" className="mt-4 inline-block font-semibold text-[#E5457F] hover:underline">
            กลับไปหน้าสำรวจชุด
          </Link>
        </div>
      </CustomerLayout>
    )
  }

  // ---- เช่าทั้งชุด / เลือกเช่าแยกชิ้น ----
  // ชิ้นที่แอดมินตั้งราคาไว้เท่านั้นที่เลือกแยกได้
  const pricedPieces = detail.inclusions.filter((inc) => inc.price != null)
  const canSplit = pricedPieces.length > 0
  const pieceMode = canSplit && rentMode === 'pieces'
  const piecesLaundry = pricedPieces.filter((p) => selectedPieces.has(p.id)).reduce((sum, p) => sum + p.laundryFee, 0)

  // ค่าเช่าเต็มชุดวันแรก: ของตัวที่จะได้ (เลือกวันแล้ว) หรือราคาเริ่มต้นของไซส์
  const setPrice = quoted?.price ?? variant?.packagePrice ?? 0
  // ราคาชิ้นตามตัวที่จะได้ · ยอดรวมไม่เกินค่าเช่าทั้งชุด (ไม่ได้ติ๊กรองเท้า = ไม่เกินค่าเช่าทั้งชุดแบบไม่รับรองเท้า) · ต้องตรงกับ pieces_rent()
  const piecePriceOf = piecePrices(detail.inclusions, setPrice, settings.pieceSettings)
  const piecesSum = pricedPieces.filter((p) => selectedPieces.has(p.id)).reduce((sum, p) => sum + (piecePriceOf[p.id] ?? 0), 0)
  const piecesTotal = capPiecesTotal(piecesSum, setPrice, setShoes && !shoePieceTicked ? setShoes.price : 0)
  // ทั้งชุดแต่ไม่รับรองเท้า → หักราคาแยกชิ้นของรองเท้าออกจากค่าเช่าวันแรก (มัดจำเท่าเดิม) · ต้องตรงกับ create_booking()
  const shoeDiscount = setShoes && !pieceMode && shoeChoice === 'none' ? Math.min(setShoes.price, setPrice) : 0
  // ยังไม่ได้เลือกไซส์รองเท้า (หรือไม่รับ) — แยกชิ้นต้องเลือกไซส์เฉพาะตอนติ๊กรองเท้า
  const shoeMissing = !!setShoes && (pieceMode ? shoePieceTicked && !shoeVariantId : shoeChoice === null)
  const shoeVariants = sortSizes(setShoes?.variants ?? [])
  const hasShoeChart = shoeVariants.some((v) => v.footMinCm != null || v.footMaxCm != null)
  const showShoeChart = hasShoeChart && (chartTab === 'shoes' || !hasSizeChart)

  // ค่าเช่า = วันแรก + วันเพิ่ม (มัดจำคิดจากราคาวันแรก ไม่ขึ้นตามจำนวนวัน)
  const price = calcRentalPrice({
    baseRental: pieceMode ? piecesTotal : setPrice - shoeDiscount,
    rentalDays,
    isPieces: pieceMode,
    settings,
  })
  // ยังไม่ได้เลือกวัน / ยังไม่ได้รัน SQL → ใช้มัดจำเริ่มต้นของไซส์
  const variantDeposit = variant?.depositAmount ?? 0
  const depositAmount = quoted?.deposit ?? variantDeposit
  const range = variant ? priceRanges[variant.id] : undefined
  const rangeText = (r: Range | undefined, fallback: number) =>
    !r ? formatBaht(fallback) : r.min === r.max ? formatBaht(r.min) : `${formatBaht(r.min)}–${formatBaht(r.max)}`
  const priceText = rangeText(range?.price, variant?.packagePrice ?? 0)
  // ยังไม่เลือกวัน = ช่วงราคาชิ้นของตัวที่พร้อมเช่า · เลือกวันแล้ว = ราคาของตัวที่จะได้
  const pieceMin = !quoted && range ? piecePrices(detail.inclusions, range.price.min, settings.pieceSettings) : piecePriceOf
  const pieceMax = !quoted && range ? piecePrices(detail.inclusions, range.price.max, settings.pieceSettings) : piecePriceOf
  const pieceText = (id: string) => rangeText({ min: pieceMin[id], max: pieceMax[id] }, piecePriceOf[id])
  const depositText = rangeText(range?.deposit, variantDeposit)
  // Step 49 · เลือกวันแล้วตัวที่ว่างเหลือแต่ชุดใหม่ → มัดจำสมาชิกใหม่สูงกว่าที่เห็นก่อนเลือกวัน บอกเหตุผลสั้น ๆ
  const depositRaised =
    quoted?.depositKind === 'new_member' && rentMode !== 'pieces' && quoted.deposit > (range?.deposit.min ?? variantDeposit)
  const unitsVary = !!range && (range.price.min !== range.price.max || range.deposit.min !== range.deposit.max)
  const laundryFee = pieceMode ? piecesLaundry : (variant?.laundryFee ?? 0)
  const grandTotal = variant ? price.rentalPrice + depositAmount + laundryFee + shippingFee(settings, delivery) : 0
  const noPiecesYet = pieceMode && selectedPieces.size === 0

  function togglePiece(id: string) {
    setSelectedPieces((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // โหมดแยกชิ้นต้องเลือกอย่างน้อย 1 ชิ้น · ชุดที่มีรองเท้าต้องเลือกไซส์รองเท้าหรือไม่รับก่อน
  // รองเท้าไซส์ที่เลือกไม่ว่าง → ต้องยอมรับคู่ใกล้เคียงก่อน (หรือเปลี่ยนไซส์/ไม่รับ)
  const shoeNeedsConsent = selectedShoeBusy && !shoeSubstitute
  const piecesNeedConsent = substitutes.length > 0 && !pieceSubstitute
  const bookingBlocked = !activeDate || noPiecesYet || shoeMissing || shoeNeedsConsent || piecesNeedConsent

  return (
    <CustomerLayout>
      {/* design v2 (design-system.md): เส้น 1px · เงาแข็งเฉพาะตอน hover (.lift) · สถานะที่เลือกพื้น brand-soft */}
      <div className="theme-v2">
      <Link
        href="/costumes"
        className="mb-4 inline-flex items-center gap-1 text-base font-medium text-[#263544]/60 hover:text-[#263544]"
      >
        <ArrowLeftIcon size={16} />
        กลับไปหน้าสำรวจชุด
      </Link>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-12">
        {/* ------------- รูป: จอใหญ่ติดหน้าจอไว้ขณะเลื่อนอ่านข้อมูลด้านขวา ------------- */}
        <div className="lg:sticky lg:top-28 lg:self-start">
          <div className="flex flex-col-reverse gap-3 lg:flex-row">
            {detail.images.length > 1 && (
              <div ref={thumbsRef} className="flex gap-2 overflow-x-auto pb-1 lg:max-h-[calc(100vh-9rem)] lg:flex-col lg:overflow-y-auto lg:overflow-x-visible lg:pb-0">
                {detail.images.map((url, i) => (
                  <button
                    key={url + i}
                    type="button"
                    data-thumb={i}
                    onClick={() => setActiveImage(i)}
                    aria-label={`รูปที่ ${i + 1}`}
                    className={`focus-ring h-20 w-16 flex-shrink-0 overflow-hidden rounded-xl border transition ${
                      i === activeImage ? 'border-line ring-2 ring-brand-soft' : 'border-line-subtle opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={url} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
            {/* สูงไม่เกินหน้าจอ เพื่อให้เห็นรูปทั้งรูปตอนติดอยู่ (ถ้าจอเตี้ยจะครอปบน-ล่างเล็กน้อย) */}
            <div className="relative aspect-[3/4] w-full overflow-hidden rounded-3xl border border-line bg-[#FDE3EE] lg:max-h-[calc(100vh-9rem)]">
              {detail.images.length > 0 ? (
                <>
                  <img
                    src={detail.images[activeImage]}
                    alt={detail.name}
                    className="h-full w-full object-cover"
                  />
                  {detail.images.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => stepImage(-1)}
                        aria-label="รูปก่อนหน้า"
                        className="focus-ring absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-ink shadow-md backdrop-blur transition hover:bg-white"
                      >
                        <CaretLeftIcon size={20} weight="bold" />
                      </button>
                      <button
                        type="button"
                        onClick={() => stepImage(1)}
                        aria-label="รูปถัดไป"
                        className="focus-ring absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-ink shadow-md backdrop-blur transition hover:bg-white"
                      >
                        <CaretRightIcon size={20} weight="bold" />
                      </button>
                      <span className="absolute bottom-3 right-3 rounded-full bg-black/55 px-2.5 py-0.5 text-xs font-semibold text-white">
                        {activeImage + 1} / {detail.images.length}
                      </span>
                    </>
                  )}
                </>
              ) : (
                <div className="flex h-full items-center justify-center text-[#E5457F]/40">
                  <ImageIcon size={64} />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ---------- ข้อมูลทั้งหมด: รู้จักชุด → ได้อะไร → ไซส์ → วัน → สรุปยอด → รายละเอียด → รีวิว ---------- */}
        <div className="min-w-0">
          <div className="flex flex-wrap gap-2">
            {detail.costumeCategory && (
              <span className="rounded-full bg-[#FFF3B0] px-3 py-1 text-sm font-semibold text-[#7A5A00]">
                {CATEGORY_LABEL[detail.costumeCategory] ?? detail.costumeCategory}
              </span>
            )}
            {detail.franchiseType && (
              <span className="rounded-full bg-[#FDE3EE] px-3 py-1 text-sm font-semibold text-[#B8285D]">
                {FRANCHISE_LABEL[detail.franchiseType] ?? detail.franchiseType}
              </span>
            )}
            {detail.genderTag && (
              <span className="rounded-full bg-[#EDE6FA] px-3 py-1 text-sm font-semibold text-[#5B3FA8]">
                {GENDER_LABEL[detail.genderTag] ?? detail.genderTag}
              </span>
            )}
            {isNewCostume && (
              <span className="rounded-full bg-[#E3F4EA] px-3 py-1 text-sm font-semibold text-[#1F6B43]">ชุดใหม่</span>
            )}
            {detail.crossplayFriendly && (
              <span className="rounded-full bg-[#FFF3B0] px-3 py-1 text-sm font-semibold text-[#263544]">
                เหมาะกับ Crossplay
              </span>
            )}
            {detail.isGroupSet && (
              <span className="rounded-full bg-[#FFF3B0] px-3 py-1 text-sm font-semibold text-[#263544]">
                ชุดธีมกลุ่ม/คู่
              </span>
            )}
          </div>

          {detail.seriesName && <p className="mt-4 text-base text-[#263544]/50">{detail.seriesName}</p>}
          <div className="mt-1 flex items-start justify-between gap-3">
            <h1 className="text-3xl font-extrabold leading-tight text-[#263544]">{detail.name}</h1>
            <FavoriteButton productId={detail.id} size="lg" />
          </div>
          {rating && rating.reviewCount > 0 && (
            <a href="#reviews" className="mt-2 inline-flex items-center gap-2 text-base text-[#263544]">
              <StarDisplay value={rating.avgRating} size={16} />
              <span className="font-semibold">{rating.avgRating.toFixed(1)}</span>
              <span className="text-[#263544]/60 underline">{rating.reviewCount} รีวิว</span>
            </a>
          )}
          {/* หัวสินค้าบอกแค่ราคา — ราคาแต่ละไซส์อยู่บนปุ่มไซส์ ค่าวันเพิ่มอยู่ขั้น "เช่ากี่วัน" */}
          {detail.variants.length > 0 && (
            <p className="mt-3 text-2xl font-bold text-brand">
              เริ่มต้น {formatBaht(variant ? variant.packagePrice : minPrice)}
            </p>
          )}

          {/* สิ่งที่ได้รับ — ให้รู้ก่อนเลือกไซส์/วันว่าชุดนี้ครบแค่ไหน (กดรูปเพื่อดูขนาดใหญ่) */}
          {detail.inclusions.length > 0 && (
            <section className="mt-6 rounded-2xl bg-[#F7F7F8] p-4">
              <h2 className="mb-3 text-base font-bold text-[#263544]">สิ่งที่ได้รับในชุดนี้</h2>
              <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                {detail.inclusions.map((inc) => (
                  <li key={inc.id}>
                    {inc.imageUrl ? (
                      <button
                        type="button"
                        onClick={() => setPreviewInclusion({ url: inc.imageUrl!, name: inc.name })}
                        aria-label={`ดูรูป ${inc.name}`}
                        className="focus-ring group block w-full rounded-xl text-left"
                      >
                        {/* hover แบบเดียวกับ .lift: ยกซ้ายบน + เงาแข็ง (ยกจากปุ่มแม่ด้วย group) */}
                        <span className="relative block aspect-square overflow-hidden rounded-xl bg-white ring-1 ring-line-subtle transition group-hover:-translate-x-1 group-hover:-translate-y-1 group-hover:shadow-[4px_4px_0_0_var(--color-ink)] group-hover:ring-line motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0">
                          <img
                            src={inc.imageUrl}
                            alt=""
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                          <span className="absolute bottom-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-[#263544] opacity-0 shadow transition group-hover:opacity-100">
                            <MagnifyingGlassPlusIcon size={16} weight="bold" />
                          </span>
                        </span>
                        <span className="mt-1.5 block text-sm font-medium leading-snug text-[#263544]">{inc.name}</span>
                      </button>
                    ) : (
                      <div>
                        <span className="flex aspect-square items-center justify-center rounded-xl bg-white text-[#E5457F] ring-1 ring-line-subtle">
                          <CheckCircleIcon size={32} weight="fill" />
                        </span>
                        <span className="mt-1.5 block text-sm font-medium leading-snug text-[#263544]">{inc.name}</span>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* ขั้นที่ 1: ไซส์ */}
          <section className="mt-6">
            {/* ปุ่มวิธีวัดตัวอยู่บรรทัดเดียวกับหัวข้อ — เห็นได้แม้ชุดยังไม่มีตารางไซส์ */}
            <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <p className="text-base font-semibold text-[#263544]">1. เลือกไซส์</p>
              {detail.variants.length > 0 && <MeasureGuideButton kind={isShoes ? 'shoes' : 'clothing'} />}
            </div>
            {detail.variants.length === 0 ? (
              <p className="text-base text-[#263544]/50">ชุดนี้ยังไม่ได้ตั้งไซส์และราคา</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {detail.variants.map((v) => {
                  const soldOut = v.availableUnits === 0
                  const active = v.id === variantId
                  return (
                    <button
                      key={v.id}
                      type="button"
                      // ไซส์ที่ไม่พร้อมตอนนี้ยังกดดูปฏิทินได้ — การจองถูกกันด้วยวันที่ไม่ว่างในปฏิทินอยู่แล้ว
                      onClick={() => selectVariant(v.id)}
                      aria-pressed={active}
                      aria-label={`ไซส์ ${v.size} ค่าเช่า ${formatBaht(v.packagePrice)}${soldOut ? ' (หมด)' : ''}`}
                      // ไซส์ที่เลือก = พื้น brand ตัวขาว (เด่นกว่า brand-soft เพราะเป็นตัวเลือกหลักของการจอง) · ยังไม่เลือก = ปุ่มรอง .lift · หมด = เส้นจาง
                      className={`focus-ring flex min-w-[64px] flex-col items-center rounded-xl border px-4 py-2 ${
                        active
                          ? 'border-line bg-brand text-white'
                          : soldOut
                            ? 'border-line-subtle bg-canvas text-muted'
                            : 'lift border-line bg-white text-ink'
                      }`}
                    >
                      <span className={`text-base font-bold ${soldOut && !active ? 'line-through' : ''}`}>{v.size}</span>
                      {pricesVary && (
                        <span
                          className={`text-sm tabular-nums ${active ? 'font-semibold text-white' : soldOut ? '' : 'text-secondary'}`}
                        >
                          {soldOut ? 'หมด' : formatBaht(v.packagePrice)}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
            {variant && (
              <p className="mt-2 text-base text-[#263544]/60">
                ไซส์ {variant.size}: ค่าเช่าวันแรก {priceText} · มัดจำ {depositText} (ได้คืน)
                {unitsVary && ' ขึ้นกับตัวชุดที่ได้ ตัวที่ใหม่กว่าราคาสูงกว่า เลือกวันแล้วจะเห็นราคาจริง'}
              </p>
            )}

            {/* รองเท้าที่มากับชุด: เลือกไซส์รองเท้าแยกจากไซส์ชุด หรือไม่รับแล้วหักราคารองเท้า */}
            {setShoes && variant && (
              <div className="mt-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <p className="text-base font-semibold text-[#263544]">ไซส์รองเท้า</p>
                  <MeasureGuideButton kind="shoes" />
                </div>
                <div className="flex flex-wrap gap-2">
                  {shoeVariants.map((s) => {
                    const soldOut = s.availableUnits === 0
                    const active = shoeChoice === s.id
                    // ไม่ว่างวันที่เลือก: ยังกดได้ (ร้านจัดหาคู่ใกล้เคียงให้) แค่บอกให้รู้ก่อน
                    const busy = !soldOut && shoeBusyOn(s.id)
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setShoeChoice(s.id)}
                        aria-pressed={active}
                        aria-label={`รองเท้าไซส์ ${s.size}${soldOut ? ' (หมด)' : busy ? ' (ไม่ว่างวันที่เลือก)' : ''}`}
                        className={`focus-ring flex min-w-[56px] flex-col items-center rounded-xl border px-3 py-2 ${
                          active
                            ? 'border-line bg-brand text-white'
                            : soldOut
                              ? 'border-line-subtle bg-canvas text-muted'
                              : 'lift border-line bg-white text-ink'
                        }`}
                      >
                        <span className={`text-base font-bold ${soldOut && !active ? 'line-through' : ''}`}>{s.size}</span>
                        {busy && (
                          <span className={`text-xs font-semibold ${active ? 'text-white' : 'text-secondary'}`}>ไม่ว่าง</span>
                        )}
                      </button>
                    )
                  })}
                  {/* แยกชิ้น: ไม่เอารองเท้า = ไม่ติ๊กชิ้นรองเท้า จึงไม่ต้องมีปุ่มนี้ */}
                  {!pieceMode && (
                    <button
                      type="button"
                      onClick={() => setShoeChoice('none')}
                      aria-pressed={shoeChoice === 'none'}
                      className={`focus-ring rounded-xl border px-4 py-2 text-base ${
                        shoeChoice === 'none' ? 'border-line bg-brand-soft font-bold text-ink' : 'lift border-line bg-white font-semibold text-ink'
                      }`}
                    >
                      ไม่รับรองเท้า
                      <span className="ml-1 text-sm font-normal text-[#263544]/60">−{formatBaht(setShoes.price)}</span>
                    </button>
                  )}
                </div>
                <p className="mt-2 text-base text-[#263544]/60">
                  {setShoes.variants.length === 0
                    ? 'รองเท้าของชุดนี้ยังไม่พร้อมให้เช่า เช่าได้เฉพาะชุดแบบไม่รับรองเท้า'
                    : pieceMode && !shoePieceTicked
                      ? `เช่าแยกชิ้น: ติ๊ก "${detail.inclusions.find((i) => i.id === setShoes.inclusionId)?.name ?? 'รองเท้า'}" ด้านล่างถ้าต้องการรองเท้า`
                      : `${setShoes.productName} · ปฏิทินแสดงวันว่างของชุด ถ้ารองเท้าไซส์ที่เลือกไม่ว่าง ร้านจัดหาคู่ใกล้เคียงให้ได้`}
                </p>
              </div>
            )}

            {/* ตารางไซส์อยู่ติดกับปุ่มไซส์ ดูประกอบตอนเลือกได้ทันที — ตัวเลขเป็นช่วงสัดส่วนร่างกายที่ใส่ได้ */}
            {(hasSizeChart || hasShoeChart) && (
              <details className="group mt-3 rounded-card border border-line bg-white" open>
                <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-base font-semibold text-[#263544]">
                  <RulerIcon size={18} />
                  {hasSizeChart && hasShoeChart
                    ? 'ตารางไซส์'
                    : isShoes || showShoeChart
                      ? 'ตารางไซส์รองเท้า (ซม.)'
                      : 'ตารางไซส์ (นิ้ว)'}
                  <CaretDownIcon size={14} className="ml-auto transition group-open:rotate-180" />
                </summary>
                <div className="overflow-x-auto px-4 pb-4">
                  {/* ชุดที่มีรองเท้า: สลับดูตารางไซส์ชุด (นิ้ว) กับไซส์รองเท้า (ซม.) */}
                  {hasSizeChart && hasShoeChart && (
                    <div role="tablist" aria-label="ประเภทตารางไซส์" className="mb-3 inline-grid grid-cols-2 gap-1 rounded-xl border border-line bg-white p-1">
                      {(
                        [
                          ['clothing', 'ไซส์ชุด (นิ้ว)'],
                          ['shoes', 'ไซส์รองเท้า (ซม.)'],
                        ] as const
                      ).map(([tab, label]) => (
                        <button
                          key={tab}
                          type="button"
                          role="tab"
                          aria-selected={chartTab === tab}
                          onClick={() => setChartTab(tab)}
                          className={`focus-ring rounded-lg px-4 py-2 text-sm transition ${
                            chartTab === tab ? 'bg-brand-soft font-bold text-ink' : 'font-semibold text-ink hover:bg-sunken'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                  {showShoeChart ? (
                    <>
                      <p className="mb-2 text-sm text-[#5B6472]">
                        วัดความยาวเท้าจากส้นถึงปลายนิ้วที่ยาวที่สุด แล้วเลือกไซส์ที่ช่วงครอบความยาวเท้าคุณ
                      </p>
                      <table className="w-full min-w-[280px] text-center text-base">
                        <thead className="bg-[#FDE3EE] text-[#263544]">
                          <tr>
                            <th className="rounded-l-lg px-2 py-2">ไซส์ (EU)</th>
                            <th className="rounded-r-lg px-2 py-2">ความยาวเท้า</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line-subtle tabular-nums text-[#263544]/80">
                          {shoeVariants.map((s) => (
                            <tr key={s.id} className={s.id === shoeChoice ? 'bg-[#FFFAFC] font-semibold' : ''}>
                              <td className="px-2 py-2 font-bold text-[#263544]">{s.size}</td>
                              <td className="px-2 py-2">{formatRange(s.footMinCm, s.footMaxCm) ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </>
                  ) : (
                  <>
                  <p className="mb-2 text-sm text-[#5B6472]">
                    {isShoes
                      ? 'วัดความยาวเท้าจากส้นถึงปลายนิ้วที่ยาวที่สุด แล้วเลือกไซส์ที่ช่วงครอบความยาวเท้าคุณ'
                      : 'ตัวเลขคือสัดส่วนร่างกายที่ใส่ได้ ถ้าสัดส่วนคุณอยู่ระหว่างสองไซส์ เลือกไซส์ใหญ่กว่าจะสบายกว่า'}
                  </p>
                  <table className={`w-full text-center text-base ${isShoes ? 'min-w-[280px]' : 'min-w-[480px]'}`}>
                    <thead className="bg-[#FDE3EE] text-[#263544]">
                      <tr>
                        <th className="rounded-l-lg px-2 py-2">ไซส์</th>
                        {isShoes ? (
                          <th className="rounded-r-lg px-2 py-2">ความยาวเท้า</th>
                        ) : (
                          <>
                            <th className="px-2 py-2">รอบอก</th>
                            <th className="px-2 py-2">รอบเอว</th>
                            <th className="px-2 py-2">รอบสะโพก</th>
                            <th className="px-2 py-2">ความยาว</th>
                            <th className="rounded-r-lg px-2 py-2">ส่วนสูง (ซม.)</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-subtle tabular-nums text-[#263544]/80">
                      {detail.variants
                        .filter((v) => v.chart)
                        .map((v) => (
                          <tr key={v.id} className={v.id === variantId ? 'bg-[#FFFAFC] font-semibold' : ''}>
                            <td className="px-2 py-2 font-bold text-[#263544]">{v.size}</td>
                            {isShoes ? (
                              <td className="px-2 py-2">{formatRange(v.chart?.footMinCm ?? null, v.chart?.footMaxCm ?? null) ?? '—'}</td>
                            ) : (
                              <>
                                <td className="px-2 py-2">{formatRange(v.chart?.chestIn ?? null, v.chart?.chestMaxIn ?? null) ?? '—'}</td>
                                <td className="px-2 py-2">{formatRange(v.chart?.waistIn ?? null, v.chart?.waistMaxIn ?? null) ?? '—'}</td>
                                <td className="px-2 py-2">{formatRange(v.chart?.hipIn ?? null, v.chart?.hipMaxIn ?? null) ?? '—'}</td>
                                <td className="px-2 py-2">{v.chart?.lengthIn ?? '—'}</td>
                                <td className="px-2 py-2">
                                  {v.chart?.heightMin || v.chart?.heightMax
                                    ? `${v.chart?.heightMin ?? '?'}–${v.chart?.heightMax ?? '?'}`
                                    : '—'}
                                </td>
                              </>
                            )}
                          </tr>
                        ))}
                    </tbody>
                  </table>
                  </>
                  )}
                </div>
              </details>
            )}
          </section>

          {/* ขั้นที่ 2: จำนวนวันเช่า — เลือกก่อนวันใส่ เพราะวันที่ว่างขึ้นกับจำนวนวัน */}
          {variant && (
            <section className="mt-6">
              <p className="mb-2 text-base font-semibold text-[#263544]">2. เช่ากี่วัน</p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <div className="flex items-center rounded-full border border-line bg-white">
                  <button
                    type="button"
                    onClick={() => changeDays(rentalDays - 1)}
                    disabled={rentalDays <= settings.minRentalDays}
                    aria-label="ลดจำนวนวัน"
                    className="focus-ring flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    <MinusIcon size={18} weight="bold" />
                  </button>
                  <output aria-live="polite" className="min-w-[4.5rem] text-center text-lg font-bold tabular-nums text-ink">
                    {rentalDays} วัน
                  </output>
                  <button
                    type="button"
                    onClick={() => changeDays(rentalDays + 1)}
                    disabled={rentalDays >= settings.maxRentalDays}
                    aria-label="เพิ่มจำนวนวัน"
                    className="focus-ring flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    <PlusIcon size={18} weight="bold" />
                  </button>
                </div>
                <p className="text-base text-[#263544]/70">
                  {noPiecesYet
                    ? 'เลือกชิ้นที่จะเช่าด้านล่าง เพื่อดูค่าเช่า'
                    : `เช่าเพิ่ม +${formatBaht(price.dayRate)} ต่อวัน · สูงสุด ${settings.maxRentalDays} วัน`}
                </p>
              </div>
            </section>
          )}

          {/* ขั้นที่ 3: วิธีรับชุด — ก่อนปฏิทิน เพราะวันที่ว่างขึ้นกับวิธีรับ (รับเอง/ไรเดอร์ไม่ต้องกันวันขนส่ง) */}
          {variant && hasDeliveryChoice && (
            <section className="mt-6">
              <p className="mb-2 text-base font-semibold text-[#263544]">3. รับชุดยังไง</p>
              <div
                role="radiogroup"
                aria-label="วิธีรับชุด"
                className={`grid gap-2 ${settings.pickupLocation && riderShown ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}
              >
                <DeliveryOption
                  checked={delivery === 'ship'}
                  onSelect={() => setDeliveryChoice('ship')}
                  title="จัดส่งถึงบ้าน"
                  lines={[
                    `ค่าส่ง ${shippingFeeText(settings)}`,
                    `ได้รับชุด ${settings.bufferDaysBefore} วันก่อนวันใส่`,
                  ]}
                />
                {riderShown && (
                  <DeliveryOption
                    checked={delivery === 'rider'}
                    onSelect={() => setDeliveryChoice('rider')}
                    title="ส่งด่วนไรเดอร์"
                    lines={[
                      `จ่ายค่าส่งกับไรเดอร์ ~${settings.rider.feeMin}–${settings.rider.feeMax} บาท`,
                      bufferBefore(settings, 'rider') === 0
                        ? 'ได้รับชุดวันใส่'
                        : `ได้รับชุด ${bufferBefore(settings, 'rider')} วันก่อนวันใส่`,
                      `เฉพาะ ${riderAreaText(settings)}`,
                    ]}
                  />
                )}
                {settings.pickupLocation && (
                  <DeliveryOption
                    checked={delivery === 'pickup'}
                    onSelect={() => setDeliveryChoice('pickup')}
                    title="รับเองที่ร้าน"
                    lines={['ไม่มีค่าส่ง', 'รับชุดวันใส่']}
                  />
                )}
              </div>
              {delivery === 'rider' && (
                <p className="mt-2 text-sm text-[#263544]/60">
                  {riderFeeNote(settings)} · ไม่รวมในยอดชำระ · ร้านส่งลิงก์ติดตามให้เมื่อไรเดอร์ออกเดินทาง
                </p>
              )}
              {delivery === 'pickup' && settings.pickupLocation && (
                <p className="mt-2 text-sm text-[#263544]/60">
                  {settings.pickupLocation.name} · {settings.pickupLocation.address}
                  {settings.pickupLocation.hours && ` · ${settings.pickupLocation.hours}`}
                </p>
              )}
            </section>
          )}

          {/* ขั้นที่ 4 (หรือ 3 ถ้าร้านไม่เปิดรับเอง): วันใช้งาน */}
          {variant && (
            <section className="mt-6">
              <p className="mb-1 text-base font-semibold text-[#263544]">
                {hasDeliveryChoice ? 4 : 3}. เลือกวันที่จะใส่ชุด
              </p>
              <p className="mb-3 text-base text-[#263544]/60">
                {delivery !== 'ship'
                  ? minStartOffset(settings, delivery) === 0
                    ? `จองก่อน ${settings.pickupCutoffHour}:00 ใส่วันนี้ได้`
                    : `จองได้ตั้งแต่ ${formatThaiDateWithWeekday(addDays(todayISO(), minStartOffset(settings, delivery)))}`
                  : `จองล่วงหน้าอย่างน้อย ${minStartOffset(settings, 'ship')} วัน`}
              </p>
              {riderOnlyDates.length > 0 && (
                <p className="mb-3 flex flex-wrap items-center gap-x-2 rounded-xl bg-brand-soft px-4 py-2.5 text-base text-[#263544]">
                  <span>
                    ใส่{riderOnlyDates.map((d) => formatThaiDateWithWeekday(d)).join(', ')} ได้เฉพาะส่งด่วนไรเดอร์
                  </span>
                  <button
                    type="button"
                    onClick={() => setDeliveryChoice('rider')}
                    className="focus-ring rounded font-semibold text-brand-strong underline"
                  >
                    เปลี่ยนเป็นส่งด่วนไรเดอร์
                  </button>
                </p>
              )}
              {selectedInvalid && (
                <p role="status" className="mb-3 rounded-xl bg-[#FFF3B0] px-4 py-2.5 text-base text-[#263544]">
                  ช่วงวันนี้ไม่ว่างสำหรับการเช่า {rentalDays} วัน
                  {hasDeliveryChoice && ` แบบ${DELIVERY_LABEL[delivery]}`} กรุณาเลือกวันใหม่
                </p>
              )}
              {datesError ? (
                <p className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-600">{datesError}</p>
              ) : (
                <BookingCalendar
                  unavailable={unavailable}
                  occupied={occupied}
                  selected={activeDate}
                  onSelect={setSelectedDate}
                  daysAhead={DAYS_AHEAD}
                  loading={datesLoading}
                  rentalDays={rentalDays}
                  getTimeline={getTimeline}
                  events={events}
                  minStartOffset={minStartOffset(settings, delivery)}
                  sizeBookings={sizeBookings}
                  pickup={delivery === 'pickup'}
                />
              )}
            </section>
          )}

          {/* สรุปช่วงเช่า + ราคา */}
          {variant && (
            <section className="mt-6 rounded-card border border-line bg-white p-5">
              {timeline ? (
                <div className="mb-4 grid grid-cols-3 gap-2 text-center">
                  <TimelineStep
                    icon={<PackageIcon size={18} />}
                    label={delivery === 'pickup' ? 'รับที่ร้าน' : 'ได้รับชุด'}
                    date={formatThaiDateWithWeekday(timeline.receiveDate)}
                  />
                  <TimelineStep
                    icon={<StarIcon size={18} weight="fill" />}
                    label="วันใช้งาน"
                    date={formatThaiDateWithWeekday(timeline.useDate)}
                    highlight
                  />
                  <TimelineStep
                    icon={<ArrowUUpLeftIcon size={18} />}
                    label="ส่งคืนภายใน"
                    date={formatThaiDateWithWeekday(timeline.returnBy)}
                  />
                  <p className="col-span-3 text-sm text-[#263544]/60">
                    เช่า {rentalDays} วัน (วันใช้งานถึงวันส่งคืน) · วันที่ชุดถึงมือคุณไม่นับเป็นวันเช่า
                  </p>
                </div>
              ) : (
                <p className="mb-4 rounded-xl bg-[#F7F7F8] px-4 py-2.5 text-center text-base text-[#263544]/75">
                  เลือกวันที่จะใส่ชุดในปฏิทิน เพื่อดูวันรับและวันคืนชุด
                </p>
              )}

              {canSplit && (
                <div className="mb-4 border-b border-line-subtle pb-4">
                  <p className="mb-2 text-base font-semibold text-[#263544]">รูปแบบการเช่า</p>
                  <div role="radiogroup" aria-label="รูปแบบการเช่า" className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-white p-1">
                    {(
                      [
                        ['set', 'เช่าทั้งชุด'],
                        ['pieces', 'เลือกเช่าแยกชิ้น'],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={rentMode === mode}
                        onClick={() => setRentMode(mode)}
                        className={`focus-ring rounded-lg py-2.5 text-base transition ${
                          rentMode === mode ? 'bg-brand-soft font-bold text-ink' : 'font-semibold text-ink hover:bg-sunken'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {pieceMode && (
                    <>
                      <ul className="mt-4 space-y-1">
                        {pricedPieces.map((p) => (
                          <li key={p.id}>
                            <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-base text-[#263544]">
                              <input
                                type="checkbox"
                                checked={selectedPieces.has(p.id)}
                                onChange={() => togglePiece(p.id)}
                                className="h-5 w-5 shrink-0 accent-[#E5457F]"
                              />
                              <span className="flex-1 font-medium">
                                {p.name}
                                {p.laundryFee > 0 && (
                                  <span className="block text-sm font-normal text-[#263544]/50">
                                    ค่าซักรีด {formatBaht(p.laundryFee)}
                                  </span>
                                )}
                              </span>
                              <span className="tabular-nums text-[#263544]/70">{pieceText(p.id)}</span>
                            </label>
                          </li>
                        ))}
                      </ul>
                      {piecesSum > piecesTotal && (
                        <p role="status" className="mt-2 rounded-xl bg-sunken px-3 py-2 text-sm text-[#263544]/80">
                          ยอดรวมเกินค่าเช่าทั้งชุด คิดแค่ {formatBaht(piecesTotal)} · เช่าทั้งชุดได้ครบทุกชิ้นในราคาใกล้เคียงกัน
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* รองเท้าไซส์ที่เลือกไม่ว่าง: ชุดยังจองได้ ลูกค้าเลือกเองว่าจะเปลี่ยนไซส์ ไม่รับ หรือให้ร้านจัดหาคู่ใกล้เคียง */}
              {selectedShoeBusy && setShoes && (
                <div role="status" className="mb-4 rounded-xl bg-[#FFF3B0] px-4 py-3 text-base text-[#263544]">
                  <p className="font-semibold">
                    รองเท้าไซส์ {shoeVariants.find((s) => s.id === shoeVariantId)?.size} ไม่ว่างช่วงวันที่เลือก
                  </p>
                  <p className="mt-0.5 text-[#263544]/75">
                    เลือกไซส์อื่นด้านบน{!pieceMode && ' หรือไม่รับรองเท้า'} หรือให้ร้านจัดหาคู่ใกล้เคียงให้
                  </p>
                  <label className="mt-2 flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={shoeSubstitute}
                      onChange={(e) => setShoeSubstitute(e.target.checked)}
                      className="mt-0.5 h-5 w-5 shrink-0 accent-[#E5457F]"
                    />
                    <span>
                      ให้ร้านจัดหาคู่ใกล้เคียงให้ ยอมรับว่ารุ่นหรือสีอาจต่างจากรูปเล็กน้อย
                      <span className="block text-sm text-[#263544]/70">
                        ราคาเท่าเดิม · ร้านจะโทรคุยรายละเอียดก่อนส่ง · ถ้าหาไม่ได้ คืนค่ารองเท้า {formatBaht(setShoes.price)}
                      </span>
                    </span>
                  </label>
                </div>
              )}

              {/* บางชิ้นไม่ว่างวันนั้น (มีคนเช่าแยกไปก่อน): ยังจองได้ ร้านหาของใกล้เคียงมาแทน · ชิ้นที่หาแทนไม่ได้ ระบบไม่ให้จองตั้งแต่ปฏิทิน */}
              {substitutes.length > 0 && (
                <div role="status" className="mb-4 rounded-xl bg-[#FFF3B0] px-4 py-3 text-base text-[#263544]">
                  <p className="font-semibold">
                    วันที่เลือก {substitutes.map((p) => p.name).join(', ')} ไม่อยู่ที่ร้าน
                  </p>
                  <p className="mt-0.5 text-[#263544]/75">มีลูกค้าเช่าชิ้นนี้ไปก่อน ร้านจะหาของที่ใกล้เคียงมาแทนให้</p>
                  <label className="mt-2 flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={pieceSubstitute}
                      onChange={(e) => setPieceSubstitute(e.target.checked)}
                      className="mt-0.5 h-5 w-5 shrink-0 accent-[#E5457F]"
                    />
                    <span>
                      ยอมรับของทดแทน ซึ่งแบบหรือสีอาจต่างจากรูปเล็กน้อย
                      <span className="block text-sm text-[#263544]/70">
                        ราคาเท่าเดิม · ร้านจะแจ้งรายละเอียดในหน้าออเดอร์ · ถ้าหาไม่ได้ คืนค่าชิ้นนั้น
                        {substitutes.some((p) => piecePriceOf[p.id] != null) &&
                          ` (${substitutes
                            .filter((p) => piecePriceOf[p.id] != null)
                            .map((p) => `${p.name} ${formatBaht(piecePriceOf[p.id])}`)
                            .join(', ')})`}
                      </span>
                    </span>
                  </label>
                </div>
              )}

              <dl className="space-y-1.5 text-base">
                <PriceRow
                  label={
                    pieceMode
                      ? `ค่าเช่าวันแรก (${selectedPieces.size} ชิ้น)`
                      : shoeDiscount > 0
                        ? `ค่าเช่าชุดวันแรก (ไม่รับรองเท้า −${formatBaht(shoeDiscount)})`
                        : 'ค่าเช่าชุดวันแรก'
                  }
                  value={price.baseRental}
                />
                {rentalDays > 1 && (
                  <PriceRow
                    label={`ค่าเช่าเพิ่ม ${rentalDays - 1} วัน × ${formatBaht(price.dayRate)}`}
                    value={price.extraFee}
                  />
                )}
                <PriceRow label="ค่ามัดจำ (ได้คืนหลังตรวจชุด)" value={depositAmount} />
                {depositRaised && (
                  <div><dd className="text-sm text-[#263544]/60">
                    ช่วงวันนี้เหลือแต่ชุดใหม่ จึงใช้มัดจำสมาชิกใหม่ (ได้คืนเต็มเมื่อคืนชุด)
                  </dd></div>
                )}
                {laundryFee > 0 && <PriceRow label="ค่าซักรีด" value={laundryFee} />}
                <PriceRow
                  label={
                    delivery === 'pickup'
                      ? 'ค่าจัดส่ง (รับเองที่ร้าน)'
                      : delivery === 'rider'
                        ? 'ค่าจัดส่ง (จ่ายไรเดอร์ตอนรับชุด)'
                        : shippingFeeVaries(settings)
                        ? 'ค่าจัดส่ง (เริ่มต้น)'
                        : 'ค่าจัดส่ง'
                  }
                  value={shippingFee(settings, delivery)}
                />
                <div className="flex items-center justify-between border-t border-dashed border-line-subtle pt-2">
                  <dt className="font-bold text-[#263544]">ยอดชำระทั้งหมด</dt>
                  <dd className="text-xl font-extrabold text-brand">{formatBaht(grandTotal)}</dd>
                </div>
              </dl>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleAddToCart}
                  disabled={bookingBlocked}
                  className="lift focus-ring flex items-center justify-center gap-2 rounded-full border border-line bg-white py-3 text-base font-bold text-ink disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ShoppingCartSimpleIcon size={18} weight="bold" />
                  เพิ่มลงตะกร้า
                </button>
                <button
                  type="button"
                  onClick={handleRent}
                  disabled={bookingBlocked}
                  className="lift focus-ring rounded-full border border-line bg-brand py-3 text-base font-bold text-white active:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {!activeDate
                    ? 'เลือกวันใช้งานก่อน'
                    : noPiecesYet
                      ? 'เลือกชิ้นก่อน'
                      : shoeMissing
                        ? 'เลือกไซส์รองเท้าก่อน'
                        : shoeNeedsConsent
                          ? 'เลือกเรื่องรองเท้าก่อน'
                          : 'เช่าเลย'}
                </button>
              </div>
              <p className="mt-2 text-center text-base text-[#263544]/50">
                มัดจำคืนภายใน {settings.depositReturnHours} ชม. หลังร้านได้รับชุดคืนและตรวจสภาพเรียบร้อย
              </p>
            </section>
          )}
        </div>
      </div>

      {/* ซื้อคู่กัน (Step 45): พร็อพเช่าใช้วันเดียวกับชุด · สินค้าซื้อขาด */}
      <PairedItems
        costume={detail}
        excludeProductIds={setShoes ? [setShoes.productId] : undefined}
        activeDate={activeDate}
        rentalDays={rentalDays}
        delivery={delivery}
        daysAhead={DAYS_AHEAD}
      />

      {/* รีวิวแยกเป็น section เต็มความกว้างใต้ส่วนจอง */}
      <ProductReviews productId={detail.id} />

      {/* ดูรูปสิ่งที่ได้รับแบบขยาย */}
      {previewInclusion && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewInclusion.name}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#263544]/80 p-4"
          onClick={() => setPreviewInclusion(null)}
        >
          <figure className="relative max-w-3xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewInclusion(null)}
              aria-label="ปิด"
              autoFocus
              className="lift focus-ring absolute -right-3 -top-3 flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white text-ink"
            >
              <XIcon size={20} weight="bold" />
            </button>
            <img
              src={previewInclusion.url}
              alt={previewInclusion.name}
              className="max-h-[80vh] w-auto rounded-2xl border-2 border-white object-contain"
            />
            <figcaption className="mt-3 text-center text-base font-semibold text-white">{previewInclusion.name}</figcaption>
          </figure>
        </div>
      )}
      </div>
    </CustomerLayout>
  )
}

function TimelineStep({
  icon,
  label,
  date,
  highlight = false,
}: {
  icon: ReactNode
  label: string
  date: string
  highlight?: boolean
}) {
  return (
    <div className={`rounded-xl px-2 py-2.5 ${highlight ? 'bg-[#E5457F] text-white' : 'bg-[#FDE3EE] text-[#263544]'}`}>
      <div className="flex justify-center">{icon}</div>
      <p className={`mt-1 text-sm ${highlight ? 'text-white/80' : 'text-[#263544]/60'}`}>{label}</p>
      <p className="text-base font-bold">{date}</p>
    </div>
  )
}

// การ์ดตัวเลือกวิธีรับชุด — เลือกอยู่ = พื้น brand-soft เส้นเข้ม (สถานะที่เลือกแบบเดียวกับปุ่มรูปแบบการเช่า)
function DeliveryOption({
  checked,
  onSelect,
  title,
  lines,
}: {
  checked: boolean
  onSelect: () => void
  title: string
  lines: string[]
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className={`focus-ring flex gap-3 rounded-xl border px-4 py-3 text-left transition ${
        checked ? 'border-line bg-brand-soft' : 'border-line-subtle bg-white hover:border-line'
      }`}
    >
      <span
        aria-hidden
        className={`mt-1 flex h-4 w-4 flex-none items-center justify-center rounded-full border ${
          checked ? 'border-ink' : 'border-line'
        }`}
      >
        {checked && <span className="h-2 w-2 rounded-full bg-ink" />}
      </span>
      <span className="min-w-0">
        <span className="block text-base font-bold text-ink">{title}</span>
        {lines.map((l) => (
          <span key={l} className="block text-sm text-[#263544]/70">
            {l}
          </span>
        ))}
      </span>
    </button>
  )
}

function PriceRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-[#263544]/70">{label}</dt>
      <dd className="font-medium text-[#263544]">{formatBaht(value)}</dd>
    </div>
  )
}