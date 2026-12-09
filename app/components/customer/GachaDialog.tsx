'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowsClockwiseIcon, ImageIcon, XIcon } from '@phosphor-icons/react'
import { fetchGachaPieces, lookHref, rollLook, type GachaLook, type GachaPiece } from '@/utils/customer/gacha'
import { PIECE_SLOT_LABEL } from '@/utils/pieceSlots'

const ROLL_MS = 900

// ป๊อปอัปกาชามิกซ์ชุด (หน้าหลัก): กดสุ่ม → ได้ลุคที่ประกอบจากชิ้นของหลายชุด + ชื่อธีม → ไปหน้าเช่าลุคนี้
export default function GachaDialog({ onClose }: { onClose: () => void }) {
  const [pieces, setPieces] = useState<GachaPiece[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [look, setLook] = useState<GachaLook | null>(null)
  const [rolling, setRolling] = useState(false)
  const [noLook, setNoLook] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchGachaPieces().then(({ data, error }) => {
      if (cancelled) return
      setPieces(data)
      setLoadError(error)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // ปิดด้วย Esc · ล็อกการเลื่อนหน้าหลังป๊อปอัป · ย้ายโฟกัสเข้าป๊อปอัป
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panelRef.current?.focus()
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      if (timer.current) clearTimeout(timer.current)
    }
  }, [onClose])

  function roll() {
    if (!pieces || rolling) return
    const next = rollLook(pieces)
    // ลดการเคลื่อนไหว = แสดงผลทันที
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setRolling(true)
    timer.current = setTimeout(
      () => {
        setRolling(false)
        setLook(next)
        setNoLook(!next)
      },
      reduced ? 0 : ROLL_MS,
    )
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="gacha-title">
      <div className="absolute inset-0 bg-ink/50" onClick={onClose} />
      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative flex max-h-[92vh] w-full max-w-lg flex-col overflow-y-auto rounded-t-hero bg-surface p-5 shadow-overlay outline-none sm:rounded-hero sm:p-6"
      >
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="text-body-sm font-semibold text-brand">กาชามิกซ์ชุด</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="focus-ring flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-ink transition hover:bg-sunken"
          >
            <XIcon size={20} weight="bold" />
          </button>
        </div>

        {look && !rolling ? (
          <LookResult look={look} onRoll={roll} />
        ) : (
          <div className="py-4 text-center">
            <h2 id="gacha-title" className="text-h2 font-bold text-ink">
              {rolling ? 'กำลังสุ่ม…' : 'สุ่มชิ้นจากหลายชุดมารวมเป็นลุคใหม่'}
            </h2>
            <p className="mx-auto mt-1 max-w-sm text-body-sm text-secondary">
              ระบบจะหยิบหัว ตัวบน ตัวล่าง หรืออุปกรณ์จากชุดต่างกันมาจับคู่ แล้วตั้งชื่อธีมให้ ชอบลุคไหนเช่าเป็นชิ้น ๆ ได้เลย
            </p>
            <Capsule rolling={rolling} />

            {loadError ? (
              <p className="text-body-sm text-secondary">ตอนนี้ยังเปิดกาชาไม่ได้ ({loadError})</p>
            ) : noLook ? (
              <p className="mb-3 text-body-sm text-secondary">
                ตอนนี้ร้านยังมีชิ้นที่ใช้สุ่มไม่พอจะประกอบเป็นลุค ลองกลับมาใหม่เร็ว ๆ นี้
              </p>
            ) : null}

            {!loadError && !noLook && (
              <button
                type="button"
                onClick={roll}
                disabled={!pieces || rolling}
                className="lift focus-ring inline-flex min-h-12 items-center justify-center rounded-full border border-line bg-brand px-8 text-base font-bold text-white active:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-50"
              >
                {!pieces ? 'กำลังเตรียมชิ้น…' : rolling ? 'กำลังสุ่ม…' : 'สุ่มเลย'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// แคปซูลกาชา: ครึ่งบนสีแบรนด์ ครึ่งล่างขาว · ระหว่างสุ่มเด้ง (ปิดเมื่อผู้ใช้ลดการเคลื่อนไหว)
function Capsule({ rolling }: { rolling: boolean }) {
  return (
    <div className="my-6 flex justify-center" aria-hidden>
      <div
        className={`h-24 w-24 overflow-hidden rounded-full border-2 border-ink ${rolling ? 'motion-safe:animate-bounce' : ''}`}
      >
        <div className="h-1/2 border-b-2 border-ink bg-brand" />
        <div className="h-1/2 bg-surface" />
      </div>
    </div>
  )
}

function LookResult({ look, onRoll }: { look: GachaLook; onRoll: () => void }) {
  return (
    <div>
      <p className="text-body-sm text-secondary">ลุคที่สุ่มได้</p>
      <h2 id="gacha-title" className="text-h2 font-bold text-ink">
        {look.name}
      </h2>

      <ul className="mt-4 space-y-2.5">
        {look.pieces.map((p) => {
          const image = p.imageUrl || p.coverImageUrl
          return (
            <li key={p.id} className="flex items-center gap-3 rounded-card border border-line p-2.5">
              <div className="h-16 w-16 flex-shrink-0 overflow-hidden rounded-control border border-line bg-sunken">
                {image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={image} alt={p.name} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center text-muted">
                    <ImageIcon size={24} />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-caption font-semibold text-brand">{PIECE_SLOT_LABEL[p.slot]}</p>
                <p className="truncate text-base font-bold text-ink">{p.name}</p>
                <Link
                  href={`/costumes/${encodeURIComponent(p.productId)}`}
                  className="focus-ring block truncate rounded-sm text-body-sm text-secondary underline-offset-2 hover:underline"
                >
                  จากชุด {p.productName}
                </Link>
              </div>
            </li>
          )
        })}
      </ul>

      <div className="mt-5 flex flex-col gap-2.5 sm:flex-row-reverse">
        <Link
          href={lookHref(look)}
          className="lift focus-ring inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-line bg-brand px-5 text-base font-bold text-white active:bg-brand-strong"
        >
          เช่าลุคนี้
        </Link>
        <button
          type="button"
          onClick={onRoll}
          className="lift focus-ring inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-5 text-base font-semibold text-ink"
        >
          <ArrowsClockwiseIcon size={18} weight="bold" />
          สุ่มใหม่
        </button>
      </div>
    </div>
  )
}
