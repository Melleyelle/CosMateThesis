'use client'

import { useCallback, useEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import {
  ArrowRightIcon,
  ArrowUUpLeftIcon,
  CalendarCheckIcon,
  DressIcon,
  FacebookLogoIcon,
  HighHeelIcon,
  MapPinIcon,
  MaskHappyIcon,
  PackageIcon,
  SparkleIcon,
  WalletIcon,
} from '@phosphor-icons/react'
import CustomerLayout from '@/app/components/customer/CustomerLayout'
import EmptyState from '@/app/components/EmptyState'
import CostumeGridCard, { CARD_MEDIA } from '@/app/components/customer/CostumeGridCard'
import Reveal from '@/app/components/Reveal'
import FitForYouSection from '@/app/components/customer/FitForYouSection'
import CostumeQuiz from '@/app/components/customer/CostumeQuiz'
import GachaDialog from '@/app/components/customer/GachaDialog'
import { fetchCatalog, type CatalogCostume } from '@/utils/customer/fetchCatalog'
import { DateBadge } from '@/app/components/customer/events/EventTile'
import { fetchEvents, isEventOngoing, type CalendarEvent } from '@/utils/customer/events'
import { parseISODate, todayISO } from '@/utils/dateUtils'
import { fetchSizeStock, type SizeStock } from '@/utils/sizeStock'

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties

// อยู่บนสุดของหน้าไหม — ใช้ตัดสินว่าให้ตัวละครบนแบนเนอร์ลอยทับ navbar ได้หรือไม่
function subscribeScroll(onChange: () => void) {
  window.addEventListener('scroll', onChange, { passive: true })
  return () => window.removeEventListener('scroll', onChange)
}
const isNearTop = () => window.scrollY < 16

export default function HomePage() {
  const [latest, setLatest] = useState<CatalogCostume[]>([])
  const [loading, setLoading] = useState(true)
  // null = กำลังโหลดจำนวนต่อไซส์ (การ์ดจองพื้นที่ไว้ก่อน)
  const [sizeStock, setSizeStock] = useState<Map<string, SizeStock[]> | null>(null)
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [eventsLoading, setEventsLoading] = useState(true)
  const [quizOpen, setQuizOpen] = useState(false)
  const closeQuiz = useCallback(() => setQuizOpen(false), [])
  const [gachaOpen, setGachaOpen] = useState(false)
  const closeGacha = useCallback(() => setGachaOpen(false), [])
  const nearTop = useSyncExternalStore(subscribeScroll, isNearTop, () => true)

  useEffect(() => {
    fetchCatalog(4).then(({ data }) => {
      setLatest(data)
      setLoading(false)
      fetchSizeStock(data.map((c) => c.id)).then(setSizeStock)
    })
    // แสดงเฉพาะงานที่ยังไม่จบ เรียงตามวันเริ่ม 4 งาน
    fetchEvents().then(({ events }) => {
      const today = todayISO()
      setEvents(
        events
          .filter((e) => e.endDate >= today)
          .sort((a, b) => a.startDate.localeCompare(b.startDate))
          .slice(0, 4),
      )
      setEventsLoading(false)
    })
  }, [])

  const steps = [
    { icon: CalendarCheckIcon, title: 'เลือกชุดและวันใช้งาน', text: 'ปฏิทินแสดงเฉพาะวันที่ชุดว่างจริง ไม่ต้องทักถามคิว' },
    { icon: WalletIcon, title: 'ชำระเงิน', text: 'ค่าเช่า + มัดจำ ซึ่งได้คืนหลังร้านตรวจชุดเรียบร้อย' },
    {
      icon: PackageIcon,
      title: `รับชุดก่อนวันงาน 1-2 วัน`,
      text: 'มีเวลาลองใส่ แต่งหน้า และเตรียมตัวแบบไม่รีบ',
    },
    { icon: ArrowUUpLeftIcon, title: 'ส่งคืนวันถัดไป', text: 'แพ็กใส่กล่องเดิมและจัดส่งคืนได้ทันที!' },
  ]

  return (
    <CustomerLayout>
      {/* design v4 (design-system-v4.md): ขาวดำเป็นโครง ม่วงเป็นจุดเน้น · เงาแข็งเฉพาะตอน hover (.lift) · ตัวห่อนี้ไม่มี position จึงไม่กระทบ layout หรือ z-index ของตัวละครบนแบนเนอร์ */}
      <div className="theme-v2 text-ink">
      {/* ===== Banner ===== */}
      {/* จอใหญ่: ปีกตัวละครล้นขอบการ์ดขึ้นไปทับขอบล่าง navbar เป็นลูกเล่น (เฉพาะตอนอยู่บนสุดของหน้า)
          พื้นม่วงอ่อน brand-soft = "พื้นรูปหลัก" ของ v4 · ขอบ ink 1px ให้เข้าชุดกับการ์ดอื่น */}
      <section className="relative">
        <div className="relative rounded-[28px] border border-line bg-gradient-to-b from-brand-soft to-brand-tint lg:min-h-[436px]">
          <div className="dot-field absolute inset-0 rounded-[28px] opacity-60" aria-hidden="true" />

          {/* ประกายวิบวับรอบตัวละคร */}
          <SparkleIcon weight="fill" size={26} className="twinkle absolute right-[46%] top-[18%] hidden text-surface lg:block" style={delay(0)} aria-hidden />
          <SparkleIcon weight="fill" size={20} className="twinkle absolute right-[6%] top-[12%] hidden text-brand-strong lg:block" style={delay(700)} aria-hidden />
          <SparkleIcon weight="fill" size={16} className="twinkle absolute bottom-[22%] right-[50%] hidden text-ink lg:block" style={delay(1400)} aria-hidden />

          {/* จอเล็ก: ข้อความจัดกลางกล่อง / จอใหญ่: ชิดซ้ายคู่กับตัวละครด้านขวา */}
          <div className="relative z-10 px-6 pt-10 text-center sm:px-12 sm:pt-14 lg:max-w-[52%] lg:px-16 lg:pb-14 lg:pt-16 lg:text-left">
            <h1 className="text-[32px] font-bold leading-[1.35] text-ink sm:text-[48px]">
              <span className="rise block font-extrabold" style={delay(0)}>เลือกตัวละครที่ใช่</span>
              <span className="rise block" style={delay(120)}>พร้อมออกไปสนุกกับ</span>
              <span className="rise block" style={delay(240)}>งานอีเวนต์ของคุณ</span>
            </h1>
            <p className="rise mx-auto mt-4 max-w-sm text-base leading-relaxed text-ink lg:mx-0" style={delay(380)}>
              เช่าชุดคอสเพลย์ ชุดแฟนซี และพร็อพที่ใช่
              <br />
              พร้อมไปสนุกกับทุกโมเมนต์ของคุณ
            </p>
            <div className="rise mt-8 flex flex-wrap justify-center gap-4 lg:justify-start" style={delay(500)}>
              <Link
                href="/costumes"
                className={`${ctaClass} h-14 px-9`}
              >
                ไปสำรวจชุด
              </Link>
              <a
                href="#pick-for-you"
                className={`${secondaryClass} h-14 px-8`}
              >
                ช่วยเลือกชุดให้คุณ
              </a>
            </div>
          </div>

          {/* ภาพตัวละคร — จอใหญ่ล้นขอบบนของการ์ดเหมือนในดีไซน์ */}
          <Image
            src="/images/dec-banner.png"
            alt="นางแบบสวมชุดคอสเพลย์โทนขาวม่วง"
            width={1368}
            height={982}
            priority
            sizes="(min-width: 1024px) 660px, 92vw"
            className={`hero-figure pointer-events-none relative mx-auto mt-6 w-[92%] select-none lg:absolute lg:bottom-0 lg:right-[3%] lg:mt-0 lg:w-[54%] ${
              nearTop ? 'lg:z-50' : ''
            }`}
          />
        </div>
      </section>

      {/* ===== หมวดชุด: 3 การ์ดเท่ากัน ===== */}
      <section className="mt-8">
        <div className="grid gap-5 sm:grid-cols-3">
          {CATEGORIES.map((c, i) => (
            <Reveal key={c.href} delay={i * 120}>
              <CategoryCard {...c} />
            </Reveal>
          ))}
        </div>
      </section>

      {/* ===== ชุดที่ใส่พอดีกับคุณ (เทียบสัดส่วนผู้ใช้กับช่วงสัดส่วนของแต่ละไซส์) ===== */}
      <FitForYouSection />

      {/* ===== ช่วยเลือกชุด: Quiz + กาชาปอง ===== */}
      <section id="pick-for-you" className="mt-20 scroll-mt-28">
        <Reveal>
          <div className="relative text-center">
            <h2 className="text-2xl font-bold text-ink sm:text-3xl">
              ยังไม่รู้จะคอสอะไรให้ <span className="text-brand">CosMate ช่วยเลือก!</span>
            </h2>
            <p className="mt-1 text-base text-secondary">
              ตอบคำถามสั้น ๆ หรือสุ่มตัวละครใหม่ แล้วค้นพบชุดที่เหมาะกับคุณ
            </p>
            <Image
              src="/images/page-top.png"
              alt=""
              width={490}
              height={852}
              className="wobble pointer-events-none absolute -bottom-[90px] right-[8%] z-0 hidden h-56 w-auto select-none lg:block"
            />
          </div>
        </Reveal>

        <div className="relative z-10 mt-8 grid gap-5 md:grid-cols-2">
          <Reveal delay={0}>
            <PickCard
              image="/images/banner-quiz.png"
              textLeft="57%"
              title={['ทำ Quiz', 'ค้นหาชุดที่ใช่!']}
              cta="เริ่มทำ Quiz"
              onClick={() => setQuizOpen(true)}
            />
          </Reveal>
          <Reveal delay={120}>
            <PickCard
              image="/images/banner-gashapon.png"
              textLeft="47%"
              title={['ใช้ดวงสุ่มกาชาปอง', 'ลุ้นชุดที่จะออกมา!']}
              cta="สุ่มกาชาปอง"
              onClick={() => setGachaOpen(true)}
            />
          </Reveal>
        </div>
        {quizOpen && <CostumeQuiz onClose={closeQuiz} />}
        {gachaOpen && <GachaDialog onClose={closeGacha} />}
      </section>

      {/* ===== วิธีการเช่า: เส้นทางซิกแซก ===== */}
      <section id="how-it-works" className="mt-24 scroll-mt-28">
        <Reveal className="text-center">
          <h2 className="text-2xl font-bold text-ink sm:text-3xl">
            เช่าชุดกับ CosMate ใน <span className="text-brand">4 สเต็ป</span>
          </h2>
          <p className="mt-1 text-xl font-medium text-muted sm:text-2xl">ง่ายกว่าที่คิด</p>
        </Reveal>

        <div className="relative mt-12">
          <svg
            className="absolute inset-x-0 top-0 hidden h-32 w-full text-brand-mid lg:block"
            viewBox="0 0 1000 128"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M125 32 C 250 32, 250 96, 375 96 S 500 32, 625 32 S 750 96, 875 96"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeDasharray="10 10"
              vectorEffect="non-scaling-stroke"
            />
          </svg>

          <ol className="relative grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
            {steps.map((step, i) => (
              <li key={step.title} className={i % 2 === 1 ? 'lg:mt-16' : ''}>
                <Reveal delay={i * 140}>
                  {/* ไม่ใช่ปุ่ม จึงวางราบ ไม่มี hover (v4: เงา/การขยับ = กดได้เท่านั้น) */}
                  <div className="flex flex-col items-center text-center">
                    <span className="flex h-16 w-16 items-center justify-center rounded-full bg-sunken text-ink">
                      <step.icon size={30} weight="regular" />
                    </span>
                    <span className="mt-4 text-4xl font-extrabold leading-none text-brand tabular-nums">
                      0{i + 1}
                    </span>
                    <p className="mt-3 text-lg font-bold text-ink">{step.title}</p>
                    <p className="mt-1 max-w-[240px] text-base leading-relaxed text-secondary">{step.text}</p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ===== อีเวนต์ที่กำลังจะมาถึง (ข้อมูลตัวอย่างชุดเดียวกับปฏิทินหน้าชุด) ===== */}
      <section className="mt-24">
        {/* ลำดับสายตา: หัวข้อ → รายการงาน → Facebook · มาสคอตแสดงเฉพาะจอใหญ่ รายการชิดขอบขวาของหน้า */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center">
          <Image
            src="/images/dec-1.png"
            alt=""
            width={432}
            height={868}
            className="wobble mx-auto hidden h-80 w-auto select-none lg:block xl:h-96"
          />

          <div className="min-w-0">
            <Reveal>
              <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
                <h2 className="text-2xl font-bold text-ink sm:text-3xl">อีเวนต์ที่กำลังจะมาถึง</h2>
                <SeeAllLink href="/events">ดูอีเวนต์เพิ่มเติม</SeeAllLink>
              </div>
            </Reveal>

            {eventsLoading ? (
              <div className="divide-y divide-line-subtle rounded-card border border-line" aria-busy="true" aria-label="กำลังโหลด">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-4 px-4 py-3">
                    <div className="h-20 w-20 flex-shrink-0 animate-pulse rounded-control bg-sunken" />
                    <div className="flex-1 space-y-2">
                      <div className="h-5 w-3/5 animate-pulse rounded bg-sunken" />
                      <div className="h-4 w-2/5 animate-pulse rounded bg-sunken" />
                    </div>
                  </div>
                ))}
              </div>
            ) : events.length === 0 ? (
              <p className="rounded-card border border-line px-4 py-10 text-center text-base text-secondary">
                ยังไม่มีอีเวนต์ในช่วงนี้
              </p>
            ) : (
              <ul className="divide-y divide-line-subtle overflow-hidden rounded-card border border-line bg-surface">
                {events.map((ev, i) => (
                  <li key={ev.id}>
                    <Reveal delay={i * 100}>
                      <EventRow event={ev} />
                    </Reveal>
                  </li>
                ))}
              </ul>
            )}

            {/* ปุ่มยังไม่ผูกการทำงาน — รอลิงก์เพจ Facebook ของร้าน */}
            <Reveal className="mt-4 flex justify-end">
              <button
                type="button"
                className={`${secondaryClass} min-h-11 w-full gap-2 px-5 sm:w-auto`}
              >
                <FacebookLogoIcon size={22} weight="fill" className="text-[#1877F2]" />
                ติดตามข่าวสารบน Facebook
              </button>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ===== ชุดมาใหม่ ===== */}
      <section className="mt-24">
        <Reveal>
          <div className="mb-6 flex items-end justify-between gap-4">
            <h2 className="text-2xl font-bold text-ink sm:text-3xl">ชุดมาใหม่</h2>
            <SeeAllLink href="/costumes">ดูทั้งหมด</SeeAllLink>
          </div>
        </Reveal>
        {loading ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4" aria-busy="true" aria-label="กำลังโหลด">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="overflow-hidden rounded-card border border-line">
                <div className={`${CARD_MEDIA} animate-pulse border-b border-line bg-sunken`} />
                <div className="space-y-2 p-3">
                  <div className="h-4 w-1/2 animate-pulse rounded bg-sunken" />
                  <div className="h-5 w-4/5 animate-pulse rounded bg-sunken" />
                  <div className="h-5 w-1/3 animate-pulse rounded bg-sunken" />
                </div>
              </div>
            ))}
          </div>
        ) : latest.length === 0 ? (
          <EmptyState
            className="rounded-card border border-line bg-surface"
            title="ชุดสวย ๆ กำลังเดินทางมา"
            description="ร้านกำลังเตรียมชุดใหม่ให้เลือกอยู่ แวะกลับมาดูอีกทีเร็ว ๆ นี้นะ"
          />
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4">
            {latest.map((c, i) => (
              <Reveal key={c.id} delay={i * 100} className="h-full">
                <CostumeGridCard
                  variant="gumroad"
                  costume={c}
                  sizes={sizeStock ? (sizeStock.get(c.id) ?? []) : undefined}
                />
              </Reveal>
            ))}
          </div>
        )}
      </section>
      </div>
    </CustomerLayout>
  )
}

