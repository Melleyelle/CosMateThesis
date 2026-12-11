'use client'
/* eslint-disable @next/next/no-img-element */

// หน้าร้านสินค้าสิ้นเปลือง (Step 44): ซื้อขาด ไม่ต้องคืน · ซื้อคู่กับการเช่าหรือซื้ออย่างเดียวก็ได้
// design v2 (.theme-v2): เส้น 1px · เงาแข็งเฉพาะ hover (.lift) · ชมพูเฉพาะราคาและปุ่มหลัก

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { CheckIcon, MagnifyingGlassIcon, PackageIcon, StarIcon } from '@phosphor-icons/react'
import CustomerLayout from '@/app/components/customer/CustomerLayout'
import EmptyState from '@/app/components/EmptyState'
import { fetchShopItems, type ShopItem } from '@/utils/customer/shop'
import { formatBaht } from '@/utils/dateUtils'

const LOW_STOCK = 5

const SORT_OPTIONS = [
  { value: 'newest', label: 'สินค้าใหม่' },
  { value: 'rating', label: 'คะแนนรีวิวสูงสุด' },
  { value: 'price_asc', label: 'ราคาต่ำ → สูง' },
  { value: 'price_desc', label: 'ราคาสูง → ต่ำ' },
] as const
type SortValue = (typeof SORT_OPTIONS)[number]['value']

function StockNote({ qty }: { qty: number }) {
  if (qty === 0) return <span className="text-body-sm font-semibold text-danger">สินค้าหมด</span>
  if (qty <= LOW_STOCK) return <span className="text-body-sm font-semibold text-warning">เหลือ {qty} ชิ้น</span>
  return <span className="text-body-sm text-secondary">มีสินค้า</span>
}

