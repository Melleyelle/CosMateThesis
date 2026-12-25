'use client'

// หน้าสินค้าสิ้นเปลือง (Step 44) · โครงและหน้าตาเดียวกับหน้ารายละเอียดชุดเช่า (app/costumes/[id]/page.tsx)
// รูปซ้าย (ติดจอ) · ขวา: ป้าย → ชื่อ → คะแนน → ราคา → รายละเอียด → จำนวน → การ์ดสรุปยอด + ปุ่ม · รีวิวเต็มความกว้างด้านล่าง
// ตะกร้าสินค้าแยกจากชุดเช่า (ไม่มีวันที่) · นโยบายคืนสินค้าตาม docs/consumables-plan.md

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  MinusIcon,
  PackageIcon,
  PlusIcon,
  ShoppingCartSimpleIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react'
import CustomerLayout from '@/app/components/customer/CustomerLayout'
import ProductGallery from '@/app/components/customer/ProductGallery'
import ReviewsSection from '@/app/components/customer/ReviewsSection'
import EmptyState from '@/app/components/EmptyState'
import { StarDisplay } from '@/app/components/customer/StarRating'
import { fetchShopItemsByIds, fetchShopReviews, type ShopItem, type ShopReview } from '@/utils/customer/shop'
import { MAX_QTY_PER_LINE, addGoods, useGoodsCart } from '@/utils/customer/goodsCart'
import { loginHref } from '@/utils/customer/authUser'
import { formatBaht } from '@/utils/dateUtils'

const LOW_STOCK = 5

function PriceRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-secondary">{label}</dt>
      <dd className="font-medium text-ink">{value}</dd>
    </div>
  )
}