const CATEGORIES = [
  {
    href: '/costumes?category=cosplay',
    title: 'ชุดคอสเพลย์',
    text: 'ชุดตัวละครอนิเมะ เกม หรือซีรีส์แบบครบเซ็ต',
    icon: DressIcon,
  },
  {
    href: '/costumes?category=fancy',
    title: 'ชุดแฟนซี',
    text: 'ชุดสำหรับปาร์ตี้ธีมบริษัทหรืองานอีเวนต์',
    icon: MaskHappyIcon,
  },
  {
    href: '/costumes?category=props_shoes',
    title: 'พร็อพเสริม / รองเท้า',
    text: 'จัดเต็มทุกลุคด้วยพร็อพเสริมของร้านเรา',
    icon: HighHeelIcon,
  },
]

// ปุ่มตาม v4 ข้อ 3 · CTA: พื้นม่วง ขอบ 1.5px ตัวขาวหนา 19px (ตัวขาวบน brand ต้อง ≥ 19px) · กดค้าง = brand-strong
const ctaClass =
  'lift lift-cta focus-ring inline-flex items-center justify-center rounded-full border-[1.5px] border-ink bg-brand text-[19px] font-bold text-on-brand active:bg-brand-strong'
// ปุ่มรอง: พื้นขาว ขอบ 1.5px · กดค้าง = sunken
const secondaryClass =
  'lift focus-ring inline-flex items-center justify-center rounded-full border-[1.5px] border-ink bg-surface text-base font-semibold text-ink active:bg-sunken'

