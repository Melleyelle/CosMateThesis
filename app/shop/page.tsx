'use client'
/* eslint-disable @next/next/no-img-element */

// หน้าร้านสินค้าสิ้นเปลือง (Step 44): ซื้อขาด ไม่ต้องคืน · ซื้อคู่กับการเช่าหรือซื้ออย่างเดียวก็ได้
// โครงเดียวกับหน้าสำรวจชุด (/costumes): แบนเนอร์ค้นหา · ตัวกรองซ้าย (มือถือเป็นแผ่นเลื่อนขึ้น)
// · จำนวนผลลัพธ์ + เรียงลำดับ · ชิปตัวกรองที่เลือก · การ์ดกริด 3 คอลัมน์ + แบ่งหน้า
// design v4 (.theme-v2): เส้น ink 1px · เงาแข็ง = ชี้อยู่ กดได้ (.lift/.opt) · เลือกแล้ว = พื้น selected + ✓ · ม่วงเฉพาะราคาและปุ่มหลัก

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowsDownUpIcon,
  CaretDownIcon,
  CheckIcon,
  FunnelSimpleIcon,
  HeartIcon,
  MagnifyingGlassIcon,
  PackageIcon,
  PaintBrushIcon,
  SparkleIcon,
  StarIcon,
  ToteIcon,
  WarningCircleIcon,
  XIcon,
} from '@phosphor-icons/react'
import CustomerLayout from '@/app/components/customer/CustomerLayout'
import { CLOSE_SHEET } from '@/app/components/customer/closeButton'
import { EmptyIllustration } from '@/app/components/EmptyState'
import BannerSticker, { riseDelay } from '@/app/components/customer/BannerSticker'
import { CARD_MEDIA } from '@/app/components/customer/CostumeGridCard'
import Pagination from '@/app/components/customer/Pagination'
import { FilterSection, Pill } from '@/app/components/customer/ExploreFilters'
import { fetchShopItems, type ShopItem } from '@/utils/customer/shop'
import { formatBaht } from '@/utils/dateUtils'

const LOW_STOCK = 5
const PAGE_SIZE = 9

const SORT_OPTIONS = [
  { value: 'newest', label: 'สินค้าใหม่' },
  { value: 'rating', label: 'คะแนนรีวิวสูงสุด' },
  { value: 'price_asc', label: 'ราคาต่ำ → สูง' },
  { value: 'price_desc', label: 'ราคาสูง → ต่ำ' },
  { value: 'name', label: 'ชื่อ A → Z' },
] as const
type SortValue = (typeof SORT_OPTIONS)[number]['value']

// ช่วงราคาสำเร็จรูป — สินค้าขายราคาไม่กว้างเท่าค่าเช่าชุด ปุ่มกดง่ายกว่าแถบเลื่อน
const PRICE_RANGES = [
  { key: 'u100', label: 'ไม่เกิน ฿100', min: 0, max: 100 },
  { key: '100-300', label: '฿100 – ฿300', min: 100, max: 300 },
  { key: '300-500', label: '฿300 – ฿500', min: 300, max: 500 },
  { key: 'o500', label: '฿500 ขึ้นไป', min: 500, max: Infinity },
] as const

type Filters = {
  categories: string[]
  prices: string[]
  inStockOnly: boolean
}

const EMPTY_FILTERS: Filters = { categories: [], prices: [], inStockOnly: false }

const primaryButtonClass =
  'lift lift-cta focus-ring inline-flex items-center justify-center gap-2 rounded-full border-[1.5px] border-ink bg-brand px-5 text-[19px] font-bold text-on-brand active:bg-brand-strong'
const secondaryButtonClass =
  'lift focus-ring inline-flex items-center justify-center gap-2 rounded-full border-[1.5px] border-ink bg-surface px-4 text-body font-semibold text-ink active:bg-sunken'
const textLinkClass = 'focus-ring rounded text-body font-semibold text-brand-strong underline-offset-2 hover:underline'
const selectClass =
  'focus-ring h-11 appearance-none rounded-control border border-line bg-surface py-0 pl-4 pr-10 text-body font-medium text-ink outline-none transition'

function countActive(f: Filters) {
  return f.categories.length + f.prices.length + (f.inStockOnly ? 1 : 0)
}

