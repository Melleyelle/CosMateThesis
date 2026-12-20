'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react'
import Link from 'next/link'
import {
  ArrowCounterClockwiseIcon,
  ArrowLeftIcon,
  BookOpenIcon,
  CameraIcon,
  CardsIcon,
  CheckCircleIcon,
  CheckIcon,
  CoinIcon,
  CoinsIcon,
  CrownIcon,
  FilmSlateIcon,
  GameControllerIcon,
  GenderFemaleIcon,
  GenderMaleIcon,
  GhostIcon,
  HeartIcon,
  ImageIcon,
  LightningIcon,
  MagicWandIcon,
  MapPinIcon,
  MaskHappyIcon,
  MoneyIcon,
  MoonStarsIcon,
  PaletteIcon,
  PiggyBankIcon,
  RainbowIcon,
  ShuffleIcon,
  SparkleIcon,
  StudentIcon,
  TelevisionSimpleIcon,
  UserCircleIcon,
  UsersThreeIcon,
  WalletIcon,
  XIcon,
  type Icon,
} from '@phosphor-icons/react'
import { fetchCatalog, type CatalogCostume } from '@/utils/customer/fetchCatalog'
import { QUIZ_QUESTIONS, rankCostumes, type QuizAnswers, type QuizQuestion } from '@/utils/customer/costumeQuiz'
import { useMyMeasurements } from '@/utils/customer/sizeFit'
import { formatBaht } from '@/utils/dateUtils'

// ป๊อปอัปควิซช่วยเลือกชุด แบบกองการ์ด:
// คำถามละ 1 ใบ กดตัวเลือกแล้วการ์ดปลิวออกไปทางขวา ใบถัดไปขึ้นมาจากกอง · ย้อนกลับ การ์ดใบก่อนกลับเข้ามาจากทางขวา
// ตอบครบแล้วการ์ดผลลัพธ์คว่ำอยู่ระหว่างหาชุด แล้วพลิกเผยชุดที่เหมาะที่สุด
// ดึงรายการชุดตั้งแต่เปิดป๊อปอัป ระหว่างตอบคำถามจึงมักโหลดเสร็จแล้ว
// ท่าทางทั้งหมดอยู่ใน globals.css (.quiz-*) และมีทางเลือกสำหรับ prefers-reduced-motion

const QUESTION_ICONS: Record<string, Icon> = {
  source: TelevisionSimpleIcon,
  occasion: MapPinIcon,
  mood: MagicWandIcon,
  color: PaletteIcon,
  gender: UserCircleIcon,
  budget: WalletIcon,
}

const OPTION_ICONS: Record<string, Icon> = {
  'source.anime': BookOpenIcon,
  'source.game': GameControllerIcon,
  'source.screen': FilmSlateIcon,
  'source.none': SparkleIcon,
  'occasion.event': MaskHappyIcon,
  'occasion.party': GhostIcon,
  'occasion.school': StudentIcon,
  'occasion.photo': CameraIcon,
  'mood.cute': HeartIcon,
  'mood.cool': LightningIcon,
  'mood.elegant': CrownIcon,
  'mood.dark': MoonStarsIcon,
  'color.any': RainbowIcon,
  'gender.female': GenderFemaleIcon,
  'gender.male': GenderMaleIcon,
  'gender.any': UsersThreeIcon,
  'budget.500': CoinIcon,
  'budget.1000': CoinsIcon,
  'budget.1500': MoneyIcon,
  'budget.any': PiggyBankIcon,
}

// สีพื้นการ์ดวนตามลำดับข้อ (โทนอ่อนของ v4 ตัวอักษร ink ผ่าน AA ทุกสี)
const CARD_TONES = ['bg-brand-tint', 'bg-deco-yellow', 'bg-deco-lavender']
const toneOf = (i: number) => CARD_TONES[i % CARD_TONES.length]

