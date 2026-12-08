'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeftIcon, CheckCircleIcon, ImageIcon, XIcon } from '@phosphor-icons/react'
import { fetchCatalog, type CatalogCostume } from '@/utils/customer/fetchCatalog'
import { QUIZ_QUESTIONS, rankCostumes, type QuizAnswers } from '@/utils/customer/costumeQuiz'
import { hasBodyMeasurements, useMyMeasurements } from '@/utils/customer/sizeFit'
import { formatBaht } from '@/utils/dateUtils'

// ป๊อปอัปควิซช่วยเลือกชุด: ตอบทีละข้อ (กดตัวเลือกแล้วไปข้อถัดไปเลย) → แสดงชุดที่เหมาะที่สุด 1 ชุด
// ดึงรายการชุดตั้งแต่เปิดป๊อปอัป ระหว่างตอบคำถามจึงมักโหลดเสร็จแล้ว
export default function CostumeQuiz({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<QuizAnswers>({})
  const [pickIndex, setPickIndex] = useState(0)
  const [catalog, setCatalog] = useState<CatalogCostume[] | null>(null)
  const { measurements } = useMyMeasurements()
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    fetchCatalog().then(({ data }) => {
      if (!cancelled) setCatalog(data)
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
    }
  }, [onClose])

  const done = step >= QUIZ_QUESTIONS.length
  const ranked = useMemo(
    () => (done && catalog ? rankCostumes(catalog, answers, measurements) : null),
    [done, catalog, answers, measurements],
  )

  const choose = (questionId: string, optionId: string) => {
    setAnswers((a) => ({ ...a, [questionId]: optionId }))
    setStep((s) => s + 1)
    setPickIndex(0)
  }

  const restart = () => {
    setAnswers({})
    setStep(0)
    setPickIndex(0)
  }

  const question = QUIZ_QUESTIONS[step]

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="quiz-title">
      <div className="absolute inset-0 bg-ink/50" onClick={onClose} />
      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative flex max-h-[92vh] w-full max-w-lg flex-col overflow-y-auto rounded-t-hero bg-surface p-5 shadow-overlay outline-none sm:rounded-hero sm:p-6"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          {step > 0 && !done ? (
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              className="focus-ring -ml-2 inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-body-sm font-semibold text-secondary transition hover:text-ink"
            >
              <ArrowLeftIcon size={16} weight="bold" />
              ข้อก่อนหน้า
            </button>
          ) : (
            <p className="text-body-sm font-semibold text-brand">{done ? 'ผลลัพธ์' : 'ช่วยเลือกชุด'}</p>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="focus-ring flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-ink transition hover:bg-sunken"
          >
            <XIcon size={20} weight="bold" />
          </button>
        </div>

        {!done ? (
          <>
            <div className="mb-1 flex items-center gap-3">
              <p className="text-body-sm text-secondary">
                ข้อ {step + 1} จาก {QUIZ_QUESTIONS.length}
              </p>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken" aria-hidden>
                <div
                  className="h-full rounded-full bg-brand transition-[width] duration-300"
                  style={{ width: `${(step / QUIZ_QUESTIONS.length) * 100}%` }}
                />
              </div>
            </div>
            <h2 id="quiz-title" className="mt-2 text-h2 font-bold text-ink">
              {question.title}
            </h2>
            {question.note && <p className="mt-1 text-body-sm text-secondary">{question.note}</p>}

            <div className="mt-4 grid gap-2.5" key={question.id}>
              {question.options.map((o) => {
                const selected = answers[question.id] === o.id
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => choose(question.id, o.id)}
                    aria-pressed={selected}
                    className={`focus-ring flex min-h-14 w-full flex-col items-start justify-center rounded-control border px-4 py-2.5 text-left transition ${
                      selected ? 'border-brand bg-brand-subtle' : 'border-line bg-surface hover:bg-sunken'
                    }`}
                  >
                    <span className="text-base font-semibold text-ink">{o.label}</span>
                    {o.hint && <span className="text-body-sm text-secondary">{o.hint}</span>}
                  </button>
                )
              })}
            </div>

            {step === 0 && (
              <p className="mt-4 text-body-sm text-secondary">
                {hasBodyMeasurements(measurements)
                  ? 'เราจะดูไซส์ให้ด้วย โดยเทียบกับสัดส่วนที่คุณกรอกไว้'
                  : 'ถ้ากรอกสัดส่วนไว้ในหัวข้อ “ชุดที่ใส่พอดีกับคุณ” เราจะดูไซส์ให้ด้วย'}
              </p>
            )}
          </>
        ) : !ranked ? (
          <div className="py-10 text-center" aria-busy="true">
            <h2 id="quiz-title" className="text-h2 font-bold text-ink">
              กำลังหาชุดให้คุณ…
            </h2>
            <div className="mx-auto mt-4 h-1.5 w-40 animate-pulse rounded-full bg-sunken" />
          </div>
        ) : ranked.length === 0 ? (
          <div className="py-6 text-center">
            <h2 id="quiz-title" className="text-h2 font-bold text-ink">
              ตอนนี้ยังไม่มีชุดที่พร้อมให้เช่า
            </h2>
            <p className="mt-1 text-body-sm text-secondary">ร้านกำลังเพิ่มชุดใหม่ ลองกลับมาดูอีกครั้งนะ</p>
            <button
              type="button"
              onClick={onClose}
              className="lift focus-ring mt-5 inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-5 text-base font-semibold text-ink"
            >
              ปิด
            </button>
          </div>
        ) : (
          <QuizResult
            pick={ranked[pickIndex]}
            hasMore={pickIndex < ranked.length - 1}
            isFirst={pickIndex === 0}
            onNext={() => setPickIndex((i) => i + 1)}
            onRestart={restart}
          />
        )}
      </div>
    </div>
  )
}

