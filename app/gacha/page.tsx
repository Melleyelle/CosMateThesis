'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeftIcon, ImageIcon, WarningCircleIcon } from '@phosphor-icons/react'
import CustomerLayout from '@/app/components/customer/CustomerLayout'
import DateInput from '@/app/components/DateInput'
import { fetchGachaPiecesByIds, type GachaPiece } from '@/utils/customer/gacha'
import { PIECE_SLOT_LABEL } from '@/utils/pieceSlots'
import { sortSizes } from '@/utils/sizeStock'
import { fetchPieces, type PieceInfo } from '@/utils/customer/pieces'
import { quoteLines, type LineQuote } from '@/utils/customer/deposits'
import { calcRentalPrice, capPiecesTotal, piecePrices } from '@/utils/customer/rentalPrice'
import {
  DEFAULT_BOOKING_SETTINGS,
  clampRentalDays,
  fetchBookingSettings,
  minStartOffset,
  type BookingSettings,
  type DeliveryMethod,
} from '@/utils/customer/bookingSettings'
import { addToCart, useCart } from '@/utils/customer/cart'
import { useRiderOffer } from '@/utils/customer/riderOffer'
import { loginHref } from '@/utils/customer/authUser'
import { addDays, formatBaht, todayISO } from '@/utils/dateUtils'

const DAYS_AHEAD = 120 // ช่วงเปิดจอง ให้ตรงกับ create_booking