function StockNote({ qty }: { qty: number }) {
  if (qty === 0) return <span className="text-body-sm font-semibold text-danger">สินค้าหมด</span>
  if (qty <= LOW_STOCK) return <span className="text-body-sm font-semibold text-warning">เหลือ {qty} ชิ้น</span>
  return null // ของพร้อมขายไม่ต้องมีป้าย
}

// หน้าตาเดียวกับการ์ดชุดบนหน้าสำรวจ (CostumeGridCard แบบ gumroad)
function ShopCard({ item }: { item: ShopItem }) {
  const soldOut = item.stockQty === 0
  return (
    <Link
      href={`/shop/${encodeURIComponent(item.id)}`}
      className="lift focus-ring group flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface"
    >
      <div className={`relative overflow-hidden border-b border-line bg-sunken ${CARD_MEDIA}`}>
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
        {item.stockQty <= LOW_STOCK && (
          <div className="mt-1 h-6">
            <StockNote qty={item.stockQty} />
          </div>
        )}
        <div className="mt-auto flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 pt-2">
          {/* 16px → brand-strong (brand เป็นตัวอักษรได้เฉพาะ ≥ 24px) */}
          <p className="text-h3 font-bold tabular-nums text-brand-strong">{formatBaht(item.price)}</p>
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

function ShopInner() {
  const gridTopRef = useRef<HTMLElement>(null)

  const [items, setItems] = useState<ShopItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [sort, setSort] = useState<SortValue>('newest')
  const [page, setPage] = useState(1)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchShopItems().then(({ data, error }) => {
      if (cancelled) return
      setItems(data)
      setLoadError(error)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!mobileFiltersOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMobileFiltersOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobileFiltersOpen])

  // เปลี่ยนเงื่อนไขค้นหา/กรอง/เรียง → กลับไปหน้า 1 (ปรับ state ระหว่าง render แทนการใช้ effect)
  const [lastQuery, setLastQuery] = useState({ filters, search, sort })
  if (lastQuery.filters !== filters || lastQuery.search !== search || lastQuery.sort !== sort) {
    setLastQuery({ filters, search, sort })
    setPage(1)
  }

  // หมวดจากข้อมูลจริง เรียงตามจำนวนสินค้า
  const categories = useMemo(() => {
    const counts = new Map<string, number>()
    items.forEach((i) => i.category && counts.set(i.category, (counts.get(i.category) ?? 0) + 1))
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'th'))
  }, [items])

  // หมวดที่มีสินค้ามากที่สุด 4 หมวด → ทางลัดใต้ช่องค้นหา
  const popularCategories = categories.slice(0, 4)

  const results = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    const f = filters
    const ranges = PRICE_RANGES.filter((r) => f.prices.includes(r.key))
    const list = items.filter((i) => {
      if (f.categories.length && !f.categories.includes(i.category ?? '')) return false
      if (ranges.length && !ranges.some((r) => i.price >= r.min && i.price <= r.max)) return false
      if (f.inStockOnly && i.stockQty === 0) return false
      if (keyword && !`${i.name} ${i.category ?? ''} ${i.description ?? ''}`.toLowerCase().includes(keyword)) return false
      return true
    })
    return list.sort((a, b) => {
      // ของหมดไปท้ายเสมอ ลูกค้าเห็นของที่ซื้อได้ก่อน
      if ((a.stockQty === 0) !== (b.stockQty === 0)) return a.stockQty === 0 ? 1 : -1
      if (sort === 'price_asc') return a.price - b.price
      if (sort === 'price_desc') return b.price - a.price
      if (sort === 'rating') return (b.avgRating ?? 0) - (a.avgRating ?? 0) || b.reviewCount - a.reviewCount
      if (sort === 'name') return a.name.localeCompare(b.name, 'th')
      return b.createdAt.localeCompare(a.createdAt)
    })
  }, [items, filters, search, sort])

  const totalPages = Math.max(1, Math.ceil(results.length / PAGE_SIZE))
  const pageItems = results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const activeCount = countActive(filters)

  function goToPage(p: number) {
    setPage(Math.min(Math.max(1, p), totalPages))
    gridTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function toggleList(field: 'categories' | 'prices', key: string) {
    setFilters((f) => ({
      ...f,
      [field]: f[field].includes(key) ? f[field].filter((x) => x !== key) : [...f[field], key],
    }))
  }

  // ชิปตัวกรองที่เลือกอยู่ เหนือผลลัพธ์ — กดเพื่อเอาออกทีละอัน
  const chips = useMemo(() => {
    const list: { key: string; label: string; remove: () => void }[] = []
    filters.categories.forEach((c) =>
      list.push({ key: `cat-${c}`, label: c, remove: () => setFilters((f) => ({ ...f, categories: f.categories.filter((x) => x !== c) })) }),
    )
    filters.prices.forEach((p) =>
      list.push({
        key: `price-${p}`,
        label: PRICE_RANGES.find((r) => r.key === p)?.label ?? p,
        remove: () => setFilters((f) => ({ ...f, prices: f.prices.filter((x) => x !== p) })),
      }),
    )
    if (filters.inStockOnly) {
      list.push({ key: 'stock', label: 'เฉพาะที่มีของ', remove: () => setFilters((f) => ({ ...f, inStockOnly: false })) })
    }
    return list
  }, [filters])

  const filterPanel = (
    <div className="space-y-6 py-6">
      <FilterSection title="หมวดสินค้า">
        {categories.length === 0 ? (
          <p className="text-body-sm text-muted">ยังไม่มีหมวด</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {categories.map(([name, count]) => (
              <Pill key={name} active={filters.categories.includes(name)} onClick={() => toggleList('categories', name)}>
                {name}
                <span className="ml-0.5 font-normal tabular-nums">{count}</span>
              </Pill>
            ))}
          </div>
        )}
      </FilterSection>

      <FilterSection title="สถานะสินค้า">
        <Pill active={filters.inStockOnly} onClick={() => setFilters((f) => ({ ...f, inStockOnly: !f.inStockOnly }))}>
          เฉพาะที่มีของ
        </Pill>
      </FilterSection>

      <FilterSection title="ราคา">
        <div className="flex flex-wrap gap-2">
          {PRICE_RANGES.map((r) => (
            <Pill key={r.key} active={filters.prices.includes(r.key)} onClick={() => toggleList('prices', r.key)}>
              {r.label}
            </Pill>
          ))}
        </div>
      </FilterSection>
    </div>
  )

  return (
    <div className="theme-v2 text-ink">
      {/* ---------------- แบนเนอร์ค้นหา (แบบเดียวกับหน้าสำรวจชุด) ---------------- */}
      <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6">
        <section
          className="relative overflow-hidden rounded-hero border border-line bg-brand-tint px-4 py-9 text-center sm:py-12"
          style={{
            backgroundImage: 'radial-gradient(var(--color-brand-soft) 1.5px, transparent 1.5px)',
            backgroundSize: '22px 22px',
          }}
        >
          <div aria-hidden="true" className="pointer-events-none hidden md:block">
            <BannerSticker icon={PaintBrushIcon} className="left-[7%] top-7 -rotate-12" tone="bg-surface" delay="0s" />
            <BannerSticker icon={HeartIcon} className="bottom-7 left-[14%] rotate-6" tone="bg-surface" delay="-1.1s" small />
            <BannerSticker icon={ToteIcon} className="right-[8%] top-8 rotate-12" tone="bg-brand-mid" delay="-2s" />
            <BannerSticker icon={SparkleIcon} className="bottom-8 right-[15%] -rotate-6" tone="bg-brand-soft" delay="-0.6s" small />
          </div>

          <h1 className="rise relative text-h1 font-bold text-ink sm:text-display">
            ช้อป
            <span className="relative inline-block">
              <span aria-hidden="true" className="absolute inset-x-[-4px] bottom-[0.08em] h-[0.6em] -rotate-2 rounded-md bg-brand-mid" />
              <span className="relative">สินค้า</span>
            </span>
          </h1>
          <p className="rise relative mt-2 text-body text-secondary" style={riseDelay(80)}>
            ของแต่งคอสเพลย์ที่ซื้อเก็บไว้ได้เลย ไม่ต้องส่งคืน
            {!loading && items.length > 0 && (
              <>
                {' · '}มีให้เลือก <span className="font-semibold text-ink">{items.length} ชิ้น</span>
              </>
            )}
          </p>
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault()
              setSearch(searchInput)
            }}
            className="rise relative mx-auto mt-5 flex h-[52px] max-w-xl items-center gap-1 rounded-full border border-ink bg-surface p-[3px] pl-4 transition-shadow duration-200 ease-out hover:shadow-hover focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus"
            style={riseDelay(160)}
          >
            <label className="flex h-full min-w-0 flex-1 cursor-text items-center gap-2.5">
              <MagnifyingGlassIcon size={20} weight="bold" aria-hidden="true" className="flex-shrink-0 text-muted" />
              <span className="sr-only">ค้นหาสินค้า</span>
              <input
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value)
                  if (e.target.value === '') setSearch('')
                }}
                placeholder="ชื่อสินค้า หมวด หรือรายละเอียด"
                className="h-full w-full min-w-0 bg-transparent text-body text-ink caret-brand outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:appearance-none"
              />
            </label>
            {searchInput && (
              <button
                type="button"
                aria-label="ล้างคำค้นหา"
                onClick={() => {
                  setSearchInput('')
                  setSearch('')
                }}
                className="focus-ring flex size-11 flex-shrink-0 items-center justify-center rounded-full text-secondary transition-colors hover:bg-sunken hover:text-ink"
              >
                <XIcon size={18} weight="bold" />
              </button>
            )}
            <button
              type="submit"
              aria-label="ค้นหา"
              className="focus-ring flex h-11 min-w-11 flex-shrink-0 items-center justify-center gap-1.5 rounded-full border border-ink bg-brand-strong px-3 text-body font-bold text-on-brand transition-colors hover:bg-brand-strong/90 sm:px-5"
            >
              <MagnifyingGlassIcon size={18} weight="bold" className="sm:hidden" />
              <span className="hidden sm:inline">ค้นหา</span>
            </button>
          </form>

          {popularCategories.length > 0 && (
            <div className="rise relative mx-auto mt-5 flex max-w-2xl flex-wrap items-center justify-center gap-2" style={riseDelay(240)}>
              <span className="text-body-sm font-semibold text-secondary">หมวดยอดนิยม:</span>
              {popularCategories.map(([name, count]) => {
                const selected = filters.categories.includes(name)
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleList('categories', name)}
                    // v4 .opt: เลือกแล้ว = พื้น selected + ✓ ไม่ลอย
                    className="opt inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-body-sm font-semibold text-ink"
                  >
                    {selected && <CheckIcon size={12} weight="bold" aria-hidden />}
                    {name}
                    <span className="font-medium text-secondary">{count}</span>
                  </button>
                )
              })}
            </div>
          )}
        </section>
      </div>

      <div className="mx-auto mt-8 flex max-w-7xl gap-8 px-4 sm:px-6 lg:max-w-none lg:pl-0 lg:pr-8">
        {/* ---------------- ตัวกรองซ้าย (จอใหญ่) ---------------- */}
        <aside aria-label="ตัวกรอง" className="hidden w-72 flex-shrink-0 self-start rounded-r-card bg-sunken px-5 pt-5 lg:block">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-h2 font-bold text-ink">
              <FunnelSimpleIcon size={20} />
              ตัวกรอง
            </h2>
            {activeCount > 0 && (
              <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className={`${textLinkClass} text-body-sm`}>
                ล้างทั้งหมด
              </button>
            )}
          </div>
          {filterPanel}
        </aside>

        {/* ---------------- ผลลัพธ์ ---------------- */}
        <section className="min-w-0 flex-1 scroll-mt-24" ref={gridTopRef} aria-label="ผลลัพธ์">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => setMobileFiltersOpen(true)} className={`${secondaryButtonClass} h-11 lg:hidden`}>
              <FunnelSimpleIcon size={18} />
              ตัวกรอง
              {activeCount > 0 && (
                <span className="min-w-5 rounded-full border border-line bg-brand-mid px-1.5 text-caption font-bold text-ink tabular-nums">
                  {activeCount}
                </span>
              )}
            </button>

            <p className="text-body text-secondary" aria-live="polite">
              {search ? (
                <>
                  ผลการค้นหา &quot;<span className="font-semibold text-ink">{search}</span>&quot;:{' '}
                </>
              ) : (
                'จำนวนสินค้าที่ค้นพบ: '
              )}
              <span className="font-semibold text-ink">{loading ? '…' : results.length} ชิ้น</span>
            </p>

            <label className="relative ml-auto flex items-center">
              <ArrowsDownUpIcon size={16} className="pointer-events-none absolute left-4 text-secondary" />
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortValue)}
                aria-label="เรียงลำดับ"
                className={`${selectClass} pl-10`}
              >
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <CaretDownIcon size={16} weight="bold" className="pointer-events-none absolute right-4 text-secondary" />
            </label>
          </div>

          {chips.length > 0 && (
            <div className="mb-5 flex flex-wrap items-center gap-2">
              {chips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.remove}
                  aria-label={`เอาตัวกรอง ${chip.label} ออก`}
                  className="lift focus-ring inline-flex min-h-9 items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-selected px-3 text-body-sm font-bold text-on-selected"
                >
                  {chip.label}
                  <XIcon size={12} weight="bold" />
                </button>
              ))}
              <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className={`${textLinkClass} ml-1 text-body-sm`}>
                ล้างทั้งหมด
              </button>
            </div>
          )}

          {loading && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3" aria-busy="true" aria-label="กำลังโหลด">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="overflow-hidden rounded-card border border-line">
                  <div className={`${CARD_MEDIA} animate-pulse border-b border-line bg-sunken`} />
                  <div className="space-y-2 p-3 sm:p-4">
                    <div className="h-4 w-1/2 animate-pulse rounded bg-sunken" />
                    <div className="h-5 w-4/5 animate-pulse rounded bg-sunken" />
                    <div className="h-5 w-1/3 animate-pulse rounded bg-sunken" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {!loading && loadError && (
            <div role="alert" className="flex items-start gap-3 rounded-card border border-danger/20 bg-danger-subtle px-4 py-4 text-body text-danger">
              <WarningCircleIcon size={22} weight="fill" className="mt-0.5 flex-shrink-0" />
              <div>
                <p className="font-semibold">โหลดรายการสินค้าไม่สำเร็จ</p>
                <p className="text-body-sm">{loadError}</p>
              </div>
            </div>
          )}

          {!loading && !loadError && results.length === 0 && (
            <div className="px-4 py-16 text-center">
              <EmptyIllustration />
              <p className="mt-4 text-h3 font-semibold text-ink">
                {items.length === 0 ? 'ยังไม่มีสินค้าวางขาย' : 'ไม่พบสินค้าที่ตรงกับเงื่อนไข'}
              </p>
              <p className="mt-1 text-body-sm text-secondary">
                {items.length === 0 ? 'ร้านกำลังเตรียมสินค้า กลับมาดูใหม่เร็ว ๆ นี้' : 'ลองลดตัวกรองหรือค้นด้วยคำอื่น'}
              </p>
              {activeCount > 0 ? (
                <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className={`${secondaryButtonClass} mt-5 h-11`}>
                  ล้างตัวกรองแล้วลองใหม่
                </button>
              ) : (
                items.length === 0 && (
                  <Link href="/costumes" className={`${secondaryButtonClass} mt-5 h-11`}>
                    ไปดูชุดเช่า
                  </Link>
                )
              )}
            </div>
          )}

          {!loading && !loadError && pageItems.length > 0 && (
            <>
              <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
                {pageItems.map((item) => (
                  <ShopCard key={item.id} item={item} />
                ))}
              </div>
              <Pagination page={page} totalPages={totalPages} onChange={goToPage} />
            </>
          )}
        </section>
      </div>

      {/* ---------------- ตัวกรองบนมือถือ (แผ่นเลื่อนขึ้น) ---------------- */}
      {mobileFiltersOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="ตัวกรอง">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setMobileFiltersOpen(false)} />
          {/* ปุ่มปิดอยู่นอกส่วนที่เลื่อนได้ ลอยเหนือแผ่นที่มุมขวา (แบบเดียวกับป๊อปอัปอื่น) */}
          <div className="absolute inset-x-0 bottom-0">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(false)}
              aria-label="ปิด"
              autoFocus
              className={CLOSE_SHEET}
            >
              <XIcon size={20} weight="bold" />
            </button>
            <div className="max-h-[85vh] overflow-y-auto rounded-t-hero bg-surface px-5 pb-24 shadow-overlay">
              <div className="sticky top-0 -mx-5 flex min-h-[60px] items-center justify-between border-b border-line-subtle bg-surface px-5 pb-3 pt-4">
                <h2 className="text-h2 font-bold text-ink">ตัวกรอง</h2>
                {activeCount > 0 && (
                  <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className={`${textLinkClass} text-body-sm`}>
                    ล้างทั้งหมด
                  </button>
                )}
              </div>
              {filterPanel}
            </div>
          </div>
          <div className="absolute inset-x-0 bottom-0 border-t border-line bg-surface p-4">
            <button type="button" onClick={() => setMobileFiltersOpen(false)} className={`${primaryButtonClass} h-12 w-full`}>
              ดูผลลัพธ์ {results.length} ชิ้น
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function ShopPage() {
  return (
    <CustomerLayout width="full">
      <ShopInner />
    </CustomerLayout>
  )
}
