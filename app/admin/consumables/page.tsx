'use client'
/* eslint-disable @next/next/no-img-element */

// คลังสินค้าขาย (สินค้าสิ้นเปลือง · Step 44): ซื้อขาด ไม่ต้องคืน ไม่มีมัดจำ ของหมด = ลูกค้าซื้อไม่ได้

import { useCallback, useEffect, useMemo, useState } from 'react'
import { MagnifyingGlassIcon, PackageIcon, PencilSimpleIcon, PlusIcon, TrashIcon, XIcon } from '@phosphor-icons/react'
import AdminLayout from '@/app/components/admin/AdminLayout'
import ConsumableDrawer from '@/app/components/admin/consumables/ConsumableDrawer'
import {
  EmptyState,
  Metric,
  MetricStrip,
  PageHeader,
  Segmented,
  StatusBadge,
  primaryButtonClass,
} from '@/app/components/admin/ui'
import {
  LOW_STOCK,
  deleteConsumable,
  fetchConsumables,
  setConsumableStatus,
  type Consumable,
} from '@/utils/admin/consumables'
import { formatBaht } from '@/utils/dateUtils'

type Filter = 'all' | 'active' | 'low' | 'out' | 'hidden'

const isLow = (c: Consumable) => c.status === 'active' && c.stockQty > 0 && c.stockQty <= LOW_STOCK
const isOut = (c: Consumable) => c.status === 'active' && c.stockQty === 0

const MATCH: Record<Filter, (c: Consumable) => boolean> = {
  all: () => true,
  active: (c) => c.status === 'active',
  low: isLow,
  out: isOut,
  hidden: (c) => c.status === 'hidden',
}