export default function ShopItemPage() {
  const params = useParams()
  const router = useRouter()
  const id = String(params.id)
  const { lines } = useGoodsCart()

  const [item, setItem] = useState<ShopItem | null>(null)
  const [reviews, setReviews] = useState<ShopReview[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [qty, setQty] = useState(1)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([fetchShopItemsByIds([id]), fetchShopReviews(id)]).then(([res, revs]) => {
      if (cancelled) return
      setItem(res.data[0] ?? null)
      setError(res.error)
      setReviews(revs)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [id])

  if (loading) {
    return (
      <CustomerLayout>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-12">
          <div className="aspect-square animate-pulse rounded-3xl bg-sunken" />
          <div className="space-y-4">
            <div className="h-6 w-24 animate-pulse rounded-full bg-sunken" />
            <div className="h-9 w-2/3 animate-pulse rounded bg-sunken" />
            <div className="h-7 w-1/4 animate-pulse rounded bg-sunken" />
          </div>
        </div>
      </CustomerLayout>
    )
  }

  if (!item) {
    return (
      <CustomerLayout>
        <EmptyState
          title={error ?? 'ไม่พบสินค้านี้'}
          description="สินค้าอาจหมดการขายแล้ว ลองดูสินค้าอื่นในร้าน"
          action={
            <Link
              href="/shop"
              className="lift focus-ring inline-flex h-11 items-center rounded-full border-[1.5px] border-ink bg-surface px-5 font-semibold text-ink active:bg-sunken"
            >
              กลับไปหน้าสินค้า
            </Link>
          }
        />
      </CustomerLayout>
    )
  }

  const images = item.imageUrls
  const inCart = lines.find((l) => l.consumableId === item.id)?.qty ?? 0
  const maxAdd = Math.max(0, Math.min(MAX_QTY_PER_LINE, item.stockQty) - inCart)
  const soldOut = item.stockQty === 0
  const chosenQty = maxAdd === 0 ? 0 : Math.min(Math.max(1, qty), maxAdd)
  const avg = reviews.length > 0 ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0


  // คืน true ถ้าใส่ตะกร้าได้ (ใช้ต่อกับปุ่ม "ซื้อเลย")
  function add(): boolean {
    if (!item || chosenQty === 0) return false
    const result = addGoods(item.id, chosenQty, item.stockQty)
    if (result === 'login') {
      router.push(loginHref(window.location.pathname))
      return false
    }
    if (result === 'full') {
      setMessage({ ok: false, text: 'ใส่ตะกร้าเพิ่มไม่ได้แล้ว ครบจำนวนที่มีหรือครบ 10 ชิ้นต่อสินค้า' })
      return false
    }
    setQty(1)
    setMessage({ ok: true, text: result === 'capped' ? 'ใส่ตะกร้าได้เท่าที่มีของ' : `เพิ่มลงตะกร้าแล้ว ${chosenQty} ชิ้น` })
    return true
  }

  function handleBuyNow() {
    // มีในตะกร้าครบแล้ว ก็ไปตะกร้าได้เลย
    if (maxAdd === 0 && inCart > 0) return router.push('/cart')
    if (add()) router.push('/cart')
  }

  const stepButton =
    // v4 stepper: ปุ่ม .opt 44px มุม 12px · ปิดใช้ = พื้น sunken ไม่มี hover
    'opt flex h-11 w-11 items-center justify-center rounded-xl text-ink'

  return (
    <CustomerLayout>
      {/* design v4 (design-system-v4.md): เส้น 1px · เงาแข็ง = ชี้อยู่ กดได้ (.lift/.opt) · เลือกแล้ว = พื้น selected + ✓ */}
      <div className="theme-v2 text-ink">
        <Link
          href="/shop"
          className="focus-ring mb-4 inline-flex min-h-11 items-center gap-1 rounded-sm text-base font-medium text-muted transition-colors hover:text-ink"
        >
          <ArrowLeftIcon size={16} />
          กลับไปหน้าสินค้า
        </Link>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-12">
          {/* ------------- รูป: จอใหญ่ติดหน้าจอไว้ขณะเลื่อนอ่านข้อมูลด้านขวา ------------- */}
          {/* min-w-0: แถบรูปย่อเลื่อนแนวนอนไม่ดันคอลัมน์ให้กว้างกว่าจอมือถือ */}
          <div className="min-w-0 lg:sticky lg:top-28 lg:self-start">
            <ProductGallery
              images={images}
              alt={item.name}
              shape="square"
              dimmed={soldOut}
              placeholder={<PackageIcon size={64} />}
              badge={
                soldOut && (
                  <span className="rounded-full border border-ink bg-surface px-3 py-1 text-sm font-bold text-danger">สินค้าหมด</span>
                )
              }
            />
          </div>

          {/* ---------- ข้อมูล: รู้จักสินค้า → รายละเอียด → จำนวน → สรุปยอด ---------- */}
          <div className="min-w-0">
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-brand-tint px-3 py-1 text-sm font-semibold text-ink">ซื้อขาด ไม่ต้องคืน</span>
              {item.category && (
                <span className="rounded-full bg-sunken px-3 py-1 text-sm font-semibold text-ink">{item.category}</span>
              )}
            </div>

            <h1 className="mt-4 text-3xl font-extrabold leading-tight text-ink">{item.name}</h1>
            {reviews.length > 0 && (
              <a href="#reviews" className="mt-2 inline-flex items-center gap-2 text-base text-ink">
                <StarDisplay value={avg} size={16} />
                <span className="font-semibold">{avg.toFixed(1)}</span>
                <span className="text-muted underline">{reviews.length} รีวิว</span>
              </a>
            )}
            <p className="mt-3 text-2xl font-bold tabular-nums text-brand">{formatBaht(item.price)}</p>

            {item.description && (
              <section className="mt-6 rounded-card bg-canvas p-4">
                <h2 className="mb-2 text-base font-bold text-ink">รายละเอียดสินค้า</h2>
                <p className="whitespace-pre-line text-base text-secondary">{item.description}</p>
              </section>
            )}

            {/* จำนวน */}
            <section className="mt-6">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <p className="text-[17px] font-bold text-ink">เลือกจำนวน</p>
                <p className="text-sm">
                  {soldOut ? (
                    <span className="font-semibold text-danger">สินค้าหมด</span>
                  ) : item.stockQty <= LOW_STOCK ? (
                    <span className="font-semibold text-warning">เหลือ {item.stockQty} ชิ้น</span>
                  ) : null}
                  {inCart > 0 && (
                    <span className="text-muted">
                      {soldOut || item.stockQty <= LOW_STOCK ? ' · ' : ''}ในตะกร้าแล้ว {inCart} ชิ้น
                    </span>
                  )}
                </p>
              </div>
              {soldOut ? (
                <p className="text-base text-muted">สินค้าหมดชั่วคราว ร้านจะเติมของเร็ว ๆ นี้</p>
              ) : (
                <div className="flex items-center gap-3" role="group" aria-label="จำนวน">
                  <button
                    type="button"
                    onClick={() => setQty(chosenQty - 1)}
                    disabled={chosenQty <= 1}
                    className={stepButton}
                    aria-label="ลดจำนวน"
                  >
                    <MinusIcon size={20} weight="bold" aria-hidden />
                  </button>
                  <span className="min-w-[72px] text-center text-[22px] font-extrabold tabular-nums text-ink" aria-live="polite">
                    {chosenQty}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQty(chosenQty + 1)}
                    disabled={chosenQty >= maxAdd}
                    className={stepButton}
                    aria-label="เพิ่มจำนวน"
                  >
                    <PlusIcon size={20} weight="bold" aria-hidden />
                  </button>
                  {maxAdd === 0 && <span className="text-sm text-muted">ในตะกร้ามีครบจำนวนที่สั่งได้แล้ว</span>}
                </div>
              )}
            </section>

            {/* สรุปยอด + ปุ่ม */}
            <section className="mt-6 rounded-[16px] border border-line bg-surface p-5">
              <dl className="space-y-1.5 text-base">
                <PriceRow label={`ราคาสินค้า ${chosenQty || 1} ชิ้น × ${formatBaht(item.price)}`} value={formatBaht(item.price * (chosenQty || 1))} />
                <PriceRow label="ค่าจัดส่ง" value="คิดตอนชำระเงิน" />
                <div className="flex items-center justify-between border-t border-dashed border-line-subtle pt-2">
                  <dt className="font-bold text-ink">ราคาสินค้ารวม</dt>
                  {/* 20px < 24px → brand-strong ให้ผ่าน 4.5:1 */}
                  <dd className="text-xl font-extrabold tabular-nums text-brand-strong">{formatBaht(item.price * (chosenQty || 1))}</dd>
                </div>
              </dl>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={add}
                  disabled={chosenQty === 0}
                  className="lift focus-ring flex min-h-12 items-center justify-center gap-2 rounded-full border-[1.5px] border-ink bg-surface py-3 text-base font-bold text-ink active:bg-sunken disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ShoppingCartSimpleIcon size={18} weight="bold" />
                  เพิ่มลงตะกร้า
                </button>
                <button
                  type="button"
                  onClick={handleBuyNow}
                  disabled={soldOut || (chosenQty === 0 && inCart === 0)}
                  // ตัวขาว 16px บนม่วง → brand-strong (ปุ่มครึ่งจอบนมือถือใส่ 19px ไม่พอดี)
                  className="lift lift-cta focus-ring min-h-12 rounded-full border-[1.5px] border-ink bg-brand-strong py-3 text-base font-bold text-on-brand disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {soldOut ? 'สินค้าหมด' : 'ซื้อเลย'}
                </button>
              </div>

              {message && (
                <p
                  role={message.ok ? 'status' : 'alert'}
                  className={`mt-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-base ${
                    message.ok ? 'text-success' : 'text-danger'
                  }`}
                >
                  {message.ok ? <CheckCircleIcon size={18} weight="fill" /> : <WarningCircleIcon size={18} weight="fill" />}
                  {message.text}
                  {message.ok && (
                    <Link href="/cart" className="font-semibold text-ink underline underline-offset-2">
                      ดูตะกร้า
                    </Link>
                  )}
                </p>
              )}

              <p className="mt-2 text-center text-base text-muted">
                ไม่มีมัดจำ · สั่งพร้อมชุดเช่าในออเดอร์เดียวกัน ไม่เสียค่าส่งเพิ่ม
              </p>
            </section>

            {/* การคืนสินค้า */}
            <section className="mt-6 rounded-card bg-canvas p-4">
              <h2 className="mb-2 text-base font-bold text-ink">การยกเลิกและคืนสินค้า</h2>
              <ul className="list-disc space-y-1 pl-5 text-base text-secondary">
                <li>ยกเลิกก่อนร้านจัดส่ง ได้เงินค่าสินค้าคืนเต็มจำนวน</li>
                <li>ได้รับของผิด เสียหาย หรือไม่ครบ แจ้งร้านพร้อมรูปภายใน 7 วันหลังได้รับ ร้านคืนเงินหรือส่งชิ้นใหม่ และออกค่าส่งเอง</li>
                <li>เปลี่ยนใจ คืนได้ภายใน 7 วันถ้ายังไม่แกะซีล ลูกค้าออกค่าส่งคืน</li>
              </ul>
              <Link href="/how-it-works#goods-return" className="focus-ring mt-2 inline-block rounded-sm text-base font-semibold text-brand-strong underline-offset-2 hover:underline">
                อ่านนโยบายคืนสินค้าทั้งหมด
              </Link>
            </section>
          </div>
        </div>

        {/* รีวิวแยกเป็น section เต็มความกว้าง ใช้ ReviewsSection ตัวเดียวกับหน้าชุดเช่า */}
        <ReviewsSection title="รีวิวจากผู้ซื้อ" reviews={reviews} emptyText="ยังไม่มีรีวิวสินค้านี้" />
      </div>
    </CustomerLayout>
  )
}