function ShopCard({ item }: { item: ShopItem }) {
  const soldOut = item.stockQty === 0
  return (
    <Link
      href={`/shop/${encodeURIComponent(item.id)}`}
      className="lift focus-ring group flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface"
    >
      <div className="relative aspect-square overflow-hidden border-b border-line bg-sunken">
        {item.imageUrls[0] ? (
          <img
            src={item.imageUrls[0]}
            alt={item.name}
            className={`h-full w-full object-cover transition duration-300 group-hover:scale-[1.03] ${soldOut ? 'opacity-50' : ''}`}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-muted">
            <PackageIcon size={48} />
          </div>
        )}
        {soldOut && (
          <span className="absolute left-2 top-2 rounded-full border border-line bg-surface px-2.5 py-0.5 text-caption font-bold text-danger">
            สินค้าหมด
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-3">
        <p className="h-[22px] truncate text-body-sm text-muted">{item.category}</p>
        <h2 className="mt-0.5 line-clamp-2 min-h-[2.75em] text-h3 font-bold text-ink">{item.name}</h2>
        <div className="mt-1">
          <StockNote qty={item.stockQty} />
        </div>
        <div className="mt-auto flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 pt-2">
          <p className="text-h3 font-bold text-brand">{formatBaht(item.price)}</p>
          <p
            className="flex shrink-0 items-center gap-1 text-body-sm text-secondary"
            aria-label={item.reviewCount > 0 ? `คะแนน ${item.avgRating?.toFixed(1)} จาก ${item.reviewCount} รีวิว` : 'ยังไม่มีรีวิว'}
          >
            <StarIcon size={14} weight="fill" className="text-[#F5B400]" />
            <span className="font-semibold text-ink">{item.reviewCount > 0 ? item.avgRating?.toFixed(1) : '0.0'}</span>
            <span>({item.reviewCount})</span>
          </p>
        </div>
      </div>
    </Link>
  )
}

export default function ShopPage() {
  const [items, setItems] = useState<ShopItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<string | null>(null)
  const [sort, setSort] = useState<SortValue>('newest')
  const [inStockOnly, setInStockOnly] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchShopItems().then(({ data, error: loadError }) => {
      if (cancelled) return
      setItems(data)
      setError(loadError)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const categories = useMemo(() => {
    const counts = new Map<string, number>()
    items.forEach((i) => i.category && counts.set(i.category, (counts.get(i.category) ?? 0) + 1))
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'th'))
  }, [items])

  const results = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    const list = items.filter(
      (i) =>
        (!category || i.category === category) &&
        (!inStockOnly || i.stockQty > 0) &&
        (!keyword || `${i.name} ${i.category ?? ''} ${i.description ?? ''}`.toLowerCase().includes(keyword)),
    )
    return list.sort((a, b) => {
      // ของหมดไปท้ายเสมอ ลูกค้าเห็นของที่ซื้อได้ก่อน
      if ((a.stockQty === 0) !== (b.stockQty === 0)) return a.stockQty === 0 ? 1 : -1
      if (sort === 'price_asc') return a.price - b.price
      if (sort === 'price_desc') return b.price - a.price
      if (sort === 'rating') return (b.avgRating ?? 0) - (a.avgRating ?? 0) || b.reviewCount - a.reviewCount
      return b.createdAt.localeCompare(a.createdAt)
    })
  }, [items, category, inStockOnly, search, sort])

  const chipClass = (selected: boolean) =>
    `lift focus-ring inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-body-sm font-semibold text-ink ${
      selected ? 'bg-brand-soft' : 'bg-surface'
    }`

  return (
    <CustomerLayout>
      <div className="theme-v2 text-ink">
        <header className="mb-6">
          <h1 className="text-h1 font-bold text-ink sm:text-display">สินค้า</h1>
          <p className="mt-1 text-body text-secondary">
            ของแต่งคอสเพลย์ที่ซื้อเก็บไว้ได้เลย ไม่ต้องส่งคืน · สั่งพร้อมชุดเช่าหรือสั่งอย่างเดียวก็ได้
          </p>
        </header>

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <MagnifyingGlassIcon size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาสินค้า"
              aria-label="ค้นหาสินค้า"
              className="focus-ring h-11 w-full rounded-full border border-line bg-surface pl-11 pr-4 text-body text-ink placeholder:text-muted"
            />
          </div>
          <label className="flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-body-sm">
            <span className="text-secondary">เรียงตาม</span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortValue)}
              className="cursor-pointer bg-transparent font-semibold text-ink outline-none"
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mb-6 flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={category === null} onClick={() => setCategory(null)} className={chipClass(category === null)}>
            {category === null && <CheckIcon size={12} weight="bold" />}
            ทั้งหมด
            <span className="font-medium text-secondary">{items.length}</span>
          </button>
          {categories.map(([name, count]) => (
            <button
              key={name}
              type="button"
              aria-pressed={category === name}
              onClick={() => setCategory(category === name ? null : name)}
              className={chipClass(category === name)}
            >
              {category === name && <CheckIcon size={12} weight="bold" />}
              {name}
              <span className="font-medium text-secondary">{count}</span>
            </button>
          ))}
          <label className="ml-auto flex min-h-9 cursor-pointer items-center gap-2 text-body-sm font-medium text-ink">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(e) => setInStockOnly(e.target.checked)}
              className="h-4 w-4 accent-[var(--color-brand)]"
            />
            เฉพาะที่มีของ
          </label>
        </div>

        {loading && (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="aspect-[3/4] animate-pulse rounded-card bg-sunken" />
            ))}
          </div>
        )}

        {!loading && error && (
          <p role="alert" className="rounded-card bg-danger-subtle px-4 py-6 text-center text-body text-danger">
            {error}
          </p>
        )}

        {!loading && !error && results.length === 0 && (
          <EmptyState
            title={items.length === 0 ? 'ยังไม่มีสินค้าวางขาย' : 'ไม่พบสินค้าที่ค้นหา'}
            description={items.length === 0 ? 'ร้านกำลังเตรียมสินค้า กลับมาดูใหม่เร็ว ๆ นี้' : 'ลองเปลี่ยนคำค้นหาหรือหมวดดูอีกครั้ง'}
            action={
              items.length === 0 ? (
                <Link href="/costumes" className="lift focus-ring inline-flex h-11 items-center rounded-full border border-line bg-surface px-5 text-body font-semibold text-ink">
                  ไปดูชุดเช่า
                </Link>
              ) : undefined
            }
          />
        )}

        {!loading && !error && results.length > 0 && (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {results.map((item) => (
              <ShopCard key={item.id} item={item} />
            ))}
          </div>
        )}
      </div>
    </CustomerLayout>
  )
}
