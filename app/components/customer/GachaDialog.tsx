'use client'

import { useEffect, useRef, useState, type CSSProperties, type Ref } from 'react'
import Link from 'next/link'
import { ArrowsClockwiseIcon, HandTapIcon, ImageIcon, XIcon } from '@phosphor-icons/react'
import { fetchGachaPieces, lookHref, rollLook, type GachaLook, type GachaPiece } from '@/utils/customer/gacha'
import { PIECE_SLOT_LABEL } from '@/utils/pieceSlots'

// ป๊อปอัปกาชามิกซ์ชุด (หน้าหลัก) แบบตู้กาชาปอง:
// หมุนปุ่มบนตู้ → ลูกในโดมกระเด้ง → ลูกหนึ่งกลิ้งออกจากช่องมาด้านหน้า → แตะลูก → ลูกแยกฝา
// พร้อมลำแสง แฟลช คอนเฟตตี → เผยลุคที่ประกอบจากชิ้นของหลายชุด + ชื่อธีม → ไปหน้าเช่าลุคนี้
// ท่าทางทั้งหมดอยู่ใน globals.css (.gacha-*) · ลดการเคลื่อนไหว = ขั้นตอนเดิมแต่สลับด้วยการเฟด

type Stage = 'idle' | 'crank' | 'drop' | 'ready' | 'open' | 'result'

// เวลาของแต่ละขั้น (ms) · [ปกติ, ลดการเคลื่อนไหว]
const T = {
  crank: [850, 0],
  drop: [950, 250],
  shake: [380, 0],
  split: [650, 250],
} as const

// สีฝาล่างของลูก (ฝาบนเป็นพลาสติกใส)
const CAPSULE_COLORS = ['#706ED3', '#F783AC', '#FFD43B', '#63E6BE', '#74C0FC', '#FFA94D', '#A796FE']

// ลูกที่กองอยู่ก้นโดม: [x, y, องศา, สี]
const DOME_CAPSULES: [number, number, number, string][] = [
  [92, 176, -70, '#F783AC'],
  [124, 178, -23, '#63E6BE'],
  [154, 180, 24, '#A796FE'],
  [66, 151, -69, '#FFD43B'],
  [98, 153, -22, '#FFA94D'],
  [132, 150, 25, '#706ED3'],
  [166, 152, -68, '#74C0FC'],
  [54, 128, -21, '#F783AC'],
  [86, 125, 26, '#63E6BE'],
  [120, 127, -67, '#A796FE'],
  [154, 124, -20, '#FFD43B'],
  [186, 126, 27, '#FFA94D'],
  [76, 104, -66, '#706ED3'],
  [112, 101, -19, '#74C0FC'],
  [148, 103, 28, '#F783AC'],
]

// คอนเฟตตี: กระจายรอบวงแบบกำหนดตายตัว (ไม่สุ่มตอน render จะได้ไม่กระพริบ)
const CONFETTI = Array.from({ length: 36 }, (_, i) => {
  const angle = (i / 36) * Math.PI * 2 + (i % 3) * 0.2
  const dist = 110 + ((i * 47) % 90)
  return {
    dx: Math.round(Math.cos(angle) * dist),
    dy: Math.round(Math.sin(angle) * dist * 0.8 - 60),
    r: ((i * 83) % 540) - 270,
    delay: (i % 6) * 25,
    color: CAPSULE_COLORS[i % CAPSULE_COLORS.length],
    shape: i % 3, // 0 สี่เหลี่ยมยาว · 1 วงกลม · 2 สี่เหลี่ยม
  }
})

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

