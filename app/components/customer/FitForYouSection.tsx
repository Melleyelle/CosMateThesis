'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowRightIcon, RulerIcon } from '@phosphor-icons/react'
import CostumeGridCard, { CARD_MEDIA } from '@/app/components/customer/CostumeGridCard'
import MeasurementForm from '@/app/components/customer/MeasurementForm'
import Reveal from '@/app/components/Reveal'
import { fetchCatalog, type CatalogCostume } from '@/utils/customer/fetchCatalog'
import { fitSizesOf, hasBodyMeasurements, measurementSummary, useMyMeasurements } from '@/utils/customer/sizeFit'
import { fetchSizeStock, type SizeStock } from '@/utils/sizeStock'

const SHOW = 4

// หน้าหลัก: "ชุดที่ใส่พอดีกับคุณ" — แนะนำชุดใหม่ล่าสุดที่มีไซส์พอดีกับสัดส่วนผู้ใช้ + ลิงก์ไปหน้าค้นหาที่เปิดตัวกรองไว้
// ยังไม่มีสัดส่วน → กรอกได้ตรงนี้เลย (ไม่ล็อกอินก็ได้ จำไว้ในเครื่องนี้ · ล็อกอินแล้วบันทึกลงบัญชี)
export default function FitForYouSection() {
  const { measurements, loaded, save, loggedIn } = useMyMeasurements()
  const hasBody = hasBodyMeasurements(measurements)
  const [editing, setEditing] = useState(false)
  // ดึงชุดทั้งหมดเฉพาะตอนมีสัดส่วนแล้ว (คนที่ยังไม่กรอกไม่ต้องโหลดเพิ่ม)
  const [catalog, setCatalog] = useState<CatalogCostume[] | null>(null)
  const [sizeStock, setSizeStock] = useState<Map<string, SizeStock[]> | null>(null)

  useEffect(() => {
    if (!hasBody) return
    let cancelled = false
    fetchCatalog().then(({ data }) => {
      if (!cancelled) setCatalog(data)
    })
    return () => {
      cancelled = true
    }
  }, [hasBody])

  const matches = useMemo(
    () =>
      (catalog ?? [])
        .map((c) => ({ costume: c, fit: fitSizesOf(c, measurements) }))
        .filter((m) => m.fit.length > 0),
    [catalog, measurements],
  )
  const shown = matches.slice(0, SHOW)
  const shownIds = shown.map((m) => m.costume.id).join(',')

  useEffect(() => {
    if (!shownIds) return
    let cancelled = false
    fetchSizeStock(shownIds.split(',')).then((s) => {
      if (!cancelled) setSizeStock(s)
    })
    return () => {
      cancelled = true
    }
  }, [shownIds])

  const showForm = loaded && (!hasBody || editing)

  return (
    <section className="mt-20">
      <Reveal>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-2xl font-bold text-ink sm:text-3xl">ชุดที่ใส่พอดีกับคุณ</h2>
          {hasBody && !editing && matches.length > 0 && (
            <Link
              href="/costumes?fit=1"
              className="focus-ring group inline-flex min-h-11 items-center gap-1 rounded-sm text-base font-semibold text-ink underline decoration-transparent decoration-[3px] underline-offset-[6px] transition-colors hover:decoration-brand"
            >
              ดูทั้งหมด {matches.length} ชุด
              <ArrowRightIcon size={16} className="transition-transform group-hover:translate-x-1 motion-reduce:transform-none" aria-hidden />
            </Link>
          )}
        </div>
      </Reveal>

      {!loaded ? (
        <div className="h-40 animate-pulse rounded-card bg-sunken" aria-busy="true" aria-label="กำลังโหลด" />
      ) : showForm ? (
        <div className="rounded-card border border-line bg-surface p-5 sm:p-6">
          <div className="mb-4 flex items-start gap-3">
            <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border border-line bg-sunken text-ink" aria-hidden>
              <RulerIcon size={22} />
            </span>
            <div>
              <p className="text-lg font-bold text-ink">
                {editing ? 'แก้สัดส่วนของคุณ' : 'กรอกสัดส่วน แล้วเราจะหาชุดที่ใส่พอดีให้'}
              </p>
              <p className="mt-0.5 text-body-sm text-secondary">
                เทียบกับช่วงสัดส่วนจริงของแต่ละไซส์ ไม่ใช่แค่ป้าย S/M/L · กรอกเท่าที่รู้ อย่างน้อยรอบอก เอว หรือสะโพก 1 ช่อง
                {loggedIn ? ' · บันทึกลงบัญชีของคุณ' : ' · ไม่ต้องเข้าสู่ระบบ เราจำไว้ในเครื่องนี้'}
              </p>
            </div>
          </div>
          <MeasurementForm
            idPrefix="home-fit"
            initial={measurements}
            onCancel={editing ? () => setEditing(false) : undefined}
            onSave={async (m) => {
              const error = await save(m)
              setEditing(false)
              return error
            }}
          />
        </div>
      ) : (
        <>
          <p className="mb-4 text-body-sm text-secondary">
            จากสัดส่วนของคุณ: {measurementSummary(measurements!)}{' '}
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="focus-ring rounded-sm font-semibold text-ink underline underline-offset-2"
            >
              แก้ไข
            </button>
          </p>
          {!catalog ? (
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4" aria-busy="true" aria-label="กำลังโหลด">
              {Array.from({ length: SHOW }).map((_, i) => (
                <div key={i} className="overflow-hidden rounded-card border border-line">
                  <div className={`${CARD_MEDIA} animate-pulse border-b border-line bg-sunken`} />
                  <div className="space-y-2 p-3">
                    <div className="h-4 w-1/2 animate-pulse rounded bg-sunken" />
                    <div className="h-5 w-4/5 animate-pulse rounded bg-sunken" />
                  </div>
                </div>
              ))}
            </div>
          ) : shown.length === 0 ? (
            <div className="rounded-card border border-line bg-surface px-5 py-8 text-center">
              <p className="text-lg font-bold text-ink">ยังไม่มีชุดที่สัดส่วนพอดีกับคุณ</p>
              <p className="mt-1 text-body-sm text-secondary">
                ร้านเพิ่มชุดใหม่อยู่เรื่อย ๆ ระหว่างนี้ลองดูชุดทั้งหมด แล้วเช็กตารางไซส์ในหน้าชุดได้
              </p>
              <Link
                href="/costumes"
                className="lift focus-ring mt-4 inline-flex min-h-11 items-center rounded-full border-[1.5px] border-ink bg-surface px-5 text-base font-semibold text-ink active:bg-sunken"
              >
                ดูชุดทั้งหมด
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4">
              {shown.map(({ costume, fit }, i) => (
                <Reveal key={costume.id} delay={i * 100} className="h-full">
                  <CostumeGridCard
                    variant="gumroad"
                    costume={costume}
                    sizes={sizeStock ? (sizeStock.get(costume.id) ?? []) : undefined}
                    fitSizes={fit}
                  />
                </Reveal>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
