'use client'
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { QRCodeSVG } from 'qrcode.react'
import { useParams } from 'next/navigation'
import {
  ArrowLeftIcon,
  ArrowUUpLeftIcon,
  CaretDownIcon,
  CheckIcon,
  HourglassIcon,
  ImageIcon,
  LightningIcon,
  MagnifyingGlassIcon,
  PackageIcon,
  StarIcon,
  StorefrontIcon,
  TruckIcon,
  UploadSimpleIcon,
  XCircleIcon,
} from '@phosphor-icons/react'
import CustomerLayout from '@/app/components/customer/CustomerLayout'
import ReviewForm from '@/app/components/customer/ReviewForm'
import { StarDisplay } from '@/app/components/customer/StarRating'
import { fetchMyConsumableReviews, fetchMyReviewsByOrderItem, type Review } from '@/utils/customer/reviews'
import { createClient } from '@/utils/client'
import { fetchOrder, type OrderSummary } from '@/utils/customer/fetchOrders'
import { translateRpcError } from '@/utils/bookingErrors'
import {
  CUSTOMER_STEPS,
  ORDER_STATUS_BADGE,
  ORDER_STATUS_LABEL,
  PURCHASE_STEPS,
  customerStepIndex,
  purchaseStepIndex,
} from '@/utils/orderStatus'
import { addDays, formatBaht, formatDateTime, formatThaiDateWithWeekday } from '@/utils/dateUtils'
import {
  DEFAULT_BOOKING_SETTINGS,
  fetchBookingSettings,
  riderAreaOk,
  riderFeeNote,
  type BookingSettings,
  type PickupLocation,
} from '@/utils/customer/bookingSettings'
import {
  RETURN_CARRIERS,
  normalizeTracking,
  returnCarrierName,
  riderLink,
  shipCarrierName,
  trackingProblem,
  trackingUrl,
} from '@/utils/tracking'
import { submitSlip } from '@/utils/submitSlip'
import { isGoodsCheck } from '@/utils/admin/orderOps'

const SLIP_MAX_BYTES = 5 * 1024 * 1024

