'use client'
/* eslint-disable @next/next/no-img-element */

// หน้าสินค้าสิ้นเปลือง (Step 44) · โครงและหน้าตาเดียวกับหน้ารายละเอียดชุดเช่า (app/costumes/[id]/page.tsx)
// รูปซ้าย (ติดจอ) · ขวา: ป้าย → ชื่อ → คะแนน → ราคา → รายละเอียด → จำนวน → การ์ดสรุปยอด + ปุ่ม · รีวิวเต็มความกว้างด้านล่าง
// ตะกร้าสินค้าแยกจากชุดเช่า (ไม่มีวันที่) · นโยบายคืนสินค้าตาม docs/consumables-plan.md

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import {
  ArrowLeftIcon,
  CaretLeftIcon,
  CaretRightIcon,
  ChatCircleDotsIcon,
  CheckCircleIcon,
  MinusIcon,
  PackageIcon,
  PlusIcon,
  ShoppingCartSimpleIcon,
  StarIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react'
import CustomerLayout from '@/app/components/customer/CustomerLayout'
import EmptyState from '@/app/components/EmptyState'
import { StarDisplay } from '@/app/components/customer/StarRating'
import { fetchShopItemsByIds, fetchShopReviews, type ShopItem, type ShopReview } from '@/utils/customer/shop'
import { MAX_QTY_PER_LINE, addGoods, useGoodsCart } from '@/utils/customer/goodsCart'
import { loginHref } from '@/utils/customer/authUser'
import { formatBaht, formatDateTime } from '@/utils/dateUtils'

const LOW_STOCK = 5

function PriceRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-[#263544]/70">{label}</dt>
      <dd className="font-medium text-[#263544]">{value}</dd>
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
  const [activeImage, setActiveImage] = useState(0)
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
        <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-12">
          <div className="aspect-[3/4] animate-pulse rounded-3xl bg-[#F7F7F8]" />
          <div className="space-y-4">
            <div className="h-6 w-24 animate-pulse rounded-full bg-[#F7F7F8]" />
            <div className="h-9 w-2/3 animate-pulse rounded bg-[#F7F7F8]" />
            <div className="h-7 w-1/4 animate-pulse rounded bg-[#F7F7F8]" />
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
              className="inline-flex h-11 items-center rounded-full border border-[#263544] bg-white px-5 font-semibold text-[#263544]"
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

  function stepImage(dir: 1 | -1) {
    setActiveImage((i) => (i + dir + images.length) % images.length)
  }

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
    'lift focus-ring flex h-11 w-11 items-center justify-center rounded-full border border-line bg-white text-ink disabled:pointer-events-none disabled:opacity-40'

  return (
    <CustomerLayout>
      {/* design v2 (design-system.md): เส้น 1px · เงาแข็งเฉพาะตอน hover (.lift) · สถานะที่เลือกพื้น brand-soft */}
      <div className="theme-v2">
        <Link
          href="/shop"
          className="mb-4 inline-flex items-center gap-1 text-base font-medium text-[#263544]/60 hover:text-[#263544]"
        >
          <ArrowLeftIcon size={16} />
          กลับไปหน้าสินค้า
        </Link>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-12">
          {/* ------------- รูป: จอใหญ่ติดหน้าจอไว้ขณะเลื่อนอ่านข้อมูลด้านขวา ------------- */}
          <div className="lg:sticky lg:top-28 lg:self-start">
            <div className="flex flex-col-reverse gap-3 lg:flex-row">
              {images.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-1 lg:max-h-[calc(100vh-9rem)] lg:flex-col lg:overflow-y-auto lg:overflow-x-visible lg:pb-0">
                  {images.map((url, i) => (
                    <button
                      key={url + i}
                      type="button"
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
              <div className="relative aspect-[3/4] w-full overflow-hidden rounded-3xl border border-line bg-[#FDE3EE] lg:max-h-[calc(100vh-9rem)]">
                {images.length > 0 ? (
                  <>
                    <img
                      src={images[activeImage] ?? images[0]}
                      alt={item.name}
                      className={`h-full w-full object-cover ${soldOut ? 'opacity-60' : ''}`}
                    />
                    {images.length > 1 && (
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
                          {activeImage + 1} / {images.length}
                        </span>
                      </>
                    )}
                  </>
                ) : (
                  <div className="flex h-full items-center justify-center text-[#E5457F]/40">
                    <PackageIcon size={64} />
                  </div>
                )}
                {soldOut && (
                  <span className="absolute left-3 top-3 rounded-full bg-white px-3 py-1 text-sm font-bold text-[#B42318] shadow-md">
                    สินค้าหมด
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* ---------- ข้อมูล: รู้จักสินค้า → รายละเอียด → จำนวน → สรุปยอด ---------- */}
          <div className="min-w-0">
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-[#FDE3EE] px-3 py-1 text-sm font-semibold text-[#B8285D]">ซื้อขาด ไม่ต้องคืน</span>
              {item.category && (
                <span className="rounded-full bg-[#FFF3B0] px-3 py-1 text-sm font-semibold text-[#7A5A00]">{item.category}</span>
              )}
              {item.hygiene && (
                <span className="rounded-full bg-[#EDE6FA] px-3 py-1 text-sm font-semibold text-[#5B3FA8]">แกะแล้วคืนไม่ได้</span>
              )}
            </div>

            <h1 className="mt-4 text-3xl font-extrabold leading-tight text-[#263544]">{item.name}</h1>
            {reviews.length > 0 && (
              <a href="#reviews" className="mt-2 inline-flex items-center gap-2 text-base text-[#263544]">
                <StarDisplay value={avg} size={16} />
                <span className="font-semibold">{avg.toFixed(1)}</span>
                <span className="text-[#263544]/60 underline">{reviews.length} รีวิว</span>
              </a>
            )}
            <p className="mt-3 text-2xl font-bold text-brand">{formatBaht(item.price)}</p>

            {item.description && (
              <section className="mt-6 rounded-2xl bg-[#F7F7F8] p-4">
                <h2 className="mb-2 text-base font-bold text-[#263544]">รายละเอียดสินค้า</h2>
                <p className="whitespace-pre-line text-base text-[#263544]/80">{item.description}</p>
              </section>
            )}

            {/* จำนวน */}
            <section className="mt-6">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <p className="text-base font-semibold text-[#263544]">เลือกจำนวน</p>
                <p className="text-sm">
                  {soldOut ? (
                    <span className="font-semibold text-[#B42318]">สินค้าหมด</span>
                  ) : item.stockQty <= LOW_STOCK ? (
                    <span className="font-semibold text-[#8A5100]">เหลือ {item.stockQty} ชิ้น</span>
                  ) : (
                    <span className="text-[#263544]/60">มีสินค้าพร้อมส่ง</span>
                  )}
                  {inCart > 0 && <span className="text-[#263544]/60"> · ในตะกร้าแล้ว {inCart} ชิ้น</span>}
                </p>
              </div>
              {soldOut ? (
                <p className="text-base text-[#263544]/50">สินค้าหมดชั่วคราว ร้านจะเติมของเร็ว ๆ นี้</p>
              ) : (
                <div className="flex items-center gap-3" role="group" aria-label="จำนวน">
                  <button
                    type="button"
                    onClick={() => setQty(chosenQty - 1)}
                    disabled={chosenQty <= 1}
                    className={stepButton}
                    aria-label="ลดจำนวน"
                  >
                    <MinusIcon size={16} weight="bold" />
                  </button>
                  <span className="min-w-10 text-center text-xl font-bold tabular-nums text-[#263544]" aria-live="polite">
                    {chosenQty}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQty(chosenQty + 1)}
                    disabled={chosenQty >= maxAdd}
                    className={stepButton}
                    aria-label="เพิ่มจำนวน"
                  >
                    <PlusIcon size={16} weight="bold" />
                  </button>
                  {maxAdd === 0 && <span className="text-sm text-[#263544]/60">ในตะกร้ามีครบจำนวนที่สั่งได้แล้ว</span>}
                </div>
              )}
            </section>

            {/* สรุปยอด + ปุ่ม */}
            <section className="mt-6 rounded-card border border-line bg-white p-5">
              {item.hygiene && (
                <div role="note" className="mb-4 rounded-xl bg-[#FFF3B0] px-4 py-3 text-base text-[#263544]">
                  <p className="font-semibold">สินค้านี้แกะแล้วคืนไม่ได้</p>
                  <p className="mt-0.5 text-[#263544]/75">
                    เป็นของใช้ส่วนตัว ถ้าได้รับของผิด เสียหาย หรือไม่ครบ ร้านยังรับคืนตามปกติ
                  </p>
                </div>
              )}

              <dl className="space-y-1.5 text-base">
                <PriceRow label={`ราคาสินค้า ${chosenQty || 1} ชิ้น × ${formatBaht(item.price)}`} value={formatBaht(item.price * (chosenQty || 1))} />
                <PriceRow label="ค่าจัดส่ง" value="คิดตอนชำระเงิน" />
                <div className="flex items-center justify-between border-t border-dashed border-line-subtle pt-2">
                  <dt className="font-bold text-[#263544]">ราคาสินค้ารวม</dt>
                  <dd className="text-xl font-extrabold text-brand">{formatBaht(item.price * (chosenQty || 1))}</dd>
                </div>
              </dl>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={add}
                  disabled={chosenQty === 0}
                  className="lift focus-ring flex items-center justify-center gap-2 rounded-full border border-line bg-white py-3 text-base font-bold text-ink disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ShoppingCartSimpleIcon size={18} weight="bold" />
                  เพิ่มลงตะกร้า
                </button>
                <button
                  type="button"
                  onClick={handleBuyNow}
                  disabled={soldOut || (chosenQty === 0 && inCart === 0)}
                  className="lift focus-ring rounded-full border border-line bg-brand py-3 text-base font-bold text-white active:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {soldOut ? 'สินค้าหมด' : 'ซื้อเลย'}
                </button>
              </div>

              {message && (
                <p
                  role={message.ok ? 'status' : 'alert'}
                  className={`mt-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-base ${
                    message.ok ? 'text-[#1A6B43]' : 'text-[#B42318]'
                  }`}
                >
                  {message.ok ? <CheckCircleIcon size={18} weight="fill" /> : <WarningCircleIcon size={18} weight="fill" />}
                  {message.text}
                  {message.ok && (
                    <Link href="/cart" className="font-semibold text-[#263544] underline underline-offset-2">
                      ดูตะกร้า
                    </Link>
                  )}
                </p>
              )}

              <p className="mt-2 text-center text-base text-[#263544]/50">
                ไม่มีมัดจำ · สั่งพร้อมชุดเช่าในออเดอร์เดียวกัน ไม่เสียค่าส่งเพิ่ม
              </p>
            </section>

            {/* การคืนสินค้า */}
            <section className="mt-6 rounded-2xl bg-[#F7F7F8] p-4">
              <h2 className="mb-2 text-base font-bold text-[#263544]">การยกเลิกและคืนสินค้า</h2>
              <ul className="list-disc space-y-1 pl-5 text-base text-[#263544]/80">
                <li>ยกเลิกก่อนร้านจัดส่ง ได้เงินค่าสินค้าคืนเต็มจำนวน</li>
                <li>ได้รับของผิด เสียหาย หรือไม่ครบ แจ้งร้านพร้อมรูปภายใน 7 วันหลังได้รับ ร้านคืนเงินหรือส่งชิ้นใหม่ และออกค่าส่งเอง</li>
                <li>
                  เปลี่ยนใจ คืนได้ภายใน 7 วันถ้ายังไม่แกะซีล ลูกค้าออกค่าส่งคืน
                  {item.hygiene && ' · สินค้านี้แกะแล้วคืนไม่ได้'}
                </li>
              </ul>
              <Link href="/how-it-works#goods-return" className="mt-2 inline-block text-base font-semibold text-brand hover:underline">
                อ่านนโยบายคืนสินค้าทั้งหมด
              </Link>
            </section>
          </div>
        </div>

        {/* รีวิวแยกเป็น section เต็มความกว้าง แบบเดียวกับ ProductReviews ของหน้าชุดเช่า */}
        <section id="reviews" className="mt-12 scroll-mt-24 border-t border-line pt-8">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-h2 font-bold text-ink">รีวิวจากผู้ซื้อ</h2>
              <p className="mt-1 text-body-sm text-secondary">
                {reviews.length > 0 ? `${reviews.length} รีวิว` : 'ความคิดเห็นจากผู้ที่เคยซื้อสินค้านี้'}
              </p>
            </div>
            {reviews.length > 0 && (
              <div className="flex items-center gap-1.5 text-body font-semibold text-ink">
                <StarIcon size={18} weight="fill" className="text-[#E5A900]" />
                {avg.toFixed(1)} / 5
              </div>
            )}
          </div>

          {reviews.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <ChatCircleDotsIcon size={28} className="mx-auto text-muted" />
              <p className="mt-2 text-body text-secondary">ยังไม่มีรีวิวสินค้านี้</p>
            </div>
          ) : (
            <ul className="divide-y divide-line-subtle">
              {reviews.map((r) => (
                <li key={r.id} className="py-5 first:pt-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-1" aria-label={`คะแนน ${r.rating} จาก 5`}>
                        {Array.from({ length: 5 }, (_, index) => (
                          <StarIcon
                            key={index}
                            size={16}
                            weight={index < r.rating ? 'fill' : 'regular'}
                            className={index < r.rating ? 'text-[#E5A900]' : 'text-line-subtle'}
                          />
                        ))}
                      </div>
                      <span className="text-body-sm font-semibold text-ink">{r.reviewerName}</span>
                    </div>
                    <time className="text-body-sm text-muted" dateTime={r.createdAt}>
                      {formatDateTime(r.createdAt)}
                    </time>
                  </div>
                  {r.comment && <p className="mt-3 whitespace-pre-wrap text-body text-ink">{r.comment}</p>}
                  {r.imageUrls.length > 0 && (
                    <div className="mt-3 flex gap-2">
                      {r.imageUrls.map((url) => (
                        <a
                          key={url}
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="focus-ring block h-20 w-20 overflow-hidden rounded-xl border border-line-subtle"
                        >
                          <img src={url} alt="รูปจากผู้รีวิว" className="h-full w-full object-cover" />
                        </a>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </CustomerLayout>
  )
}