// ถอดการ์ดที่ปลิวออกเมื่อแอนิเมชันจบ · ตัวจับเวลานี้เป็นแค่ตัวสำรอง (เผื่อ animationend ไม่มา)
const EXIT_FALLBACK_MS = 1200
const REVEAL_DELAY_MS = 900

type Leaving = { id: number; node: ReactNode; dir: 'left' | 'right' }

export default function CostumeQuiz({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<QuizAnswers>({})
  const [pickIndex, setPickIndex] = useState(0)
  const [catalog, setCatalog] = useState<CatalogCostume[] | null>(null)
  const [leaving, setLeaving] = useState<Leaving | null>(null)
  const [enter, setEnter] = useState<{ id: number; mode: 'in' | 'back' }>({
    id: 0,
    mode: 'in',
  })
  const [revealReady, setRevealReady] = useState(false)
  const { measurements } = useMyMeasurements()
  const panelRef = useRef<HTMLDivElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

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
      if (leaveTimer.current) clearTimeout(leaveTimer.current)
    }
  }, [onClose])

  const total = QUIZ_QUESTIONS.length
  const done = step >= total
  const ranked = useMemo(
    () => (done && catalog ? rankCostumes(catalog, answers, measurements) : null),
    [done, catalog, answers, measurements],
  )

  // ให้การ์ดคว่ำค้างไว้ครู่หนึ่งก่อนพลิก แม้รายการชุดจะโหลดเสร็จแล้ว
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setRevealReady(true), REVEAL_DELAY_MS)
    return () => {
      clearTimeout(t)
      setRevealReady(false)
    }
  }, [done])

  // การ์ดใบใหม่ขึ้นมาแล้ว ย้ายโฟกัสไปที่หัวข้อการ์ด (ปุ่มที่เพิ่งกดหายไปพร้อมใบเก่า)
  useEffect(() => {
    if (enter.id > 0) headingRef.current?.focus({ preventScroll: true })
  }, [enter.id])

  const throwCard = useCallback((node: ReactNode, dir: 'left' | 'right') => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current)
    setLeaving({ id: Date.now(), node, dir })
    leaveTimer.current = setTimeout(() => setLeaving(null), EXIT_FALLBACK_MS)
  }, [])

  const choose = (q: QuizQuestion, optionId: string) => {
    const nextAnswers = { ...answers, [q.id]: optionId }
    throwCard(<QuestionCard question={q} index={step} total={total} selectedId={optionId} />, 'right')
    setAnswers(nextAnswers)
    setStep((s) => s + 1)
    setPickIndex(0)
    setEnter((e) => ({ id: e.id + 1, mode: 'in' }))
  }

  const goBack = () => {
    setLeaving(null)
    setStep((s) => s - 1)
    setEnter((e) => ({ id: e.id + 1, mode: 'back' }))
  }

  const nextPick = () => {
    if (!ranked) return
    throwCard(<ResultCard pick={ranked[pickIndex]} isFirst={pickIndex === 0} hasMore={false} />, 'left')
    setPickIndex((i) => i + 1)
    setEnter((e) => ({ id: e.id + 1, mode: 'in' }))
  }

  const restart = () => {
    if (ranked?.[pickIndex]) {
      throwCard(<ResultCard pick={ranked[pickIndex]} isFirst={pickIndex === 0} hasMore={false} />, 'right')
    }
    setAnswers({})
    setStep(0)
    setPickIndex(0)
    setEnter((e) => ({ id: e.id + 1, mode: 'in' }))
  }

  const question = QUIZ_QUESTIONS[step]
  const enterClass = enter.id === 0 ? '' : enter.mode === 'back' ? 'quiz-back-in' : 'quiz-in'
  // จำนวนการ์ดที่ซ้อนอยู่ข้างหลัง (โชว์สูงสุด 2 ใบ) · หน้าผลลัพธ์เหลือกองเดียวบาง ๆ
  const peeks = done ? 0 : Math.min(2, total - step - 1)

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quiz-title"
    >
      <div className="absolute inset-0 bg-ink/50" onClick={onClose} />
      {/* กรอบนอกไม่ตัดขอบ ปุ่มปิดจึงลอยออกนอกมุมป๊อปอัปได้ (ตัวป๊อปอัปเองเลื่อนภายในได้) */}
      <div className="relative w-full max-w-lg">
        <div
          ref={panelRef}
          tabIndex={-1}
          className="relative flex h-[min(600px,calc(100dvh-4.5rem))] w-full flex-col overflow-y-auto overflow-x-hidden rounded-t-hero bg-surface px-4 pb-8 pt-5 shadow-overlay outline-none sm:rounded-hero sm:px-6 sm:pt-6"
        >
          {/* ความสูงป๊อปอัปคงที่ การ์ดทุกใบยืดเต็มพื้นที่นี้ ป๊อปอัปจึงไม่ขยับตามความยาวคำถาม */}
          <div className="quiz-stack flex-1">
            {/* ขอบการ์ดที่ยังไม่ได้ตอบ ซ้อนอยู่ข้างหลัง */}
            {[2, 1].map((depth) => (
              <div
                key={depth}
                aria-hidden
                className={`quiz-peek z-0 rounded-hero border-[1.5px] border-ink ${toneOf(step + depth)}`}
                style={{
                  transform: `translateY(${depth * 10}px) scale(${1 - depth * 0.045})`,
                  opacity: depth <= peeks ? 1 : 0,
                }}
              />
            ))}

            {!done ? (
              <div key={`q-${enter.id}`} className={`z-10 ${enterClass}`}>
                <QuestionCard
                  question={question}
                  index={step}
                  total={total}
                  selectedId={answers[question.id]}
                  onChoose={(optionId) => choose(question, optionId)}
                  headingRef={headingRef}
                />
              </div>
            ) : ranked && ranked.length === 0 && revealReady ? (
              <div key={`empty-${enter.id}`} className="quiz-in z-10">
                <div className="flex flex-col items-center justify-center rounded-hero border-[1.5px] border-ink bg-surface p-6 text-center">
                  <h2
                    id="quiz-title"
                    ref={headingRef}
                    tabIndex={-1}
                    className="text-h2 font-bold text-ink outline-none"
                  >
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
              </div>
            ) : pickIndex === 0 ? (
              <div key={`flip-${enter.id}`} className={`quiz-flip z-10 ${enterClass}`}>
                <div className="quiz-flip-inner quiz-stack" data-flipped={!!ranked && revealReady}>
                  <div className="quiz-face quiz-face-back" aria-hidden={!!ranked && revealReady}>
                    <CardBack />
                  </div>
                  {ranked && ranked.length > 0 && (
                    <div className="quiz-face quiz-face-front" aria-hidden={!revealReady}>
                      <ResultCard
                        pick={ranked[0]}
                        isFirst
                        hasMore={ranked.length > 1}
                        onNext={nextPick}
                        onRestart={restart}
                        headingRef={revealReady ? headingRef : undefined}
                        animate={revealReady}
                      />
                    </div>
                  )}
                </div>
              </div>
            ) : (
              ranked && (
                <div key={`r-${enter.id}`} className={`z-10 ${enterClass}`}>
                  <ResultCard
                    pick={ranked[pickIndex]}
                    isFirst={false}
                    hasMore={pickIndex < ranked.length - 1}
                    onNext={nextPick}
                    onRestart={restart}
                    headingRef={headingRef}
                    animate
                  />
                </div>
              )
            )}

            {leaving && (
              <div
                key={leaving.id}
                aria-hidden
                onAnimationEnd={(e) => e.target === e.currentTarget && setLeaving(null)}
                className={`z-20 ${leaving.dir === 'left' ? 'quiz-out-left' : 'quiz-out-right'}`}
              >
                {leaving.node}
              </div>
            )}
          </div>
        </div>
        {/* ปุ่มย้อนกับปุ่มปิดลอยที่มุมบนนอกป๊อปอัป (ซ้าย/ขวา) · มือถือ (bottom sheet) ลอยเหนือแผ่น */}
        {step > 0 && !done && (
          <button
            type="button"
            onClick={goBack}
            aria-label="ย้อนใบก่อน"
            className="lift focus-ring absolute -top-14 left-3 z-10 flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-ink bg-surface text-ink sm:-left-4 sm:-top-4"
          >
            <ArrowLeftIcon size={20} weight="bold" />
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิด"
          className="lift focus-ring absolute -top-14 right-3 z-10 flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-ink bg-surface text-ink sm:-right-4 sm:-top-4"
        >
          <XIcon size={20} weight="bold" />
        </button>
      </div>
    </div>
  )
}