export default function GachaDialog({ onClose }: { onClose: () => void }) {
  const [pieces, setPieces] = useState<GachaPiece[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [stage, setStage] = useState<Stage>('idle')
  const [look, setLook] = useState<GachaLook | null>(null)
  const [noLook, setNoLook] = useState(false)
  const [color, setColor] = useState(CAPSULE_COLORS[0])
  const [spin, setSpin] = useState(0) // เปลี่ยนทุกครั้งที่หมุน ให้แอนิเมชันเล่นใหม่
  const [burst, setBurst] = useState(0) // เปลี่ยนทุกครั้งที่ลูกแตก ให้คอนเฟตตีเล่นใหม่
  const [burstAt, setBurstAt] = useState({ x: 0, y: 0 }) // จุดที่ลูกแตก (พิกัดในป๊อปอัป)
  const panelRef = useRef<HTMLDivElement>(null)
  const capsuleRef = useRef<HTMLButtonElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms))
  }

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
    const pending = timers.current
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      pending.forEach(clearTimeout)
    }
  }, [onClose])

  // ลูกออกมาแล้ว โฟกัสที่ลูก (กด Enter เปิดได้) · เผยลุคแล้ว โฟกัสที่ชื่อลุค
  useEffect(() => {
    if (stage === 'ready') capsuleRef.current?.focus({ preventScroll: true })
    if (stage === 'result') headingRef.current?.focus({ preventScroll: true })
  }, [stage])

  function crank() {
    if (!pieces || (stage !== 'idle' && stage !== 'result')) return
    const next = rollLook(pieces)
    if (!next) {
      setNoLook(true)
      return
    }
    const rm = reducedMotion() ? 1 : 0
    setLook(next)
    setColor(CAPSULE_COLORS[Math.floor(Math.random() * CAPSULE_COLORS.length)])
    setSpin((s) => s + 1)
    setStage('crank')
    later(() => setStage('drop'), T.crank[rm])
    later(() => setStage('ready'), T.crank[rm] + T.drop[rm])
  }

  function open() {
    if (stage !== 'ready') return
    const rm = reducedMotion() ? 1 : 0
    setStage('open')
    later(() => {
      // วัดจุดกลางลูกเทียบกับป๊อปอัป คอนเฟตตีจะได้พุ่งจากลูกพอดี
      const cap = capsuleRef.current?.getBoundingClientRect()
      const panel = panelRef.current
      if (cap && panel) {
        const box = panel.getBoundingClientRect()
        setBurstAt({
          x: cap.left + cap.width / 2 - box.left,
          y: cap.top + cap.height / 2 - box.top + panel.scrollTop,
        })
      }
      setBurst((b) => b + 1)
    }, T.shake[rm])
    later(() => setStage('result'), T.shake[rm] + T.split[rm])
  }

  const busy = stage === 'crank' || stage === 'drop' || stage === 'open'
  const showCapsule = stage === 'drop' || stage === 'ready' || stage === 'open'

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gacha-title"
    >
      <div className="absolute inset-0 bg-ink/50" onClick={onClose} />
      {/* กรอบนอกไม่ตัดขอบ ปุ่มปิดจึงลอยออกนอกมุมป๊อปอัปได้ */}
      <div className="relative w-full max-w-lg">
        <div
          ref={panelRef}
          tabIndex={-1}
          className="relative flex h-[min(620px,calc(100dvh-4.5rem))] w-full flex-col overflow-y-auto overflow-x-hidden rounded-t-hero bg-surface px-4 pb-6 pt-6 shadow-overlay outline-none sm:rounded-hero sm:px-6"
        >
          {stage === 'result' && look ? (
            <LookResult look={look} color={color} headingRef={headingRef} onRoll={crank} />
          ) : (
            <>
              <div className="text-center">
                <h2 id="gacha-title" className="text-h2 font-bold text-ink">
                  {stage === 'ready' ? 'ได้ลูกแล้ว! แตะเพื่อเปิด' : stage === 'open' ? 'ลุ้น ๆ …' : 'กาชามิกซ์ชุด'}
                </h2>
                <p className="mt-1 text-body-sm text-secondary">
                  {stage === 'ready' || stage === 'open' ? 'ข้างในคือลุคที่มิกซ์จากหลายชุด' : 'หมุนตู้ ลุ้นชิ้นจากหลายชุดมารวมเป็นลุคใหม่'}
                </p>
              </div>

              {/* ตู้ + ลูกที่ออกมา */}
              <div className="relative mx-auto mt-2 flex flex-1 items-center">
                <div className="relative h-[330px] w-[240px]">
                  <div className={`gacha-dim ${showCapsule ? 'opacity-30 blur-[2px]' : ''}`}>
                    <Machine spin={stage === 'crank' ? spin : 0} />
                  </div>

                  {/* ปุ่มหมุน (ทับตำแหน่งปุ่มบนตู้) */}
                  {!showCapsule && (
                    <button
                      type="button"
                      onClick={crank}
                      disabled={!pieces || busy || !!loadError}
                      aria-label="หมุนตู้กาชา"
                      className="focus-ring absolute left-[122px] top-[242px] h-14 w-14 rounded-full disabled:cursor-not-allowed"
                    />
                  )}

                  {stage === 'open' && (
                    <>
                      <div
                        key={`rays-${burst}`}
                        aria-hidden
                        className="gacha-rays pointer-events-none absolute left-1/2 top-[175px] -ml-[200px] -mt-[200px] h-[400px] w-[400px] rounded-full"
                      />
                      {burst > 0 && (
                        <div
                          key={`flash-${burst}`}
                          aria-hidden
                          className="gacha-flash pointer-events-none absolute left-1/2 top-[175px] -ml-[90px] -mt-[90px] h-[180px] w-[180px] rounded-full"
                        />
                      )}
                    </>
                  )}

                  {showCapsule && (
                    <div
                      key={`cap-${spin}`}
                      className="gacha-drop absolute left-1/2 top-[175px] -ml-[75px] -mt-[75px]"
                      style={{ '--fx': '-35px', '--fy': '101px' } as CSSProperties}
                    >
                      <button
                        ref={capsuleRef}
                        type="button"
                        onClick={open}
                        disabled={stage !== 'ready'}
                        aria-label="เปิดลูกกาชา"
                        className={`focus-ring block h-[150px] w-[150px] rounded-full ${
                          stage === 'ready' ? 'gacha-idle cursor-pointer' : stage === 'open' ? 'gacha-shake' : ''
                        }`}
                      >
                        <Capsule color={color} open={stage === 'open' && burst > 0} />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 text-center">
                {loadError ? (
                  <p className="text-body-sm text-secondary">ตอนนี้ยังเปิดกาชาไม่ได้ ({loadError})</p>
                ) : noLook ? (
                  <p className="text-body-sm text-secondary">ตอนนี้ร้านยังมีชิ้นที่ใช้สุ่มไม่พอจะประกอบเป็นลุค ลองกลับมาใหม่เร็ว ๆ นี้</p>
                ) : stage === 'ready' || stage === 'open' ? (
                  <button
                    type="button"
                    onClick={open}
                    disabled={stage === 'open'}
                    className="lift lift-cta focus-ring inline-flex min-h-12 items-center justify-center gap-2 rounded-full border-[1.5px] border-ink bg-brand-strong px-8 text-base font-bold text-on-brand disabled:opacity-50"
                  >
                    <HandTapIcon size={20} weight="bold" aria-hidden />
                    เปิดลูก
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={crank}
                    disabled={!pieces || busy}
                    className="lift lift-cta focus-ring inline-flex min-h-12 items-center justify-center gap-2 rounded-full border-[1.5px] border-ink bg-brand-strong px-8 text-base font-bold text-on-brand disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ArrowsClockwiseIcon size={20} weight="bold" aria-hidden />
                    {!pieces ? 'กำลังเติมลูกกาชา…' : busy ? 'กำลังหมุน…' : 'หมุนเลย'}
                  </button>
                )}
              </div>
            </>
          )}

          {/* คอนเฟตตีพุ่งจากจุดที่ลูกแตก ค้างต่อถึงหน้าผลลัพธ์ */}
          {burst > 0 && (stage === 'open' || stage === 'result') && (
            <div
              key={`confetti-${burst}`}
              aria-hidden
              className="pointer-events-none absolute z-20 h-0 w-0"
              style={{ left: burstAt.x, top: burstAt.y }}
            >
              {CONFETTI.map((c, i) => (
                <span
                  key={i}
                  className={`gacha-confetti absolute -ml-1 -mt-1 border border-ink ${
                    c.shape === 0 ? 'h-4 w-2 rounded-[2px]' : c.shape === 1 ? 'h-2.5 w-2.5 rounded-full' : 'h-3 w-3'
                  }`}
                  style={
                    {
                      background: c.color,
                      '--dx': `${c.dx}px`,
                      '--dy': `${c.dy}px`,
                      '--r': `${c.r}deg`,
                      '--delay': `${c.delay}ms`,
                    } as CSSProperties
                  }
                />
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="ปิด"
          className="lift focus-ring absolute -top-14 right-3 z-30 flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-ink bg-surface text-ink sm:-right-4 sm:-top-4"
        >
          <XIcon size={20} weight="bold" />
        </button>
      </div>
    </div>
  )
}

// ตู้กาชาปอง (เวกเตอร์แบน เส้นขอบ ink) · viewBox 240×330
function Machine({ spin }: { spin: number }) {
  return (
    <svg viewBox="0 0 240 330" width="240" height="330" aria-hidden className="block overflow-visible">
      <defs>
        <clipPath id="gacha-dome-clip">
          <circle cx="120" cy="104" r="89" />
        </clipPath>
      </defs>

      {/* ขา */}
      <rect x="52" y="314" width="34" height="12" rx="4" fill="#181818" />
      <rect x="154" y="314" width="34" height="12" rx="4" fill="#181818" />

      {/* โดมใส + ลูกข้างใน */}
      <circle cx="120" cy="104" r="92" fill="#F7F3FF" />
      <g clipPath="url(#gacha-dome-clip)">
        {DOME_CAPSULES.map(([x, y, r, c], i) => (
          <g
            key={`${i}-${spin}`}
            className={spin ? 'gacha-jiggle' : undefined}
            style={
              {
                '--jx': `${((i * 37) % 11) - 5}px`,
                '--jy': `${-((i * 53) % 14) - 6}px`,
                animationDelay: `${(i % 4) * 40}ms`,
              } as CSSProperties
            }
          >
            <g transform={`translate(${x} ${y}) rotate(${r}) scale(0.33) translate(-50 -50)`}>
              <CapsuleParts color={c} />
            </g>
          </g>
        ))}
      </g>
      <circle cx="120" cy="104" r="92" fill="none" stroke="#181818" strokeWidth="3" />
      {/* แสงสะท้อนบนกระจก */}
      <path d="M58 68 A72 72 0 0 1 98 30" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" />
      <path d="M50 92 L51 86" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" />

      {/* คอตู้ */}
      <rect x="54" y="186" width="132" height="16" rx="6" fill="#181818" />

      {/* ตัวตู้ */}
      <rect x="36" y="198" width="168" height="120" rx="20" fill="#706ED3" stroke="#181818" strokeWidth="3" />
      <rect x="58" y="210" width="124" height="26" rx="13" fill="#fff" stroke="#181818" strokeWidth="2" />
      <text x="120" y="228" textAnchor="middle" fontSize="14" fontWeight="800" letterSpacing="3" fill="#181818">
        GACHA
      </text>

      {/* ช่องลูกตก */}
      <rect x="56" y="250" width="58" height="52" rx="12" fill="#181818" />
      <rect x="62" y="256" width="46" height="24" rx="7" fill="#5E5BC8" stroke="#181818" strokeWidth="2" />

      {/* ช่องหยอดเหรียญ */}
      <rect x="186" y="252" width="9" height="26" rx="4" fill="#181818" />

      {/* ปุ่มหมุน */}
      <g key={spin} className={spin ? 'gacha-knob-turn' : undefined}>
        <circle cx="150" cy="270" r="26" fill="#fff" stroke="#181818" strokeWidth="3" />
        <rect x="126" y="264" width="48" height="12" rx="6" fill="#A796FE" stroke="#181818" strokeWidth="2.5" />
        <circle cx="150" cy="270" r="5" fill="#181818" />
      </g>
    </svg>
  )
}

// ลูกกาชาในพิกัด 100×100: ฝาบนพลาสติกใส (เห็นเงาของข้างใน) · ฝาล่างสีทึบ · ขอบล็อกตรงรอยต่อ
function CapsuleParts({ color }: { color: string }) {
  return (
    <>
      <g className="gacha-cap-top">
        <path d="M6 50 A44 44 0 0 1 94 50 Z" fill="#fff" fillOpacity="0.75" />
        <path d="M6 50 A44 44 0 0 1 94 50 Z" fill={color} fillOpacity="0.22" />
        {/* เงาของในลูก */}
        <path d="M50 24 L55 38 L69 40 L58 48 L42 48 L31 40 L45 38 Z" fill="#181818" fillOpacity="0.14" />
        <path d="M20 38 A34 34 0 0 1 40 18" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
        <path d="M6 50 A44 44 0 0 1 94 50" fill="none" stroke="#181818" strokeWidth="3.5" />
      </g>
      <g className="gacha-cap-bottom">
        <path d="M6 50 A44 44 0 0 0 94 50 Z" fill={color} stroke="#181818" strokeWidth="3.5" />
        <path
          d="M22 66 A30 30 0 0 0 36 80"
          fill="none"
          stroke="#fff"
          strokeOpacity="0.55"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <rect x="3" y="45" width="94" height="10" rx="5" fill={color} stroke="#181818" strokeWidth="3" />
      </g>
    </>
  )
}

function Capsule({ color, open }: { color: string; open: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className={`h-full w-full overflow-visible ${open ? 'gacha-open' : ''}`} aria-hidden>
      <CapsuleParts color={color} />
    </svg>
  )
}

function LookResult({
  look,
  color,
  headingRef,
  onRoll,
}: {
  look: GachaLook
  color: string
  headingRef: Ref<HTMLHeadingElement>
  onRoll: () => void
}) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="text-center">
        <p className="gacha-item text-body-sm font-semibold text-secondary">ลุคที่สุ่มได้</p>
        <h2
          id="gacha-title"
          ref={headingRef}
          tabIndex={-1}
          className="gacha-title-pop mx-auto mt-1 inline-block rounded-card border-[1.5px] border-ink px-4 py-2 text-[26px] font-bold leading-tight text-ink outline-none"
          style={{ background: `color-mix(in srgb, ${color} 30%, white)` }}
        >
          {look.name}
        </h2>
      </div>

      <ul className="mt-5 space-y-2.5">
        {look.pieces.map((p, i) => {
          const image = p.imageUrl || p.coverImageUrl
          return (
            <li
              key={p.id}
              className="gacha-item flex items-center gap-3 rounded-card border-[1.5px] border-ink p-2.5"
              style={{ '--d': `${350 + i * 110}ms` } as CSSProperties}
            >
              <div className="h-16 w-16 flex-shrink-0 overflow-hidden rounded-control border border-ink bg-sunken">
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
                <p className="text-caption font-bold text-brand-strong">{PIECE_SLOT_LABEL[p.slot]}</p>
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

      <div className="mt-auto flex flex-col gap-2.5 pt-5 sm:flex-row-reverse">
        <Link
          href={lookHref(look)}
          className="lift lift-cta focus-ring inline-flex min-h-11 flex-1 items-center justify-center rounded-full border-[1.5px] border-ink bg-brand-strong px-5 text-base font-bold text-on-brand"
        >
          เช่าลุคนี้
        </Link>
        <button
          type="button"
          onClick={onRoll}
          className="lift focus-ring inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-ink bg-surface px-5 text-base font-semibold text-ink"
        >
          <ArrowsClockwiseIcon size={18} weight="bold" aria-hidden />
          หมุนอีกครั้ง
        </button>
      </div>
    </div>
  )
}