export default function ConsumablesPage() {
  const [items, setItems] = useState<Consumable[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // undefined = ปิด · null = เพิ่มใหม่ · Consumable = แก้ไข
  const [editing, setEditing] = useState<Consumable | null | undefined>(undefined)

  const load = useCallback(async () => {
    const { data, error } = await fetchConsumables()
    if (error) setLoadError(error)
    else {
      setItems(data)
      setLoadError(null)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    let cancelled = false
    fetchConsumables().then(({ data, error }) => {
      if (cancelled) return
      if (error) setLoadError(error)
      else setItems(data)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const categories = useMemo(
    () => [...new Set(items.map((c) => c.category?.trim()).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, 'th')),
    [items],
  )

  const stats = useMemo(
    () => ({
      total: items.length,
      active: items.filter((c) => c.status === 'active').length,
      hidden: items.filter((c) => c.status === 'hidden').length,
      low: items.filter(isLow).length,
      out: items.filter(isOut).length,
      sold: items.reduce((sum, c) => sum + c.soldQty, 0),
    }),
    [items],
  )

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    return items.filter(
      (c) => MATCH[filter](c) && (!keyword || `${c.name} ${c.category ?? ''}`.toLowerCase().includes(keyword)),
    )
  }, [items, filter, search])

  async function handleToggle(c: Consumable) {
    const next = c.status === 'active' ? 'hidden' : 'active'
    setBusyId(c.id)
    const { error } = await setConsumableStatus(c.id, next)
    setBusyId(null)
    if (error) return alert(error)
    setItems((prev) => prev.map((x) => (x.id === c.id ? { ...x, status: next } : x)))
  }

  async function handleDelete(c: Consumable) {
    if (c.orderCount > 0) {
      alert(`ลบ "${c.name}" ไม่ได้ เพราะเคยอยู่ในออเดอร์แล้ว ${c.orderCount} ใบ\nกด "ซ่อน" แทน ลูกค้าจะไม่เห็นสินค้านี้ แต่ประวัติออเดอร์และรีวิวยังอยู่`)
      return
    }
    if (!confirm(`ลบสินค้า "${c.name}" ออกจากคลังอย่างถาวร?`)) return
    setBusyId(c.id)
    const { error } = await deleteConsumable(c.id)
    setBusyId(null)
    if (error) return alert(error)
    setItems((prev) => prev.filter((x) => x.id !== c.id))
    setNotice(`ลบ "${c.name}" แล้ว`)
  }

  function handleSaved(message: string) {
    setEditing(undefined)
    setNotice(message)
    load()
  }

  const handleStockChanged = useCallback((id: string, stock: number) => {
    setItems((prev) => prev.map((x) => (x.id === id ? { ...x, stockQty: stock } : x)))
  }, [])

  const closeDrawer = useCallback(() => setEditing(undefined), [])

  return (
    <AdminLayout>
      <div className="px-5 py-7 sm:px-8">
        <PageHeader
          title="สินค้าขาย"
          description="ของสิ้นเปลืองที่ลูกค้าซื้อขาด ไม่ต้องส่งคืน · ของหมดแล้วลูกค้าจะซื้อไม่ได้"
          actions={
            <button type="button" onClick={() => setEditing(null)} className={primaryButtonClass}>
              <PlusIcon size={16} weight="bold" />
              เพิ่มสินค้า
            </button>
          }
        />

        <div className="mb-6">
          <MetricStrip>
            <Metric
              label="สินค้าทั้งหมด"
              value={stats.total}
              note={`เปิดขาย ${stats.active} · ซ่อน ${stats.hidden}`}
              onClick={() => setFilter('all')}
              active={filter === 'all'}
            />
            <Metric
              label="ใกล้หมด"
              value={<span className={stats.low ? 'text-[#875200]' : ''}>{stats.low}</span>}
              note={`เหลือ ${LOW_STOCK} ชิ้นหรือน้อยกว่า`}
              onClick={() => setFilter('low')}
              active={filter === 'low'}
            />
            <Metric
              label="หมดแล้ว"
              value={<span className={stats.out ? 'text-[#B42318]' : ''}>{stats.out}</span>}
              note="เปิดขายอยู่แต่ลูกค้าซื้อไม่ได้"
              onClick={() => setFilter('out')}
              active={filter === 'out'}
            />
            <Metric label="ขายไปแล้ว" value={`${stats.sold.toLocaleString('th-TH')} ชิ้น`} note="ไม่นับออเดอร์ที่ยกเลิกและชิ้นที่คืนเงิน" />
          </MetricStrip>
        </div>

        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[240px] flex-1">
            <MagnifyingGlassIcon
              size={18}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#9AA3AF]"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อสินค้าหรือหมวด"
              aria-label="ค้นหาสินค้า"
              className="w-full rounded-full border border-[#D5D9E0] bg-white py-2.5 pl-11 pr-4 text-sm text-[#263544] outline-none placeholder:text-[#9AA3AF] focus:border-[#263544] focus:ring-2 focus:ring-[#263544]/10"
            />
          </div>
          <div className="max-w-full overflow-x-auto">
            <Segmented
              label="กรองสินค้า"
              options={[
                { value: 'all', label: 'ทั้งหมด', count: stats.total },
                { value: 'active', label: 'เปิดขาย', count: stats.active },
                { value: 'low', label: 'ใกล้หมด', count: stats.low },
                { value: 'out', label: 'หมด', count: stats.out },
                { value: 'hidden', label: 'ซ่อน', count: stats.hidden },
              ]}
              value={filter}
              onChange={setFilter}
            />
          </div>
        </div>

        {notice && (
          <div role="status" className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-[#E3F5EA] px-4 py-2.5 text-sm text-[#1B6E45]">
            {notice}
            <button type="button" onClick={() => setNotice(null)} aria-label="ปิดข้อความ" className="rounded-full p-1 hover:bg-white/60">
              <XIcon size={14} weight="bold" />
            </button>
          </div>
        )}

        {loading && <div className="h-64 animate-pulse rounded-2xl bg-white" />}

        {!loading && loadError && (
          <p role="alert" className="rounded-xl bg-[#FDE8E8] px-4 py-6 text-center text-sm text-[#B42318]">
            {loadError}
          </p>
        )}

        {!loading && !loadError && filtered.length === 0 && (
          <div className="rounded-2xl border border-[#E4E3EA] bg-white">
            <EmptyState>
              {items.length === 0
                ? 'ยังไม่มีสินค้าขาย กด "เพิ่มสินค้า" เพื่อลงสินค้าชิ้นแรก'
                : 'ไม่พบสินค้าที่ตรงกับตัวกรองนี้'}
            </EmptyState>
          </div>
        )}

        {!loading && !loadError && filtered.length > 0 && (
          <div className="overflow-x-auto rounded-2xl border border-[#E4E3EA] bg-white">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-[#EEEDF2] bg-[#FAFAFC] text-xs text-[#6B7280]">
                <tr>
                  <th className="px-5 py-3 font-medium">สินค้า</th>
                  <th className="px-4 py-3 text-right font-medium">ราคา</th>
                  <th className="px-4 py-3 text-right font-medium">คงเหลือ</th>
                  <th className="px-4 py-3 text-right font-medium">ขายแล้ว</th>
                  <th className="px-4 py-3 font-medium">สถานะ</th>
                  <th className="px-5 py-3 font-medium">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEEDF2]">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FCFCFD]">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#F5F4F8] text-[#9AA3AF]">
                          {c.imageUrls[0] ? (
                            <img src={c.imageUrls[0]} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <PackageIcon size={22} />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#263544]">{c.name}</p>
                          <p className="text-xs text-[#6B7280]">
                            {c.category ?? 'ไม่มีหมวด'}
                            {c.hygiene && ' · แกะแล้วคืนไม่ได้'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#263544]">{formatBaht(c.price)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <span
                        className={
                          c.stockQty === 0
                            ? 'font-semibold text-[#B42318]'
                            : c.stockQty <= LOW_STOCK
                              ? 'font-semibold text-[#875200]'
                              : 'text-[#263544]'
                        }
                      >
                        {c.stockQty === 0 ? 'หมด' : c.stockQty.toLocaleString('th-TH')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#5B6472]">{c.soldQty.toLocaleString('th-TH')}</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleToggle(c)}
                        disabled={busyId === c.id}
                        className="disabled:opacity-50"
                        title="กดเพื่อสลับเปิดขาย/ซ่อน"
                      >
                        <StatusBadge tone={c.status === 'active' ? 'done' : 'closed'}>
                          {busyId === c.id ? 'กำลังบันทึก…' : c.status === 'active' ? 'เปิดขาย' : 'ซ่อน'}
                        </StatusBadge>
                      </button>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditing(c)}
                          className="inline-flex items-center gap-1 lift focus-ring rounded-full border border-ink bg-white px-3 py-1 text-xs font-semibold text-ink"
                        >
                          <PencilSimpleIcon size={12} weight="bold" />
                          แก้ไข / สต็อก
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(c)}
                          disabled={busyId === c.id}
                          className="rounded-full p-1.5 text-[#9AA3AF] transition hover:bg-[#FDE8E8] hover:text-[#B42318] disabled:opacity-50"
                          aria-label={`ลบ ${c.name}`}
                          title={c.orderCount > 0 ? 'เคยขายแล้ว ลบไม่ได้ ใช้ "ซ่อน" แทน' : 'ลบสินค้านี้'}
                        >
                          <TrashIcon size={14} weight="bold" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing !== undefined && (
        <ConsumableDrawer
          key={editing?.id ?? 'new'}
          item={editing}
          categories={categories}
          onSaved={handleSaved}
          onStockChanged={handleStockChanged}
          onClose={closeDrawer}
        />
      )}
    </AdminLayout>
  )
}