// ลิงก์ "ดูทั้งหมด" ข้างหัวข้อ section: ตัว ink + เส้นใต้ม่วงตอนชี้ (ไม่ใช่ปุ่ม จึงไม่มีเงา)
function SeeAllLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="focus-ring group inline-flex min-h-11 items-center gap-1 rounded-sm text-base font-semibold text-ink underline decoration-transparent decoration-[3px] underline-offset-[6px] transition-colors hover:decoration-brand"
    >
      {children}
      <ArrowRightIcon size={16} className="transition-transform group-hover:translate-x-1 motion-reduce:transform-none" aria-hidden />
    </Link>
  )
}

// การ์ดหมวด: วางราบ · ชี้แล้วยก + เงา (.lift) · วงไอคอนพื้น sunken แบบเดียวกับไทล์ "รับชุดยังไง" ของ v4
function CategoryCard({
  href,
  title,
  text,
  icon: Icon,
}: {
  href: string
  title: string
  text: string
  icon: typeof MaskHappyIcon
}) {
  return (
    <Link
      href={href}
      className="lift focus-ring flex h-full flex-col items-center rounded-card border border-line bg-surface px-5 py-6 text-center active:bg-sunken"
    >
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sunken text-ink">
        <Icon size={28} />
      </span>
      <h3 className="mt-3 text-lg font-bold text-ink">{title}</h3>
      <p className="mt-0.5 text-base text-secondary">{text}</p>
    </Link>
  )
}

