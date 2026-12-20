import Link from 'next/link'
import Image from 'next/image'
import { EnvelopeSimpleIcon, PhoneIcon, SparkleIcon } from '@phosphor-icons/react/dist/ssr'

const PERKS = [
  'REAL-TIME AVAILABILITY',
  'FULL SET & PROPS',
  'ACCURATE SIZING',
  'ADVANCED BOOKING',
  'FAST SHIPPING',
  'FAST DEPOSIT REFUND',
]

const LINK_GROUPS = [
  {
    title: 'บริการ',
    links: [
      { href: '/costumes?category=cosplay', label: 'เช่าชุดคอสเพลย์' },
      { href: '/costumes?category=fancy', label: 'เช่าชุดแฟนซี' },
      { href: '/costumes?category=props_shoes', label: 'เช่าพร็อพเสริม / รองเท้า' },
      { href: '/costumes', label: 'สำรวจชุดทั้งหมด' },
    ],
  },
  {
    title: 'ช่วยเหลือ',
    links: [
      { href: '/events', label: 'อีเวนต์คอสเพลย์' },
      { href: '/orders', label: 'ติดตามออเดอร์' },
      { href: '/favorites', label: 'รายการโปรด' },
      { href: '/account', label: 'บัญชีของฉัน' },
    ],
  },
]

const footerLink =
  'rounded-sm underline decoration-transparent underline-offset-4 transition-colors hover:text-brand-mid hover:decoration-brand-mid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-mid'

export default function CustomerFooter() {
  return (
    // v4: footer พื้นดำ · แถบประกาศพื้น brand-mid ตัว ink (7.1:1) · ลิงก์ตัวเทาอ่อน ชี้แล้วเป็น brand-mid
    <footer className="mt-20 bg-ink text-white">
      {/* แถบจุดเด่นวิ่งวน — เนื้อหาซ้ำ 2 ชุดเพื่อให้วนต่อกันไม่มีรอยต่อ */}
      <div className="overflow-hidden border-y border-ink bg-brand-mid py-3" aria-label="จุดเด่นของ CosMate">
        <div className="marquee flex w-max">
          {[0, 1].map((copy) => (
            <ul key={copy} className="flex shrink-0 items-center" aria-hidden={copy === 1}>
              {PERKS.map((perk) => (
                <li key={perk} className="flex items-center whitespace-nowrap text-base font-bold tracking-wide text-ink">
                  <SparkleIcon size={16} weight="fill" className="mx-4 text-ink" aria-hidden />
                  {perk}
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>

      <div className="mx-auto grid max-w-7xl gap-10 px-4 pb-10 pt-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.5fr_1fr_1fr_1.2fr]">
        <div className="sm:col-span-2 lg:col-span-1">
          <Link href="/" aria-label="CosMate หน้าหลัก" className="inline-block">
            <Image src="/images/logo-v4.png" alt="CosMate" width={1144} height={274} className="h-14 w-auto" />
          </Link>
          <p className="mt-5 max-w-xs text-base leading-relaxed text-[#D4D4D4]">
            เช่าชุดคอสเพลย์/แฟนซีคุณภาพสูง ส่งตรงถึงบ้าน เพื่อทุกโอกาสพิเศษของคุณ
          </p>
        </div>

        {LINK_GROUPS.map((group) => (
          <nav key={group.title} aria-label={group.title}>
            <p className="mb-4 text-lg font-bold text-white">{group.title}</p>
            <ul className="space-y-3 text-base text-[#D4D4D4]">
              {group.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className={footerLink}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}

        <div>
          <p className="mb-4 text-lg font-bold text-white">ติดต่อเรา</p>
          <ul className="space-y-3 text-base text-[#D4D4D4]">
            <li>
              <a href="mailto:support@cosmate.com" className={`${footerLink} inline-flex items-center gap-2`}>
                <EnvelopeSimpleIcon size={18} className="shrink-0 text-brand-mid" />
                cosmaterental@gmail.com
              </a>
            </li>
            <li>
              <a href="tel:02333333" className={`${footerLink} inline-flex items-center gap-2`}>
                <PhoneIcon size={18} className="shrink-0 text-brand-mid" />
                02-333333
              </a>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-white/15">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-5 text-base text-[#BDBDBD] sm:flex-row sm:px-6">
          <p>© {new Date().getFullYear()} CosMate. All rights reserved.</p>
        </div>
      </div>
    </footer>
  )
}