export default function OrderPage() {
  const params = useParams()
  const orderId = String(params.id)

  const [order, setOrder] = useState<OrderSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [shipBufferBefore, setBufferBefore] = useState(DEFAULT_BOOKING_SETTINGS.bufferDaysBefore)
  const [pickupLocation, setPickupLocation] = useState<PickupLocation | null>(null)
  const [booking, setBooking] = useState<BookingSettings>(DEFAULT_BOOKING_SETTINGS)
  const [acting, setActing] = useState<'pay' | 'cancel' | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [myReviews, setMyReviews] = useState<Record<string, Review>>({})
  const [reviewingId, setReviewingId] = useState<string | null>(null)
  // รีวิวสินค้าซื้อขาด (Step 44): { purchaseId: คะแนน }
  const [goodsReviews, setGoodsReviews] = useState<Record<string, number>>({})
  const [reviewingPurchaseId, setReviewingPurchaseId] = useState<string | null>(null)
  const [reviewThanks, setReviewThanks] = useState(false)
  const [slip, setSlip] = useState<{ name: string; url: string; file: File } | null>(null)
  const [slipError, setSlipError] = useState<string | null>(null)

  // คืนหน่วยความจำของรูปพรีวิวเมื่อเปลี่ยนสลิปหรือออกจากหน้า
  useEffect(() => {
    return () => {
      if (slip) URL.revokeObjectURL(slip.url)
    }
  }, [slip])

  function pickSlip(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith('image/')) return setSlipError('กรุณาเลือกไฟล์รูปภาพ (JPG หรือ PNG)')
    if (file.size > SLIP_MAX_BYTES) return setSlipError('ไฟล์ใหญ่เกิน 5 MB')
    setSlipError(null)
    setSlip({ name: file.name, url: URL.createObjectURL(file), file })
  }

  // ดึงข้อมูลครบก่อน แล้วค่อย set state ทีเดียว (effect จะได้ set state เฉพาะใน callback)
  const fetchPageData = useCallback(async () => {
    const [res, settings] = await Promise.all([fetchOrder(orderId), fetchBookingSettings()])
    const [reviews, goodsReviews] = await Promise.all([
      res.data?.status === 'completed' ? fetchMyReviewsByOrderItem(res.data.lines.map((l) => l.id)) : null,
      res.data && GOODS_REVIEWABLE.includes(res.data.status) ? fetchMyConsumableReviews(res.data.purchases.map((p) => p.id)) : null,
    ])
    return { res, settings, reviews, goodsReviews }
  }, [orderId])

  const apply = useCallback(({ res, settings, reviews, goodsReviews }: Awaited<ReturnType<typeof fetchPageData>>) => {
    setBufferBefore(settings.bufferDaysBefore)
    setPickupLocation(settings.pickupLocation)
    setBooking(settings)
    if (res.error || !res.data) setLoadError(res.error ?? 'ไม่พบออเดอร์นี้')
    else {
      setOrder(res.data)
      if (reviews) setMyReviews(reviews)
      if (goodsReviews) setGoodsReviews(goodsReviews)
    }
    setLoading(false)
  }, [])

  const load = useCallback(() => fetchPageData().then(apply), [fetchPageData, apply])

  useEffect(() => {
    let alive = true
    fetchPageData().then((data) => alive && apply(data))
    return () => {
      alive = false
    }
  }, [fetchPageData, apply])

  async function runAction(kind: 'pay' | 'cancel') {
    const supabase = createClient()
    if (!supabase || !order) return
    if (
      kind === 'cancel' &&
      !confirm(order.hasRental ? 'ยกเลิกออเดอร์นี้? ชุดจะถูกปล่อยให้คนอื่นจองได้ทันที' : 'ยกเลิกออเดอร์นี้?')
    )
      return

    setActing(kind)
    setActionError(null)

    if (kind === 'pay') {
      if (!slip) return setActing(null)
      // อัปโหลดสลิป → เซิร์ฟเวอร์ตรวจตามโหมดใน app_settings (manual / mock / slip2go)
      // ผลลัพธ์: PAID / MANUAL_REVIEW / EXPIRED_REFUND = ไปต่อ · REJECTED_* = ให้แนบสลิปใหม่
      const res = await submitSlip(supabase, order.id, slip.file)
      if (!res.ok) {
        setActionError(res.message)
        setSlip(null)
      }
    } else {
      const { error } = await supabase.rpc('cancel_my_order', { p_order_id: order.id })
      if (error) setActionError(translateRpcError(error.message))
    }

    await load()
    setActing(null)
  }

  // ซื้ออย่างเดียว (Step 44): ขั้นตอนสั้น ไม่มีใช้งาน/ส่งคืน
  const purchaseOnly = order ? !order.hasRental : false
  const steps = purchaseOnly ? PURCHASE_STEPS : CUSTOMER_STEPS
  const stepIndex = order ? (purchaseOnly ? purchaseStepIndex(order.status) : customerStepIndex(order.status)) : -1
  const firstUseDate = useMemo(() => order?.lines[0]?.startDate ?? null, [order])
  // รับเองที่ร้าน: ไม่มีวันขนส่ง วันรับชุด = วันใส่
  const isPickup = order?.deliveryMethod === 'pickup'
  // ส่งด่วนไรเดอร์ (Step 53): ค่าส่งจ่ายไรเดอร์ปลายทาง · วันกันก่อนส่งของไรเดอร์
  const isRider = order?.deliveryMethod === 'rider'
  const bufferBefore = isPickup ? 0 : isRider ? booking.rider.bufferDaysBefore : shipBufferBefore

  if (loading) {
    return (
      <CustomerLayout>
        <div className="h-96 animate-pulse rounded-3xl bg-sunken" />
      </CustomerLayout>
    )
  }

  if (loadError || !order) {
    return (
      <CustomerLayout>
        <div className="rounded-3xl bg-canvas px-6 py-16 text-center">
          <p className="text-muted">{loadError}</p>
          <Link href="/orders" className="mt-4 inline-block font-semibold text-brand-strong hover:underline">
            ไปที่ออเดอร์ของฉัน
          </Link>
        </div>
      </CustomerLayout>
    )
  }

  const closed = order.status === 'cancelled' || order.status === 'expired'

  return (
    <CustomerLayout>
      {/* design v2 (design-system.md): เส้น 1px · เงาแข็งเฉพาะตอน hover (.lift) */}
      <div className="theme-v2">
      <Link
        href="/orders"
        className="mb-4 inline-flex items-center gap-1 text-base font-medium text-muted hover:text-ink"
      >
        <ArrowLeftIcon size={16} />
        ออเดอร์ของฉัน
      </Link>

      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-base text-muted">เลขที่ออเดอร์</p>
          <h1 className="font-mono text-2xl font-bold text-ink">{order.orderNumber}</h1>
          <p className="text-base text-muted">สั่งเมื่อ {formatDateTime(order.createdAt)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className={`rounded-full px-4 py-1.5 text-base font-semibold ${ORDER_STATUS_BADGE[order.status]}`}>
            {ORDER_STATUS_LABEL[order.status]}
          </span>
        </div>
      </div>

      {/* ความคืบหน้า */}
      {closed ? (
        <div className="mb-6 space-y-3">
          <div className="flex items-start gap-3 rounded-2xl bg-sunken px-5 py-4 text-base text-secondary">
            <XCircleIcon size={22} className="flex-shrink-0" />
            <div>
              <p className="font-semibold text-ink">
                {order.status === 'cancelled' ? 'ออเดอร์นี้ถูกยกเลิกแล้ว' : 'ออเดอร์นี้หมดอายุ'}
              </p>
              <p className="mt-0.5">
                {order.status === 'expired'
                  ? (order.cancelReason ?? 'ไม่ได้ชำระเงินภายในเวลาที่กำหนด')
                  : (order.cancelReason ?? 'ชุดถูกปล่อยให้คนอื่นจองได้ตามปกติ')}
              </p>
            </div>
          </div>

          {order.refundStatus && (
            <div
              className={`rounded-card border px-5 py-4 text-base ${
                order.refundStatus === 'transferred'
                  ? 'border-success/30 bg-success-subtle text-success'
                  : order.refundStatus === 'failed'
                    ? 'border-danger/30 bg-danger-subtle text-danger'
                    : 'border-warning/30 bg-warning-subtle text-ink'
              }`}
            >
              <p className="font-bold">
                {order.refundStatus === 'transferred'
                  ? `คืนเงิน ${formatBaht(order.refundAmount ?? 0)} เรียบร้อยแล้ว`
                  : order.refundStatus === 'failed'
                    ? 'โอนเงินคืนไม่สำเร็จ'
                    : `ร้านกำลังโอนเงินคืน ${formatBaht(order.refundAmount ?? 0)} เต็มจำนวน`}
              </p>
              <p className="mt-1">
                {order.refundStatus === 'transferred'
                  ? `โอนเมื่อ ${order.refundedAt ? formatDateTime(order.refundedAt) : '—'}`
                  : order.refundStatus === 'failed'
                    ? 'กรุณาตรวจเลขบัญชีในหน้า "บัญชีของฉัน" แล้วติดต่อร้าน'
                    : 'เข้าบัญชีที่ระบุไว้ตอนจอง'}
                {order.refundAccountNumber &&
                  ` · ${order.refundBank} ลงท้าย ${order.refundAccountNumber.slice(-4)}`}
              </p>
            </div>
          )}
        </div>
      ) : (
        <ol className="mb-6 flex overflow-x-auto rounded-card border border-line bg-white p-4">
          {steps.map((step, i) => {
            const done = i < stepIndex
            const current = i === stepIndex
            return (
              <li key={step.label} className="flex min-w-[88px] flex-1 flex-col items-center text-center">
                <div className="flex w-full items-center">
                  <span className={`h-0.5 flex-1 ${i === 0 ? 'invisible' : done || current ? 'bg-ink' : 'bg-line'}`} />
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-full border text-sm font-bold ${
                      done
                        ? 'border-ink bg-ink text-white'
                        : current
                          ? 'border-ink bg-selected text-on-selected'
                          : 'border-line-subtle bg-white text-muted'
                    }`}
                  >
                    {done ? <CheckIcon size={14} weight="bold" /> : i + 1}
                  </span>
                  <span
                    className={`h-0.5 flex-1 ${i === steps.length - 1 ? 'invisible' : done ? 'bg-ink' : 'bg-line'}`}
                  />
                </div>
                <span className={`mt-1.5 text-sm ${current ? 'font-bold text-ink' : 'text-muted'}`}>
                  {step.label}
                </span>
              </li>
            )
          })}
        </ol>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {/* การชำระเงิน */}
          {order.status === 'pending_payment' && (
            <section className="rounded-card border border-line bg-white p-6">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-ink">ชำระเงิน</h2>
                  <p className="text-base text-muted">สแกน QR เพื่อโอนยอดด้านล่าง แล้วแนบสลิปเพื่อยืนยันการจอง</p>
                </div>
                <Countdown orderId={order.id} label="ชำระภายใน" onExpire={load} />
              </div>

              <PaymentQr orderId={order.id} amount={order.grandTotal} />

              {/* แนบสลิป */}
              <div className="mt-6 border-t border-line-subtle pt-5">
                <p className="mb-2 text-base font-semibold text-ink">แนบสลิปการโอนเงิน</p>
                {slip ? (
                  <div className="flex items-center gap-4 rounded-card border border-line bg-canvas p-3">
                    <img
                      src={slip.url}
                      alt="สลิปการโอนเงิน"
                      className="h-28 w-20 flex-shrink-0 rounded-lg border border-line-subtle bg-white object-cover"
                    />
                    <div className="min-w-0 flex-1 text-base">
                      <p className="flex items-center gap-1.5 font-semibold text-success">
                        <CheckIcon size={16} weight="bold" />
                        แนบสลิปแล้ว
                      </p>
                      <p className="truncate text-muted">{slip.name}</p>
                      <div className="mt-2 flex gap-4">
                        <label className="cursor-pointer font-semibold text-brand-strong hover:underline">
                          เปลี่ยนรูป
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => pickSlip(e.target.files?.[0])}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setSlip(null)}
                          className="font-medium text-muted hover:text-red-600"
                        >
                          ลบ
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  // hover: เส้นประเข้มขึ้น + พื้นขาว (ไม่ใช้ชมพูตอน hover)
                  <label className="flex cursor-pointer flex-col items-center gap-2 rounded-card border border-dashed border-line-subtle bg-canvas px-4 py-8 text-center transition hover:border-line hover:bg-white">
                    <UploadSimpleIcon size={32} className="text-brand-strong" />
                    <span className="text-base font-semibold text-ink">กดเพื่อเลือกรูปสลิป</span>
                    <span className="text-base text-muted">รองรับ JPG, PNG ขนาดไม่เกิน 5 MB</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => pickSlip(e.target.files?.[0])}
                    />
                  </label>
                )}
                {slipError && (
                  <p role="alert" className="mt-2 rounded-xl bg-red-50 px-4 py-2.5 text-base text-red-600">
                    {slipError}
                  </p>
                )}
              </div>

              {actionError && (
                <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-2.5 text-base text-red-600">
                  {actionError}
                </p>
              )}

              <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => runAction('pay')}
                  disabled={acting !== null || !slip}
                  className="lift focus-ring flex-1 rounded-full border border-line bg-brand py-3 text-base font-bold text-white active:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {acting === 'pay' ? 'กำลังส่งข้อมูล...' : slip ? 'ยืนยันการจอง' : 'แนบสลิปก่อนยืนยันการจอง'}
                </button>
                <button
                  type="button"
                  onClick={() => runAction('cancel')}
                  disabled={acting !== null}
                  className="lift focus-ring rounded-full border border-line bg-white px-5 py-3 text-base font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {acting === 'cancel' ? 'กำลังยกเลิก...' : 'ยกเลิกออเดอร์'}
                </button>
              </div>
            </section>
          )}

          {order.status === 'manual_review' && (
            <section className="flex gap-4 rounded-card border border-line bg-brand-tint p-6">
              <HourglassIcon size={32} className="flex-shrink-0 text-ink" />
              <div>
                <h2 className="font-bold text-ink">ได้รับแจ้งชำระเงินแล้ว</h2>
                <p className="mt-1 text-base text-secondary">
                  {purchaseOnly
                    ? `ร้านกำลังตรวจสอบยอดเงิน เมื่อยืนยันแล้ว${isPickup ? 'มารับสินค้าที่ร้านได้เลย' : 'ร้านจะแพ็กและส่งสินค้าให้'}`
                    : isPickup
                    ? `ร้านกำลังตรวจสอบยอดเงิน เมื่อยืนยันแล้วมารับชุดที่ร้านได้${firstUseDate ? `ในวันที่ ${formatThaiDateWithWeekday(firstUseDate)}` : ''}`
                    : <>
                        ร้านกำลังตรวจสอบยอดเงิน เมื่อยืนยันแล้วสถานะจะเปลี่ยนเป็น &quot;ชำระแล้ว รอจัดส่ง&quot;
                        {firstUseDate && ` และชุดจะถึงมือคุณภายใน ${formatThaiDateWithWeekday(addDays(firstUseDate, -bufferBefore))}`}
                      </>}
                </p>
              </div>
            </section>
          )}

          {/* รับเองที่ร้าน: จ่ายแล้ว รอมารับ — บอกวัน เวลา ที่ร้าน และสิ่งที่ต้องแสดง */}
          {isPickup && (order.status === 'paid' || order.status === 'manual_review') && (
            <section className="flex gap-4 rounded-card border border-line bg-warning-subtle p-6">
              <StorefrontIcon size={32} className="flex-shrink-0 text-ink" />
              <div className="min-w-0 text-base">
                <h2 className="font-bold text-ink">
                  {purchaseOnly
                    ? 'มารับสินค้าที่ร้านได้หลังร้านยืนยันยอด'
                    : `มารับชุดได้${firstUseDate ? `วันที่ ${formatThaiDateWithWeekday(firstUseDate)}` : 'ในวันใส่'}`}
                </h2>
                {pickupLocation ? (
                  <p className="mt-1 text-secondary">
                    ที่ <b>{pickupLocation.name}</b> · {pickupLocation.address}
                    {pickupLocation.hours && ` · ${pickupLocation.hours}`}
                    {pickupLocation.phone && ` · โทร ${pickupLocation.phone}`}
                  </p>
                ) : (
                  <p className="mt-1 text-secondary">ติดต่อร้านเพื่อนัดเวลารับ{purchaseOnly ? 'สินค้า' : 'ชุด'}</p>
                )}
                <p className="mt-2 text-secondary">
                  แสดงเลขออเดอร์ <b className="font-mono">{order.orderNumber}</b> ให้พนักงาน และตรวจ{purchaseOnly ? 'สินค้า' : 'ชุด'}ต่อหน้าพนักงานก่อนรับ
                </p>
                <p className="mt-1 text-muted">
                  ให้ไรเดอร์มารับแทน: ส่งเลขออเดอร์และชื่อผู้จอง ({order.shipName}) ให้ไรเดอร์
                </p>
                {pickupLocation?.mapUrl && (
                  <a href={pickupLocation.mapUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block font-semibold text-brand-strong underline">
                    ดูแผนที่
                  </a>
                )}
              </div>
            </section>
          )}

          {/* ส่งด่วนไรเดอร์: บอกเรื่องค่าส่งปลายทางก่อนร้านส่ง */}
          {isRider && (order.status === 'pending_payment' || order.status === 'manual_review' || order.status === 'paid') && (
            <section className="flex gap-4 rounded-card border border-line bg-brand-soft p-6">
              <LightningIcon size={32} className="flex-shrink-0 text-ink" />
              <div className="min-w-0 text-base">
                <h2 className="font-bold text-ink">ส่งด่วนไรเดอร์</h2>
                <p className="mt-1 text-secondary">
                  {riderFeeNote(booking, order.hasRental ? 'ชุด' : 'สินค้า')} ค่าส่งไม่รวมในยอดที่ชำระให้ร้าน และร้านไม่หักจากมัดจำ
                </p>
                <p className="mt-1 text-secondary">ร้านจะส่งลิงก์ติดตามให้ในหน้านี้และทางอีเมลเมื่อไรเดอร์ออกเดินทาง</p>
              </div>
            </section>
          )}

          {(order.status === 'shipped' || order.status === 'active') && (
            <TrackingSection
              key={order.status}
              order={order}
              onSaved={load}
              canWalkIn={!!pickupLocation}
              // คืนแบบไรเดอร์ได้เมื่อที่อยู่ของออเดอร์อยู่ในพื้นที่ แม้ร้านปิดไรเดอร์ไปแล้ว (Step 53)
              riderReturn={riderAreaOk(booking, order.shipProvince)}
              shop={pickupLocation}
              riderFee={riderFeeNote(booking)}
            />
          )}

          {PACKING_VISIBLE.includes(order.status) && <PackingProof orderId={order.id} returning={order.status === 'active'} />}

          {(order.status === 'returned' || order.status === 'inspecting') && (
            <section className="flex gap-4 rounded-card border border-line bg-brand-tint p-6">
              <MagnifyingGlassIcon size={32} className="flex-shrink-0 text-ink" />
              <div>
                <h2 className="font-bold text-ink">ส่งคืนแล้ว รอร้านตรวจสภาพ</h2>
                <p className="mt-1 text-base text-secondary">
                  หยุดนับค่าปรับตั้งแต่ที่คุณแจ้งเลขพัสดุ{order.returnTrackingNo && ` (${order.returnTrackingNo})`} เมื่อร้านได้รับและตรวจเรียบร้อยจะโอนมัดจำ{' '}
                  {formatBaht(order.depositTotal)} หักรายการ (ถ้ามี) คืนเข้าบัญชีที่คุณระบุไว้
                </p>
              </div>
            </section>
          )}

          {order.status === 'completed' && (
            <section className="flex gap-4 rounded-card border border-line bg-warning-subtle p-6">
              <StarIcon size={32} weight="fill" className="flex-shrink-0 text-[#F5B400]" />
              <div>
                <h2 className="font-bold text-ink">
                  {reviewThanks
                    ? 'ขอบคุณสำหรับรีวิว!'
                    : purchaseOnly
                      ? 'ได้รับสินค้าเรียบร้อย ขอบคุณที่ใช้บริการ'
                      : 'จบการเช่าเรียบร้อย ขอบคุณที่ใช้บริการ'}
                </h2>
                <p className="mt-1 text-base text-secondary">
                  {purchaseOnly
                    ? order.purchases.every((p) => goodsReviews[p.id] || !canReviewGoods(p))
                      ? 'ถ้าสินค้าชำรุดหรือส่งผิด ทักร้านพร้อมรูปภายใน 7 วันหลังได้รับ'
                      : 'ช่วยรีวิวสินค้าหน่อยนะ จะช่วยคนที่กำลังตัดสินใจได้มาก · ถ้าสินค้าชำรุดหรือส่งผิด ทักร้านพร้อมรูปภายใน 7 วัน'
                    : order.lines.every((l) => myReviews[l.id])
                    ? 'คุณรีวิวครบทุกชุดแล้ว รีวิวของคุณช่วยให้คนอื่นเลือกชุดและไซส์ได้ง่ายขึ้น'
                    : 'ช่วยรีวิวชุดที่เช่าหน่อยนะ โดยเฉพาะเรื่องไซส์และสภาพชุด จะช่วยคนที่กำลังตัดสินใจได้มาก'}
                </p>
              </div>
            </section>
          )}

          {/* รายการชุด */}
          {order.lines.length > 0 && (
          <section className="rounded-3xl bg-canvas p-6">
            <h2 className="mb-4 text-lg font-bold text-ink">ชุดที่เช่า</h2>
            <ul className="space-y-4">
              {order.lines.map((line) => (
                <li key={line.id} className="flex gap-4">
                  <div className="h-24 w-20 flex-shrink-0 overflow-hidden rounded-xl bg-brand-tint">
                    {line.coverImageUrl ? (
                      <img src={line.coverImageUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-brand/40">
                        <ImageIcon size={24} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 text-base">
                    {line.productId ? (
                      <Link href={`/costumes/${line.productId}`} className="font-bold text-ink hover:underline">
                        {line.productName}
                      </Link>
                    ) : (
                      <p className="font-bold text-ink">{line.productName}</p>
                    )}
                    {line.size && <p className="text-muted">ไซส์ {line.size}</p>}
                    {line.pieceNames && (
                      <p className="text-muted">เช่าแยกชิ้น: {line.pieceNames.join(', ')}</p>
                    )}
                    {line.shoeSourcing && (
                      <p className="text-muted">
                        รองเท้า{line.shoeSourcing.size && ` ไซส์ ${line.shoeSourcing.size}`}:{' '}
                        {line.shoeSourcing.status === 'pending'
                          ? 'ไซส์นี้ไม่ว่าง ร้านกำลังจัดหาคู่ใกล้เคียง และจะโทรคุยกับคุณก่อนส่ง'
                          : line.shoeSourcing.status === 'sourced'
                            ? 'ร้านจัดหาคู่ใกล้เคียงให้แล้ว'
                            : `หาคู่ใกล้เคียงไม่ได้ ร้านคืนค่ารองเท้า ${formatBaht(line.shoeSourcing.amount)} ให้`}
                        {line.shoeSourcing.message && (
                          <span className="block text-secondary">ข้อความจากร้าน: {line.shoeSourcing.message}</span>
                        )}
                      </p>
                    )}
                    {/* ชิ้นที่มีคนเช่าแยกไปก่อนในช่วงเดียวกัน ร้านหาของทดแทน (Step 41) */}
                    {line.substitutes.map((p) => (
                      <p key={p.id} className="text-muted">
                        {p.name}:{' '}
                        {p.status === 'pending'
                          ? 'ร้านกำลังหาของที่ใกล้เคียงมาแทน'
                          : p.status === 'sourced'
                            ? 'ร้านหาของทดแทนให้แล้ว'
                            : `หาของทดแทนไม่ได้ ร้านคืนค่าชิ้นนี้ ${formatBaht(p.amount)} พร้อมเงินมัดจำ`}
                        {p.message && <span className="block text-secondary">ข้อความจากร้าน: {p.message}</span>}
                      </p>
                    ))}
                    {line.bundledWith ? (
                      <p className="text-muted">รองเท้าที่มากับ {line.bundledWith} · รวมในค่าเช่าชุดแล้ว</p>
                    ) : (
                      <p className="text-muted">
                        เช่า {line.rentalDays} วัน · ค่าเช่า {formatBaht(line.rentalPrice)}
                        {line.extraDaysFee > 0 &&
                          ` (วันแรก ${formatBaht(line.baseRentalPrice)} + ${line.rentalDays - 1} วัน × ${formatBaht(line.extraDayRate)})`}
                      </p>
                    )}
                    <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
                      <DateChip label={isPickup ? 'รับที่ร้าน' : 'ได้รับชุด'} date={addDays(line.startDate, -bufferBefore)} />
                      <DateChip label="วันใช้งาน" date={line.startDate} highlight />
                      <DateChip label="ส่งคืนภายใน" date={line.endDate} />
                    </div>

                    {/* รองเท้าที่มากับชุดรีวิวรวมกับชุด ไม่แยกรีวิว */}
                    {order.status === 'completed' &&
                      !line.bundledWith &&
                      (myReviews[line.id] ? (
                        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-white px-3 py-2">
                          <StarDisplay value={myReviews[line.id].rating} size={14} />
                          <span className="text-base font-medium text-ink">รีวิวแล้ว</span>
                          {myReviews[line.id].isHidden && (
                            <span className="text-base text-muted">(ร้านซ่อนรีวิวนี้ไว้)</span>
                          )}
                          {line.productId && !myReviews[line.id].isHidden && (
                            <Link
                              href={`/costumes/${line.productId}#reviews`}
                              className="ml-auto text-base font-semibold text-brand-strong hover:underline"
                            >
                              ดูในหน้าชุด
                            </Link>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setReviewingId(line.id)}
                          className="lift focus-ring mt-3 inline-flex items-center gap-1.5 rounded-full border border-line bg-brand px-4 py-1.5 text-base font-bold text-white active:bg-brand-strong"
                        >
                          <StarIcon size={14} weight="fill" />
                          เขียนรีวิว
                        </button>
                      ))}
                  </div>
                </li>
              ))}
            </ul>
          </section>
          )}

          {/* สินค้าซื้อขาด (Step 44) · ชื่อและราคา ณ ตอนซื้อ */}
          {order.purchases.length > 0 && (
            <section className="rounded-3xl bg-canvas p-6">
              <h2 className="mb-4 text-lg font-bold text-ink">
                สินค้าที่ซื้อ <span className="text-base font-normal text-muted">· ไม่ต้องส่งคืน</span>
              </h2>
              <ul className="space-y-4">
                {order.purchases.map((p) => (
                  <li key={p.id} className="flex gap-4">
                    <div className="h-24 w-20 flex-shrink-0 overflow-hidden rounded-xl bg-brand-tint">
                      {p.imageUrl ? (
                        <img src={p.imageUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-brand/40">
                          <ImageIcon size={24} />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 text-base">
                      {p.consumableId ? (
                        <Link href={`/shop/${p.consumableId}`} className="font-bold text-ink hover:underline">
                          {p.name}
                        </Link>
                      ) : (
                        <p className="font-bold text-ink">{p.name}</p>
                      )}
                      <p className="text-muted">
                        {p.qty} × {formatBaht(p.unitPrice)} · {formatBaht(p.lineTotal)}
                      </p>
                      {p.refundedQty > 0 && (
                        <p className="text-muted">
                          คืนเงิน {p.refundedQty} ชิ้น {formatBaht(p.refundAmount)}
                          {p.refundReason && ` · ${p.refundReason}`}
                        </p>
                      )}

                      {/* รีวิวได้เมื่อได้รับของแล้ว และยังไม่ได้คืนเงินทั้งบรรทัด (ตรงกับ submit_consumable_review) */}
                      {GOODS_REVIEWABLE.includes(order.status) &&
                        canReviewGoods(p) &&
                        (goodsReviews[p.id] ? (
                          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-white px-3 py-2">
                            <StarDisplay value={goodsReviews[p.id]} size={14} />
                            <span className="text-base font-medium text-ink">รีวิวแล้ว</span>
                            <Link
                              href={`/shop/${p.consumableId}#reviews`}
                              className="ml-auto text-base font-semibold text-brand-strong hover:underline"
                            >
                              ดูในหน้าสินค้า
                            </Link>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setReviewingPurchaseId(p.id)}
                            className="lift focus-ring mt-3 inline-flex items-center gap-1.5 rounded-full border border-line bg-brand px-4 py-1.5 text-base font-bold text-white active:bg-brand-strong"
                          >
                            <StarIcon size={14} weight="fill" />
                            เขียนรีวิว
                          </button>
                        ))}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="h-fit space-y-4">
          {order.goodsRefundStatus && (
            <section
              className={`rounded-card border px-5 py-4 text-base ${
                order.goodsRefundStatus === 'transferred'
                  ? 'border-success/30 bg-success-subtle text-success'
                  : order.goodsRefundStatus === 'failed'
                    ? 'border-danger/30 bg-danger-subtle text-danger'
                    : 'border-warning/30 bg-warning-subtle text-ink'
              }`}
            >
              <p className="font-bold">
                {order.goodsRefundStatus === 'transferred'
                  ? `คืนเงินค่าสินค้า ${formatBaht(order.goodsRefundAmount)} เรียบร้อยแล้ว`
                  : order.goodsRefundStatus === 'failed'
                    ? 'โอนเงินคืนค่าสินค้าไม่สำเร็จ'
                    : `ร้านกำลังโอนเงินคืนค่าสินค้า ${formatBaht(order.goodsRefundAmount)}`}
              </p>
              <p className="mt-1">
                {order.goodsRefundStatus === 'transferred'
                  ? `โอนเมื่อ ${order.goodsRefundedAt ? formatDateTime(order.goodsRefundedAt) : '—'}`
                  : order.goodsRefundStatus === 'failed'
                    ? 'กรุณาตรวจเลขบัญชีในหน้า "บัญชีของฉัน" แล้วติดต่อร้าน'
                    : 'เข้าบัญชีที่ระบุไว้ตอนสั่ง'}
              </p>
            </section>
          )}
          <section className="rounded-3xl bg-canvas p-5">
            <h2 className="mb-3 font-bold text-ink">สรุปยอด</h2>
            <dl className="space-y-1.5 text-base">
              {order.hasRental && (
                <>
                  <PriceRow label="ค่าเช่าชุด" value={order.rentalTotal} />
                  <PriceRow label="ค่ามัดจำ (ได้คืน)" value={order.depositTotal} />
                </>
              )}
              {order.laundryTotal > 0 && <PriceRow label="ค่าซักรีด" value={order.laundryTotal} />}
              {order.goodsTotal > 0 && <PriceRow label="ค่าสินค้า" value={order.goodsTotal} />}
              <PriceRow
                label={isPickup ? 'ค่าจัดส่ง (รับเองที่ร้าน)' : isRider ? 'ค่าจัดส่ง (จ่ายไรเดอร์ตอนรับ)' : 'ค่าจัดส่ง'}
                value={order.shippingFee}
              />
              <div className="flex items-center justify-between border-t border-dashed border-line-subtle pt-2">
                <dt className="font-bold text-ink">รวมทั้งหมด</dt>
                <dd className="text-lg font-extrabold text-brand">{formatBaht(order.grandTotal)}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-3xl bg-canvas p-5 text-base">
            <h2 className="mb-2 font-bold text-ink">{isPickup ? 'รับเองที่ร้าน' : isRider ? 'ส่งด่วนไรเดอร์ถึง' : 'จัดส่งถึง'}</h2>
            <p className="font-semibold text-ink">
              {isPickup && <span className="font-normal text-muted">ผู้ติดต่อ: </span>}
              {order.shipName} · {order.shipPhone}
            </p>
            <p className="mt-1 text-secondary">
              {isPickup
                ? pickupLocation
                  ? `${pickupLocation.name} · ${pickupLocation.address}`
                  : ''
                : [order.shipAddress, order.shipSubdistrict, order.shipDistrict, order.shipProvince, order.shipPostalCode]
                    .filter(Boolean)
                    .join(' ')}
            </p>
            {order.handoverTo && (
              <p className="mt-1 text-secondary">
                ส่งมอบให้ {order.handoverTo}
                {order.handedOverAt && ` · ${formatDateTime(order.handedOverAt)}`}
              </p>
            )}
            {order.customerNote && (
              <p className="mt-2 rounded-xl bg-canvas px-3 py-2 text-base text-secondary">
                หมายเหตุ: {order.customerNote}
              </p>
            )}
          </section>
        </aside>
      </div>
      {reviewingId &&
        (() => {
          const line = order.lines.find((l) => l.id === reviewingId)
          if (!line) return null
          return (
            <ReviewForm
              orderItemId={line.id}
              productName={line.productName}
              size={line.size}
              coverImageUrl={line.coverImageUrl}
              onClose={() => setReviewingId(null)}
              // ป๊อปอัปยังเปิดอยู่ (แสดงหน้า "ส่งรีวิวแล้ว!") · อัปเดตสถานะทันทีเพื่อให้ปิดด้วยทางไหนก็รู้ว่ารีวิวแล้ว
              onSubmitted={async () => {
                setReviewThanks(true)
                setMyReviews(await fetchMyReviewsByOrderItem(order.lines.map((l) => l.id)))
              }}
            />
          )
        })()}
      {reviewingPurchaseId &&
        (() => {
          const p = order.purchases.find((x) => x.id === reviewingPurchaseId)
          if (!p) return null
          return (
            <ReviewForm
              purchaseId={p.id}
              productName={p.name}
              size={null}
              coverImageUrl={p.imageUrl}
              onClose={() => setReviewingPurchaseId(null)}
              onSubmitted={async () => {
                setReviewingPurchaseId(null)
                setReviewThanks(true)
                setGoodsReviews(await fetchMyConsumableReviews(order.purchases.map((x) => x.id)))
              }}
            />
          )
        })()}
      </div>
    </CustomerLayout>
  )
}

// รีวิวสินค้าได้เมื่อได้รับของแล้ว (ตรงกับ submit_consumable_review)
const GOODS_REVIEWABLE: OrderSummary['status'][] = ['active', 'returned', 'inspecting', 'completed']
const canReviewGoods = (p: OrderSummary['purchases'][number]) => !!p.consumableId && p.refundedQty < p.qty

// รูปและเช็กลิสต์ที่ร้านบันทึกตอนแพ็ก (ฝั่งแอดมินบอกว่า "ลูกค้าเห็นรูปนี้")
// แสดงเฉพาะช่วงที่ใช้จริง: ตอนชุดกำลังมาส่ง (เทียบตอนเปิดกล่อง) และตอนต้องส่งคืน (เช็กก่อนแพ็กกลับ)
const PACKING_VISIBLE: OrderSummary['status'][] = ['shipped', 'active']

type Packing = { photos: string[]; checklist: { name: string; checked: boolean }[]; packedAt: string }

function PackingProof({ orderId, returning }: { orderId: string; returning: boolean }) {
  // undefined = กำลังโหลด · null = ไม่มีข้อมูลตอนแพ็ก (ไม่ต้องแสดงส่วนนี้)
  const [packing, setPacking] = useState<Packing | null | undefined>(undefined)

  useEffect(() => {
    let alive = true
    fetch(`/api/orders/${orderId}/evidence`)
      .then((r) => (r.ok ? r.json() : { packing: null }))
      .then((d: { packing: Packing | null }) => alive && setPacking(d.packing ?? null))
      .catch(() => alive && setPacking(null))
    return () => {
      alive = false
    }
  }, [orderId])

  if (packing === undefined) return <div className="h-40 animate-pulse rounded-card bg-sunken" />
  if (!packing) return null
  // ตอนส่งคืน: สินค้าซื้อขาดไม่ต้องคืน จึงไม่อยู่ในรายการที่ต้องเทียบ
  const items = packing.checklist.filter((c) => c.checked && !(returning && isGoodsCheck(c.name)))
  if (packing.photos.length === 0 && items.length === 0) return null

  return (
    <section className="rounded-card border border-line bg-white p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
        <PackageIcon size={22} className="text-brand-strong" />
        ของที่ร้านแพ็กให้คุณ
      </h2>
      <p className="mt-1 text-base text-secondary">
        {returning
          ? 'ก่อนแพ็กส่งคืน เทียบกับรายการนี้ให้ครบทุกชิ้น ของที่ขาดจะถูกหักจากมัดจำ'
          : 'เปิดกล่องแล้วเทียบกับรูปและรายการนี้ได้เลย ถ้าของไม่ครบหรือชุดมีปัญหา แจ้งร้านภายในวันที่ได้รับ'}
      </p>

      {packing.photos.length > 0 && (
        <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {packing.photos.map((url, i) => (
            <a key={url} href={url} target="_blank" rel="noreferrer" className="focus-ring block overflow-hidden rounded-xl border border-line-subtle">
              <img src={url} alt={`รูปตอนแพ็ก ${i + 1}`} className="aspect-square w-full object-cover transition-transform hover:scale-105" />
            </a>
          ))}
        </div>
      )}

      {items.length > 0 && (
        <div className="mt-5">
          <h3 className="text-base font-semibold text-ink">
            ในกล่องมี <span className="tabular-nums">{items.length}</span> รายการ
          </h3>
          <ul className="mt-2 grid gap-x-6 gap-y-1.5 text-base text-secondary sm:grid-cols-2">
            {items.map((c) => (
              <li key={c.name} className="flex items-start gap-2">
                <CheckIcon size={16} weight="bold" className="mt-1 flex-shrink-0 text-success" />
                {c.name}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-4 text-sm text-muted">ร้านบันทึกไว้เมื่อ {formatDateTime(packing.packedAt)}</p>
    </section>
  )
}

// shipped = แสดงเลขพัสดุที่ร้านส่งมา / active = ให้ลูกค้ากรอกเลขพัสดุส่งคืน (ก่อนร้านจะยืนยันรับคืนได้)
function TrackingSection({
  order,
  onSaved,
  canWalkIn,
  riderReturn,
  shop,
  riderFee,
}: {
  order: OrderSummary
  onSaved: () => Promise<void>
  canWalkIn: boolean // ร้านเปิดหน้าร้าน → นำชุดมาคืนเองได้ ไม่ต้องกรอกเลขพัสดุ
  riderReturn: boolean // ที่อยู่อยู่ในพื้นที่ไรเดอร์ → เรียกไรเดอร์คืนชุดได้ (Step 53)
  shop: PickupLocation | null
  riderFee: string
}) {
  const [editing, setEditing] = useState(!order.returnTrackingNo)
  const [carrier, setCarrier] = useState(order.returnCarrier ?? RETURN_CARRIERS[0])
  const [trackingNo, setTrackingNo] = useState(order.returnTrackingNo ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // คืนทางไรเดอร์: ลูกค้าเรียกและจ่ายค่าไรเดอร์เอง แล้วกดยืนยันพร้อมลิงก์/เลขอ้างอิง
  const [returnBy, setReturnBy] = useState<'ship' | 'rider'>(
    riderReturn && order.deliveryMethod === 'rider' ? 'rider' : 'ship',
  )
  const [riderRef, setRiderRef] = useState('')

  async function saveRider() {
    const ref = riderRef.trim()
    if (ref.length < 4) return setError('กรุณาใส่ลิงก์ติดตามหรือเลขอ้างอิงจากแอปไรเดอร์')
    const supabase = createClient()
    if (!supabase) return
    setSaving(true)
    setError(null)
    const { error } = await supabase.rpc('submit_rider_return', { p_order_id: order.id, p_ref: ref })
    setSaving(false)
    if (error) return setError(translateRpcError(error.message))
    setEditing(false)
    await onSaved()
  }

  async function save() {
    const problem = trackingProblem(trackingNo)
    if (problem) return setError(problem)
    const supabase = createClient()
    if (!supabase) return
    setSaving(true)
    setError(null)
    const { error } = await supabase.rpc('submit_return_tracking', {
      p_order_id: order.id,
      p_carrier: carrier,
      p_tracking_no: normalizeTracking(trackingNo),
    })
    setSaving(false)
    if (error) return setError(translateRpcError(error.message))
    setEditing(false)
    await onSaved()
  }

  if (order.status === 'shipped' && order.deliveryMethod === 'rider') {
    const link = riderLink(order.riderRef)
    return (
      <section className="rounded-card border border-line bg-white p-6">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-ink">
          <LightningIcon size={22} className="text-brand-strong" />
          ไรเดอร์กำลังนำ{order.hasRental ? 'ชุด' : 'สินค้า'}ไปส่ง
        </h2>
        <div className="rounded-2xl bg-canvas p-4 text-base">
          <p className="text-muted">ร้านเรียกไรเดอร์{order.riderApp ? `ผ่าน ${order.riderApp}` : ''} · {riderFee}</p>
          {link ? (
            <a href={link} target="_blank" rel="noreferrer" className="mt-1 inline-block font-semibold text-brand-strong hover:underline">
              ติดตามไรเดอร์
            </a>
          ) : order.riderRef ? (
            <p className="mt-1 font-mono text-lg font-bold tracking-wide text-ink">{order.riderRef}</p>
          ) : (
            <p className="mt-1 text-muted">ร้านยังไม่ได้ใส่ลิงก์ติดตาม</p>
          )}
        </div>
        <ConfirmReceived orderId={order.id} onSaved={onSaved} purchaseOnly={!order.hasRental} />
      </section>
    )
  }

  if (order.status === 'shipped') {
    const carrierName = shipCarrierName(order.shipCarrier)
    const shipUrl = order.shipTrackingNo ? trackingUrl(carrierName, order.shipTrackingNo) : null
    return (
      <section className="rounded-card border border-line bg-white p-6">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-ink">
          <TruckIcon size={22} className="text-brand-strong" />
          {order.hasRental ? 'ชุดกำลังเดินทางไปหาคุณ' : 'สินค้ากำลังเดินทางไปหาคุณ'}
        </h2>
        <div className="rounded-2xl bg-canvas p-4 text-base">
          <p className="text-muted">ร้านส่ง{order.hasRental ? 'ชุด' : 'สินค้า'}ให้คุณด้วย {carrierName}</p>
          {order.shipTrackingNo ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
              <p className="font-mono text-lg font-bold tracking-wide text-ink">{order.shipTrackingNo}</p>
              {shipUrl && (
                <a href={shipUrl} target="_blank" rel="noreferrer" className="font-semibold text-brand-strong hover:underline">
                  ติดตามพัสดุ
                </a>
              )}
            </div>
          ) : (
            <p className="mt-1 text-muted">ร้านยังไม่ได้ระบุเลขพัสดุ</p>
          )}
        </div>
        <ConfirmReceived orderId={order.id} onSaved={onSaved} purchaseOnly={!order.hasRental} />
      </section>
    )
  }

  const returnUrl = order.returnTrackingNo ? trackingUrl(order.returnCarrier, order.returnTrackingNo) : null

  return (
    <section className="rounded-card border border-line bg-white p-6">
      <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-ink">
        <ArrowUUpLeftIcon size={22} className="text-brand-strong" />
        ส่งชุดคืน
      </h2>

      {editing && riderReturn && (
        <div role="radiogroup" aria-label="วิธีส่งคืน" className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-line bg-white p-1">
          {(
            [
              ['rider', 'เรียกไรเดอร์'],
              ['ship', 'ส่งทางขนส่ง'],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={returnBy === m}
              onClick={() => {
                setReturnBy(m)
                setError(null)
              }}
              className={`focus-ring rounded-lg py-2 text-base transition ${
                returnBy === m ? 'bg-brand-soft font-bold text-ink' : 'font-semibold text-ink hover:bg-sunken'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {editing && riderReturn && returnBy === 'rider' ? (
        <div className="space-y-3">
          <p className="text-base text-muted">
            เรียกไรเดอร์ในแอป (Grab, Lalamove ฯลฯ) มาส่งชุดคืนที่ร้าน ค่าไรเดอร์คุณจ่ายเอง
            แล้ววางลิงก์ติดตามหรือเลขงานที่นี่ ระบบหยุดนับวันคืนช้าตั้งแต่ตอนที่คุณกดยืนยัน
          </p>
          {shop && (
            <p className="rounded-xl bg-canvas px-4 py-2.5 text-base text-ink">
              ส่งถึง <b>{shop.name}</b> · {shop.address}
              {shop.phone && ` · โทร ${shop.phone}`}
            </p>
          )}
          <input
            value={riderRef}
            onChange={(e) => setRiderRef(e.target.value)}
            placeholder="ลิงก์ติดตาม หรือเลขงานในแอปไรเดอร์"
            aria-label="ลิงก์ติดตามหรือเลขงานไรเดอร์"
            className={trackingInputClass}
          />
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-base text-red-600">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={saveRider}
            disabled={saving}
            className="lift focus-ring rounded-full border border-line bg-brand px-6 py-2.5 text-base font-bold text-white active:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? 'กำลังบันทึก...' : 'ยืนยันว่าเรียกไรเดอร์คืนชุดแล้ว'}
          </button>
        </div>
      ) : editing ? (
        <div className="space-y-3">
          <p className="text-base text-muted">
            ส่งชุดคืนแล้วกรอกเลขพัสดุที่นี่ ร้านจะยืนยันรับชุดคืนได้หลังคุณกรอกเลขพัสดุแล้วเท่านั้น
            {canWalkIn && ' · หรือนำชุดมาคืนที่ร้านภายในวันคืน ไม่ต้องกรอกอะไร'}
          </p>
          <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
            {/* ซ่อนลูกศรของเบราว์เซอร์ (ชิดขอบเกินไป) แล้ววางลูกศรเองห่างขอบ 16px แบบเดียวกับหน้าสำรวจชุด */}
            <div className="relative flex items-center">
              <select
                value={carrier}
                onChange={(e) => setCarrier(e.target.value)}
                aria-label="บริษัทขนส่ง"
                className={`${trackingInputClass} cursor-pointer appearance-none pr-10`}
              >
                {RETURN_CARRIERS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <CaretDownIcon
                size={16}
                weight="bold"
                aria-hidden
                className="pointer-events-none absolute right-4 text-secondary"
              />
            </div>
            <input
              value={trackingNo}
              onChange={(e) => setTrackingNo(e.target.value)}
              placeholder="เช่น EF123456789TH"
              aria-label="เลขพัสดุ"
              autoCapitalize="characters"
              className={`${trackingInputClass} font-mono uppercase`}
            />
          </div>
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-base text-red-600">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="lift focus-ring rounded-full border border-line bg-brand px-6 py-2.5 text-base font-bold text-white active:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-40"
            >
              {saving ? 'กำลังบันทึก...' : 'แจ้งเลขพัสดุส่งคืน'}
            </button>
            {order.returnTrackingNo && (
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="text-base font-medium text-muted hover:text-ink"
              >
                ยกเลิก
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-brand-tint p-4 text-base">
          <div className="min-w-0 flex-1">
            <p className="text-muted">{returnCarrierName(order.returnCarrier)}</p>
            <p className="break-all font-mono text-lg font-bold tracking-wide text-ink">{order.returnTrackingNo}</p>
            {order.returnSubmittedAt && (
              <p className="text-muted">แจ้งเมื่อ {formatDateTime(order.returnSubmittedAt)}</p>
            )}
          </div>
          {returnUrl && (
            <a href={returnUrl} target="_blank" rel="noreferrer" className="font-semibold text-brand-strong hover:underline">
              ติดตามพัสดุ
            </a>
          )}
          <button type="button" onClick={() => setEditing(true)} className="font-semibold text-ink hover:underline">
            แก้ไข
          </button>
        </div>
      )}
    </section>
  )
}

// ลูกค้ากดยืนยันว่าได้รับชุด (ถ้าไม่กด ระบบเปลี่ยนให้เองเมื่อถึงวันใช้งาน)
// ซื้ออย่างเดียว: กดแล้วออเดอร์จบทันที (trigger Step 44) · ไม่กด ระบบปิดให้เองหลังส่ง 7 วัน
function ConfirmReceived({
  orderId,
  onSaved,
  purchaseOnly,
}: {
  orderId: string
  onSaved: () => Promise<void>
  purchaseOnly: boolean
}) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirmIt() {
    const supabase = createClient()
    if (!supabase) return
    setSaving(true)
    setError(null)
    const { error } = await supabase.rpc('confirm_received', { p_order_id: orderId })
    setSaving(false)
    if (error) return setError(translateRpcError(error.message))
    await onSaved()
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={confirmIt}
        disabled={saving}
        className="lift focus-ring rounded-full border border-line bg-brand px-6 py-2.5 text-base font-bold text-white active:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-40"
      >
        {saving ? 'กำลังบันทึก...' : purchaseOnly ? 'ได้รับสินค้าแล้ว' : 'ได้รับชุดแล้ว'}
      </button>
      <p className="text-base text-muted">
        {purchaseOnly
          ? 'เปิดกล่องเช็กของให้ครบ ถ้าชำรุดหรือส่งผิดให้ทักร้านพร้อมรูปภายใน 7 วัน'
          : 'เปิดกล่องเช็กของให้ครบ ถ้าไม่ครบหรือเสียหายให้ทักร้านภายใน 24 ชม.'}
      </p>
      {error && (
        <p role="alert" className="w-full rounded-xl bg-red-50 px-4 py-2.5 text-base text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}

// ช่องกรอก design v2: เส้น 1px มุม 10px · focus เส้นม่วงเข้ม + วงม่วงโปร่ง 3px (แบบเดียวกับหน้าชำระเงิน)
const trackingInputClass =
  'w-full rounded-control border border-line bg-white px-4 py-2.5 text-base text-ink outline-none transition placeholder:text-muted focus:border-brand-strong focus:ring-[3px] focus:ring-brand/25'

function DateChip({ label, date, highlight = false }: { label: string; date: string; highlight?: boolean }) {
  return (
    <div className={`rounded-lg px-2 py-1.5 ${highlight ? 'bg-selected text-on-selected' : 'bg-sunken text-ink'}`}>
      <p className={highlight ? 'text-on-selected' : 'text-muted'}>{label}</p>
      <p className="font-bold">{formatThaiDateWithWeekday(date)}</p>
    </div>
  )
}

function PriceRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-secondary">{label}</dt>
      <dd className="font-medium text-ink">{formatBaht(value)}</dd>
    </div>
  )
}

// นับถอยหลังเวลาชำระ (payment_expires_at · Step 16) อ่านเส้นตายแยกเอง ไม่ต้องแก้ fetchOrder
// ชุดถูกกันไว้ให้ระหว่างนี้ เลยเวลาแล้ว pg_cron จะเปลี่ยนเป็น expired และปลดล็อกชุด
function Countdown({
  orderId,
  label,
  onExpire,
}: {
  orderId: string
  label: string
  onExpire: () => void
}) {
  const [deadline, setDeadline] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const supabase = createClient()
    if (!supabase) return
    supabase
      .from('orders')
      .select('payment_expires_at')
      .eq('id', orderId)
      .maybeSingle()
      .then(({ data }) => {
        const at = (data as { payment_expires_at: string | null } | null)?.payment_expires_at
        if (at) setDeadline(new Date(at).getTime())
      })
  }, [orderId])

  useEffect(() => {
    if (deadline === null) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [deadline])

  const left = deadline === null ? null : Math.max(0, deadline - now)
  const expired = left === 0

  useEffect(() => {
    if (expired) onExpire()
  }, [expired, onExpire])

  if (left === null) return null

  // เวลาชำระยาวได้ถึง 24 ชม. → เกินชั่วโมงแสดง ชม.:นาที:วินาที
  const hh = Math.floor(left / 3_600_000)
  const mm = String(Math.floor((left % 3_600_000) / 60000)).padStart(2, '0')
  const ss = String(Math.floor((left % 60000) / 1000)).padStart(2, '0')

  return (
    <div
      role="timer"
      aria-live="off"
      className={`flex items-center gap-2 rounded-full border px-4 py-1.5 text-base font-semibold ${
        expired
          ? 'border-danger/30 bg-danger-subtle text-danger'
          : left < 5 * 60000
            ? 'border-warning/30 bg-warning-subtle text-ink'
            : 'border-line-subtle bg-canvas text-ink'
      }`}
    >
      <HourglassIcon size={18} />
      {expired ? 'หมดเวลาแล้ว' : (
        <span>
          {label} <span className="font-mono tabular-nums">{hh > 0 ? `${hh}:${mm}:${ss}` : `${mm}:${ss}`}</span>
        </span>
      )}
    </div>
  )
}

// QR พร้อมเพย์ฝังยอด — เซิร์ฟเวอร์สร้างจากยอดในฐานข้อมูล (/api/orders/[id]/promptpay)
// amount ใช้แสดงผลระหว่างโหลด และเป็น dep ให้ดึง QR ใหม่ถ้ายอดออเดอร์เปลี่ยน
function PaymentQr({ orderId, amount }: { orderId: string; amount: number }) {
  const [qr, setQr] = useState<{ payload: string; amount: number; accountName: string | null } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    fetch(`/api/orders/${orderId}/promptpay`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j) => {
        if (!alive) return
        setQr(j)
        setFailed(false)
      })
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [orderId, amount])

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="flex h-[184px] w-[184px] flex-shrink-0 items-center justify-center rounded-card border border-line bg-white p-3">
        {qr ? (
          <QRCodeSVG value={qr.payload} size={160} marginSize={0} fgColor="#181818" aria-label="QR พร้อมเพย์" />
        ) : (
          <p className="px-2 text-center text-sm text-muted">
            {failed ? 'ยังแสดง QR ไม่ได้ กรุณาติดต่อร้านทาง LINE' : 'กำลังสร้าง QR…'}
          </p>
        )}
      </div>
      <div className="w-full flex-1 space-y-2 text-base">
        <p className="text-muted">ยอดที่ต้องชำระ</p>
        <p className="text-3xl font-extrabold text-brand">{formatBaht(qr?.amount ?? amount)}</p>
        <p className="text-secondary">
          ชื่อบัญชี: <span className="font-semibold text-ink">{qr?.accountName ?? 'CosMate'}</span>
        </p>
        <p className="text-sm text-muted">สแกนด้วยแอปธนาคาร ยอดจะขึ้นให้อัตโนมัติ</p>
      </div>
    </div>
  )
}