// การ์ดภาพพื้นหลัง + ข้อความและปุ่มครึ่งขวา (การ์ดเองไม่มี hover)
// ปุ่ม Quiz เปิดป๊อปอัปควิซ · กาชาปองเปิดป๊อปอัปกาชามิกซ์ชุด
// ภาพแบนเนอร์มีหัวข้ออยู่ในภาพแล้ว (ขอบล่างของตัวหนังสือราว 54% ของความสูง)
// → หัวข้อ HTML เก็บไว้ให้โปรแกรมอ่านหน้าจอเท่านั้น · ปุ่มวางใต้ตัวหนังสือในภาพ ชิดซ้ายตรงกับตัวหนังสือ (textLeft)
// เปลี่ยนภาพแล้วตำแหน่งตัวหนังสือในภาพเปลี่ยน → ปรับ textLeft ให้ตรง
function PickCard({
  image,
  textLeft,
  title,
  cta,
  onClick,
}: {
  image: string
  textLeft: string
  title: [string, string]
  cta: string
  onClick?: () => void
}) {
  return (
    <div className="relative aspect-[1212/556] w-full overflow-hidden rounded-[24px] border border-line">
      <Image src={image} alt="" fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" />
      <p className="sr-only">
        {title[0]} {title[1]}
      </p>
      {/* ปุ่มเล็กกว่า 19px → พื้น brand-strong ให้ตัวขาวผ่าน 4.5:1 */}
      <button
        type="button"
        onClick={onClick}
        style={{ left: textLeft }}
        className="lift lift-cta focus-ring absolute top-[61%] inline-flex min-h-11 items-center rounded-full border-[1.5px] border-ink bg-brand-strong px-5 text-sm font-bold text-on-brand active:bg-brand-strong sm:px-6 sm:text-base"
      >
        {cta}
      </button>
    </div>
  )
}

// แถวในกรอบเดียว: hover เป็นพื้น sunken · วงโฟกัสอยู่ด้านในเพราะกรอบตัดขอบ (overflow-hidden)
function EventRow({ event }: { event: CalendarEvent }) {
  const weekday = (iso: string) => parseISODate(iso).toLocaleDateString('th-TH', { weekday: 'long' })
  return (
    <Link
      href={`/events/${event.id}`}
      className="flex items-center gap-4 px-4 py-3 outline-none transition-colors hover:bg-sunken focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
    >
      <DateBadge event={event} size="list" />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-lg font-bold text-ink">{event.name}</p>
        <p className="text-base text-secondary">
          {weekday(event.startDate)}
          {event.startDate !== event.endDate && ` – ${weekday(event.endDate)}`}
          {isEventOngoing(event) && <span className="font-semibold text-brand-strong"> · กำลังจัดอยู่</span>}
        </p>
        <p className="flex items-center gap-1 text-base text-secondary">
          <MapPinIcon size={16} className="flex-shrink-0 text-brand" aria-hidden />
          <span className="truncate">{event.location}</span>
        </p>
      </div>
    </Link>
  )
}