function QuizResult({
  pick,
  hasMore,
  isFirst,
  onNext,
  onRestart,
}: {
  pick: ReturnType<typeof rankCostumes>[number]
  hasMore: boolean
  isFirst: boolean
  onNext: () => void
  onRestart: () => void
}) {
  const { costume, reasons, fitSizes } = pick
  const subtitle = [costume.characterName, costume.seriesName].filter(Boolean).join(' · ')

  return (
    <div>
      <h2 id="quiz-title" className="text-h2 font-bold text-ink">
        {isFirst ? 'ชุดนี้น่าจะเข้ากับคุณ' : 'ลองดูชุดนี้แทน'}
      </h2>

      <div className="mt-4 flex gap-4">
        <div className="relative aspect-[4/5] w-32 flex-shrink-0 overflow-hidden rounded-card border border-line bg-sunken sm:w-40">
          {costume.coverImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={costume.coverImageUrl} alt={costume.name} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-muted">
              <ImageIcon size={40} />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          {subtitle && <p className="truncate text-body-sm text-secondary">{subtitle}</p>}
          <p className="mt-0.5 line-clamp-3 text-lg font-bold leading-snug text-ink">{costume.name}</p>
          <p className="mt-2 text-base font-bold text-ink">
            {costume.minPrice != null ? `เริ่มต้น ${formatBaht(costume.minPrice)}` : 'ยังไม่ตั้งราคา'}
          </p>
          {fitSizes.length > 0 && (
            <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-line bg-success-subtle px-2 py-0.5 text-caption font-bold text-success">
              <CheckCircleIcon size={14} weight="fill" aria-hidden />
              ไซส์ {fitSizes.join(', ')} พอดีกับคุณ
            </span>
          )}
        </div>
      </div>

      {reasons.length > 0 && (
        <div className="mt-4 rounded-card border border-line bg-canvas p-4">
          <p className="text-body-sm font-semibold text-ink">ที่เลือกชุดนี้ให้ เพราะ</p>
          <ul className="mt-1.5 space-y-1">
            {reasons.map((r) => (
              <li key={r} className="flex items-start gap-2 text-body-sm text-secondary">
                <span className="mt-[0.55em] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-brand" aria-hidden />
                {r}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 flex flex-col gap-2.5 sm:flex-row-reverse">
        <Link
          href={`/costumes/${encodeURIComponent(costume.id)}`}
          className="lift focus-ring inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-line bg-brand px-5 text-base font-bold text-white active:bg-brand-strong"
        >
          ดูรายละเอียดชุด
        </Link>
        {hasMore && (
          <button
            type="button"
            onClick={onNext}
            className="lift focus-ring inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-5 text-base font-semibold text-ink"
          >
            ขอชุดอื่น
          </button>
        )}
        <button
          type="button"
          onClick={onRestart}
          className="focus-ring inline-flex min-h-11 items-center justify-center rounded-full px-4 text-base font-semibold text-secondary transition hover:text-ink"
        >
          เริ่มใหม่
        </button>
      </div>
    </div>
  )
}