// เช่าลุคจากกาชามิกซ์ชุด: เลือกวันใส่และจำนวนวันครั้งเดียว + ไซส์ของแต่ละชิ้น → ใส่ตะกร้าทีละชิ้น (เช่าแยกชิ้น)
// วันและจำนวนวันเดียวกันทุกชิ้น ตะกร้าจึงรวมเป็นออเดอร์เดียว (Step 33)
function GachaLookInner() {
  const router = useRouter()
  const params = useSearchParams()
  const ids = useMemo(() => (params.get('look') ?? '').split('.').filter(Boolean).slice(0, 5), [params])
  const lookName = params.get('name')?.slice(0, 60) || 'ลุคที่สุ่มได้'
  const { delivery: cartDelivery } = useCart()

  const [pieces, setPieces] = useState<GachaPiece[] | null>(null)
  const [pieceInfo, setPieceInfo] = useState<Record<string, PieceInfo>>({})
  const [settings, setSettings] = useState<BookingSettings>(DEFAULT_BOOKING_SETTINGS)
  const [startDate, setStartDate] = useState('')
  const [rentalDays, setRentalDays] = useState(1)
  const [sizeOf, setSizeOf] = useState<Record<string, string>>({})
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [consent, setConsent] = useState(false)
  const [quotes, setQuotes] = useState<{ key: string; lines: (LineQuote | null)[] } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const idsKey = ids.join('.')
  useEffect(() => {
    let cancelled = false
    Promise.all([fetchGachaPiecesByIds(idsKey ? idsKey.split('.') : []), fetchBookingSettings()]).then(async ([p, s]) => {
      const info = await fetchPieces(p.map((x) => x.productId))
      if (cancelled) return
      setPieces(p)
      setPieceInfo(info)
      setSettings(s)
      setRentalDays((d) => clampRentalDays(d, s))
      // ไซส์เดียว = เลือกให้เลย
      setSizeOf(Object.fromEntries(p.filter((x) => x.variants.length === 1).map((x) => [x.id, x.variants[0].id])))
    })
    return () => {
      cancelled = true
    }
  }, [idsKey])

  // ร้านปิดรับเอง/ไรเดอร์ → จัดส่ง
  const riderShown = useRiderOffer(settings)
  const delivery: DeliveryMethod =
    cartDelivery === 'pickup' && settings.pickupLocation
      ? 'pickup'
      : cartDelivery === 'rider' && riderShown
        ? 'rider'
        : 'ship'
  const minStart = addDays(todayISO(), minStartOffset(settings, delivery))
  const maxStart = addDays(todayISO(), DAYS_AHEAD - rentalDays)
  const dateOk = !!startDate && startDate >= minStart && startDate <= maxStart

  const chosen = (pieces ?? []).filter((p) => !skipped.has(p.id))
  const ready = dateOk && chosen.length > 0 && chosen.every((p) => sizeOf[p.id])

  // ถามราคา/มัดจำ/ชิ้นที่ไม่ว่างของทุกชิ้นพร้อมกัน ตามตัวที่จะได้จริง
  const quoteKey = ready
    ? JSON.stringify({ d: delivery, s: startDate, n: rentalDays, i: chosen.map((p) => [p.id, sizeOf[p.id]]) })
    : null
  useEffect(() => {
    if (!quoteKey) return
    const req = JSON.parse(quoteKey) as { d: DeliveryMethod; s: string; n: number; i: [string, string][] }
    let cancelled = false
    quoteLines(
      req.i.map(([pieceId, variantId]) => ({ variantId, startDate: req.s, rentalDays: req.n, pieces: [pieceId] })),
      req.d,
    ).then((res) => {
      if (!cancelled) setQuotes({ key: quoteKey, lines: res ?? req.i.map(() => null) })
    })
    return () => {
      cancelled = true
    }
  }, [quoteKey])
  const quoted = quotes && quotes.key === quoteKey ? quotes.lines : null
  const quoteOf = (p: GachaPiece) => (quoted ? quoted[chosen.findIndex((c) => c.id === p.id)] : undefined)

  // ราคาชิ้นตามตัวที่จะได้ (สูตรเดียวกับหน้าชุด / pieces_rent)
  function priceOf(p: GachaPiece, q: LineQuote) {
    const rules = Object.values(pieceInfo).filter((x) => x.productId === p.productId)
    const shoe = rules.find((x) => x.isShoe)
    const base = capPiecesTotal(piecePrices(rules, q.price, settings.pieceSettings)[p.id] ?? 0, q.price, shoe?.price ?? 0)
    return calcRentalPrice({ baseRental: base, rentalDays, isPieces: true, settings })
  }

  const lines = chosen.map((p) => ({ piece: p, quote: quoteOf(p) }))
  const unavailable = lines.filter((l) => l.quote === null)
  const substitutes = lines.flatMap((l) => (l.quote ? l.quote.substitutes.map((s) => s.name) : []))
  const allQuoted = !!quoted && unavailable.length === 0
  const rental = allQuoted ? lines.reduce((sum, l) => sum + priceOf(l.piece, l.quote!).rentalPrice, 0) : 0
  const deposit = allQuoted ? lines.reduce((sum, l) => sum + l.quote!.deposit, 0) : 0
  const laundry = chosen.reduce((sum, p) => sum + (pieceInfo[p.id]?.laundryFee ?? 0), 0)
  const canAdd = ready && allQuoted && (substitutes.length === 0 || consent)

  function addAll() {
    if (!canAdd) return
    setError(null)
    for (const { piece } of lines) {
      const result = addToCart(sizeOf[piece.id], startDate, rentalDays, delivery, [piece.id], undefined, undefined, consent || undefined)
      if (result === 'login') {
        router.push(loginHref(window.location.pathname + window.location.search))
        return
      }
      if (result === 'mismatch') {
        setError('ตะกร้าของคุณใช้วิธีรับชุดอื่นอยู่ ไปที่ตะกร้าเพื่อเปลี่ยนวิธีรับก่อน แล้วกลับมาเพิ่มลุคนี้')
        return
      }
    }
    router.push('/cart')
  }

  if (pieces === null) {
    return <div className="h-96 animate-pulse rounded-card bg-sunken" aria-busy="true" aria-label="กำลังโหลด" />
  }

  if (pieces.length === 0) {
    return (
      <div className="rounded-card border border-line bg-surface px-6 py-12 text-center">
        <p className="text-lg font-bold text-ink">ไม่พบชิ้นในลุคนี้แล้ว</p>
        <p className="mt-1 text-body-sm text-secondary">ชิ้นอาจปิดให้เช่าไปแล้ว ลองสุ่มลุคใหม่ที่หน้าหลัก</p>
        <Link
          href="/#pick-for-you"
          className="lift focus-ring mt-4 inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-5 text-base font-semibold text-ink"
        >
          กลับไปสุ่มใหม่
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href="/#pick-for-you"
        className="mb-4 inline-flex items-center gap-1 text-base font-medium text-secondary hover:text-ink"
      >
        <ArrowLeftIcon size={16} />
        กลับไปสุ่มใหม่
      </Link>
      <p className="text-body-sm font-semibold text-brand">ลุคจากกาชามิกซ์ชุด</p>
      <h1 className="text-2xl font-bold text-ink sm:text-3xl">{lookName}</h1>
      <p className="mt-1 text-body-sm text-secondary">
        แต่ละชิ้นเช่าแยกจากชุดต้นทาง ใช้วันเดียวกันทั้งลุค จึงรวมอยู่ในออเดอร์เดียว
      </p>

      {/* วันใช้งาน + จำนวนวัน */}
      <section className="mt-6 grid gap-4 rounded-card border border-line bg-surface p-5 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-body-sm font-semibold text-ink">วันที่ใช้ชุด</span>
          <DateInput value={startDate} onChange={setStartDate} min={minStart} max={maxStart} invalid={!!startDate && !dateOk} />
          {!!startDate && !dateOk && (
            <span className="mt-1 block text-body-sm text-danger">เลือกได้ตั้งแต่วันที่ {minStart.split('-').reverse().join('/')}</span>
          )}
        </label>
        <label className="block">
          <span className="mb-1 block text-body-sm font-semibold text-ink">จำนวนวันเช่า</span>
          <select
            value={rentalDays}
            onChange={(e) => setRentalDays(clampRentalDays(Number(e.target.value), settings))}
            className="focus-ring h-11 w-full rounded-control border border-line bg-surface px-4 text-base text-ink"
          >
            {Array.from({ length: settings.maxRentalDays - settings.minRentalDays + 1 }, (_, i) => settings.minRentalDays + i).map(
              (d) => (
                <option key={d} value={d}>
                  {d} วัน
                </option>
              ),
            )}
          </select>
        </label>
      </section>

      {/* ชิ้นในลุค */}
      <ul className="mt-4 space-y-3">
        {pieces.map((p) => {
          const off = skipped.has(p.id)
          const q = off ? undefined : quoteOf(p)
          const image = p.imageUrl || p.coverImageUrl
          return (
            <li key={p.id} className={`rounded-card border border-line bg-surface p-4 ${off ? 'opacity-60' : ''}`}>
              <div className="flex gap-3">
                <div className="h-20 w-20 flex-shrink-0 overflow-hidden rounded-control border border-line bg-sunken">
                  {image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={image} alt={p.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-muted">
                      <ImageIcon size={28} />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-caption font-semibold text-brand">{PIECE_SLOT_LABEL[p.slot]}</p>
                  <p className="font-bold text-ink">{p.name}</p>
                  <Link href={`/costumes/${encodeURIComponent(p.productId)}`} className="text-body-sm text-secondary underline-offset-2 hover:underline">
                    จากชุด {p.productName}
                  </Link>
                </div>
                <label className="flex flex-shrink-0 cursor-pointer items-start gap-2 text-body-sm text-ink">
                  <input
                    type="checkbox"
                    checked={!off}
                    onChange={() =>
                      setSkipped((prev) => {
                        const next = new Set(prev)
                        if (next.has(p.id)) next.delete(p.id)
                        else next.add(p.id)
                        return next
                      })
                    }
                    className="mt-0.5 h-5 w-5 accent-[#E5457F]"
                  />
                  เอาชิ้นนี้
                </label>
              </div>

              {!off && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-body-sm text-ink">
                    ไซส์
                    <select
                      value={sizeOf[p.id] ?? ''}
                      onChange={(e) => setSizeOf((prev) => ({ ...prev, [p.id]: e.target.value }))}
                      className="focus-ring h-10 rounded-control border border-line bg-surface px-3 text-base text-ink"
                    >
                      {!sizeOf[p.id] && <option value="">เลือกไซส์</option>}
                      {sortSizes(p.variants).map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.size}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-body-sm text-secondary">
                    {q === undefined
                      ? 'เลือกวันและไซส์เพื่อดูราคา'
                      : q === null
                        ? 'ไซส์นี้ไม่ว่างวันนั้น'
                        : `${formatBaht(priceOf(p, q).rentalPrice)} / ${rentalDays} วัน · มัดจำ ${formatBaht(q.deposit)}`}
                  </p>
                </div>
              )}
              {q && q.substitutes.length > 0 && (
                <p className="mt-2 text-body-sm text-secondary">
                  วันนั้นชิ้นนี้มีลูกค้าเช่าไปก่อน ร้านจะหาของที่ใกล้เคียงมาแทน
                </p>
              )}
            </li>
          )
        })}
      </ul>

      {/* สรุป */}
      <section className="mt-4 rounded-card border border-line bg-surface p-5">
        {unavailable.length > 0 && (
          <p role="status" className="mb-3 flex items-start gap-2 rounded-xl bg-[#FFF3B0] px-3 py-2 text-body-sm text-ink">
            <WarningCircleIcon size={18} className="mt-0.5 flex-shrink-0" />
            {unavailable.map((l) => l.piece.name).join(', ')} ไม่ว่างวันนั้น เปลี่ยนไซส์ เปลี่ยนวัน หรือเอาชิ้นนั้นออกจากลุค
          </p>
        )}
        {substitutes.length > 0 && (
          <label className="mb-3 flex cursor-pointer items-start gap-3 rounded-xl bg-[#FFF3B0] px-3 py-2 text-body-sm text-ink">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-[#E5457F]"
            />
            <span>
              ยอมรับของทดแทนสำหรับ {substitutes.join(', ')} ซึ่งแบบหรือสีอาจต่างจากรูปเล็กน้อย
              <span className="block text-secondary">ราคาเท่าเดิม · ถ้าร้านหาไม่ได้ คืนค่าชิ้นนั้นพร้อมมัดจำ</span>
            </span>
          </label>
        )}
        <dl className="space-y-1.5 text-base">
          <div className="flex justify-between">
            <dt className="text-secondary">ค่าเช่า {chosen.length} ชิ้น</dt>
            <dd className="font-semibold text-ink">{allQuoted ? formatBaht(rental) : '–'}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-secondary">ค่ามัดจำ (ได้คืนหลังตรวจชุด)</dt>
            <dd className="font-semibold text-ink">{allQuoted ? formatBaht(deposit) : '–'}</dd>
          </div>
          {laundry > 0 && (
            <div className="flex justify-between">
              <dt className="text-secondary">ค่าซักรีด</dt>
              <dd className="font-semibold text-ink">{formatBaht(laundry)}</dd>
            </div>
          )}
          <p className="pt-1 text-body-sm text-secondary">ค่าจัดส่งคิดตอนชำระเงิน</p>
        </dl>
        {error && <p className="mt-3 text-body-sm text-danger">{error}</p>}
        <button
          type="button"
          onClick={addAll}
          disabled={!canAdd}
          className="lift focus-ring mt-4 w-full rounded-full border border-line bg-brand py-3.5 text-base font-bold text-white active:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-40"
        >
          {!dateOk
            ? 'เลือกวันที่ใช้ชุดก่อน'
            : !chosen.every((p) => sizeOf[p.id])
              ? 'เลือกไซส์ให้ครบก่อน'
              : substitutes.length > 0 && !consent
                ? 'ยอมรับของทดแทนก่อน'
                : `เพิ่ม ${chosen.length} ชิ้นลงตะกร้า`}
        </button>
      </section>
    </div>
  )
}

export default function GachaLookPage() {
  return (
    <CustomerLayout>
      <div className="theme-v2">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-card bg-sunken" />}>
          <GachaLookInner />
        </Suspense>
      </div>
    </CustomerLayout>
  )
}