function QuestionCard({
  question,
  index,
  total,
  selectedId,
  onChoose,
  headingRef,
}: {
  question: QuizQuestion
  index: number
  total: number
  selectedId?: string
  onChoose?: (optionId: string, index: number) => void
  headingRef?: Ref<HTMLHeadingElement>
}) {
  const QIcon = QUESTION_ICONS[question.id] ?? SparkleIcon
  const odd = question.options.length % 2 === 1

  return (
    <div className={`flex flex-col rounded-hero border-[1.5px] border-ink p-4 sm:p-5 ${toneOf(index)}`}>
      <div className="flex items-start gap-3">
        <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink bg-surface text-ink">
          <QIcon size={26} weight="duotone" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-caption font-bold text-secondary">
            การ์ด {index + 1}/{total}
          </p>
          <h2
            id={onChoose ? 'quiz-title' : undefined}
            ref={headingRef}
            tabIndex={-1}
            className="text-h2 font-bold text-ink outline-none"
          >
            {question.title}
          </h2>
        </div>
      </div>
      {question.note && <p className="mt-2 text-body-sm text-secondary">{question.note}</p>}

      {/* ตัวเลือกยืดเต็มส่วนที่เหลือของการ์ด แถวสูงเท่ากัน ข้อที่ตัวเลือกน้อยจึงไม่โหรง */}
      <div className="mt-4 grid flex-1 auto-rows-fr grid-cols-2 gap-2.5">
        {question.options.map((o, i) => {
          const selected = selectedId === o.id
          const OIcon = OPTION_ICONS[`${question.id}.${o.id}`]
          return (
            <button
              key={o.id}
              type="button"
              tabIndex={onChoose ? 0 : -1}
              onClick={() => onChoose?.(o.id, i)}
              aria-pressed={selected}
              className={`opt focus-ring relative flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-card px-3 py-3 text-center ${
                odd && i === question.options.length - 1 ? 'col-span-2 min-h-16 flex-row' : ''
              }`}
            >
              {selected && (
                <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-white">
                  <CheckIcon size={12} weight="bold" aria-hidden />
                </span>
              )}
              {o.swatches ? (
                <span className="flex -space-x-1.5" aria-hidden>
                  {o.swatches.map((c) => (
                    <span
                      key={c}
                      className="h-7 w-7 rounded-full border-[1.5px] border-ink"
                      style={{ background: c }}
                    />
                  ))}
                </span>
              ) : (
                OIcon && <OIcon size={32} weight="duotone" aria-hidden />
              )}
              <span className="text-base font-semibold leading-snug text-ink">{o.label}</span>
              {o.swatches && o.hint && <span className="sr-only">{o.hint}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// หลังการ์ด: โชว์ระหว่างหาชุด ก่อนพลิกเป็นผลลัพธ์
function CardBack() {
  return (
    <div
      className="dot-field flex min-h-[22rem] flex-col items-center justify-center rounded-hero border-[1.5px] border-ink bg-brand-soft p-6 text-center"
      aria-busy="true"
    >
      <span className="quiz-shuffle flex h-20 w-20 items-center justify-center rounded-card border-[1.5px] border-ink bg-surface text-ink">
        <ShuffleIcon size={40} weight="bold" aria-hidden />
      </span>
      <p className="mt-5 text-h2 font-bold text-ink">กำลังสับการ์ดหาชุดให้…</p>
      <p className="mt-1 text-body-sm text-ink">ตอบครบแล้ว รอแป๊บเดียว</p>
    </div>
  )
}

function ResultCard({
  pick,
  isFirst,
  hasMore,
  onNext,
  onRestart,
  headingRef,
  animate = false,
}: {
  pick: ReturnType<typeof rankCostumes>[number]
  isFirst: boolean
  hasMore: boolean
  onNext?: () => void
  onRestart?: () => void
  headingRef?: Ref<HTMLHeadingElement>
  animate?: boolean
}) {
  const { costume, reasons, fitSizes } = pick
  const subtitle = [costume.characterName, costume.seriesName].filter(Boolean).join(' · ')
  const interactive = !!onNext
  const delay = (d: number) => (animate ? ({ '--d': `${d}ms` } as CSSProperties) : undefined)

  return (
    <div className="flex flex-col rounded-hero border-[1.5px] border-ink bg-surface p-4 sm:p-5">
      <h2
        id={interactive ? 'quiz-title' : undefined}
        ref={headingRef}
        tabIndex={-1}
        className="flex items-center gap-2 text-h2 font-bold text-ink outline-none"
      >
        <SparkleIcon size={22} weight="fill" className="flex-shrink-0 text-brand" aria-hidden />
        {isFirst ? 'เจอแล้ว! ชุดนี้แหละที่ใช่' : 'งั้นลองชุดนี้ดูไหม'}
      </h2>

      <div className="mt-4 flex gap-4">
        <div className="relative aspect-[4/5] w-32 flex-shrink-0 overflow-hidden rounded-card border-[1.5px] border-ink bg-sunken sm:w-40">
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
            <span
              style={delay(120)}
              className={`${animate ? 'quiz-pop ' : ''}mt-2 inline-flex items-center gap-1 rounded-full border border-line bg-success-subtle px-2 py-0.5 text-caption font-bold text-success`}
            >
              <CheckCircleIcon size={14} weight="fill" aria-hidden />
              ไซส์ {fitSizes.join(', ')} พอดีกับคุณ
            </span>
          )}
        </div>
      </div>

      {reasons.length > 0 && (
        <div className="mt-4">
          <p className="text-body-sm font-semibold text-ink">ที่เลือกชุดนี้ให้ เพราะ</p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {reasons.map((r, i) => (
              <li
                key={r}
                style={delay(180 + i * 60)}
                className={`${animate ? 'quiz-pop ' : ''}rounded-full border border-ink bg-brand-tint px-3 py-1 text-body-sm text-ink`}
              >
                {r}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-auto flex flex-col gap-2.5 pt-5 sm:flex-row-reverse">
        <Link
          href={`/costumes/${encodeURIComponent(costume.id)}`}
          tabIndex={interactive ? undefined : -1}
          className="lift lift-cta focus-ring inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-ink bg-brand-strong px-5 text-base font-bold text-on-brand"
        >
          ดูชุดนี้เลย
        </Link>
        {hasMore && (
          <button
            type="button"
            onClick={onNext}
            className="lift focus-ring inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-ink bg-surface px-5 text-base font-semibold text-ink"
          >
            <CardsIcon size={18} weight="bold" aria-hidden />
            ขอใบอื่น
          </button>
        )}
        {interactive && (
          <button
            type="button"
            onClick={onRestart}
            className="focus-ring inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 text-base font-semibold text-secondary transition hover:text-ink"
          >
            <ArrowCounterClockwiseIcon size={16} weight="bold" aria-hidden />
            เริ่มใหม่
          </button>
        )}
      </div>
    </div>
  )
}
