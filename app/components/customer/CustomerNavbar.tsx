'use client'

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  HeartIcon,
  ReceiptIcon,
  ShoppingBagIcon,
  SignOutIcon,
  StorefrontIcon,
  UserIcon,
} from '@phosphor-icons/react'
import { createClient } from '@/utils/client'
import { useCart } from '@/utils/customer/cart'
import { useGoodsCart } from '@/utils/customer/goodsCart'
import { useFavorites } from '@/utils/customer/favorites'
import { AVATAR_CHANGE_EVENT } from '@/utils/customer/account'
import CosMateLogo from './CosMateLogo'

const NAV_LINKS = [
  { href: '/', label: 'หน้าหลัก' },
  { href: '/costumes', label: 'สำรวจชุด' },
  { href: '/shop', label: 'สินค้า' },
  { href: '/events', label: 'อีเวนต์' },
]

export default function CustomerNavbar() {
  const router = useRouter()
  const pathname = usePathname()
  const { items: cartItems } = useCart()
  const { lines: goodsLines } = useGoodsCart()
  // ตะกร้านับทั้งรายการเช่าและสินค้าซื้อ (คนละที่เก็บ)
  const cartCount = cartItems.length + goodsLines.length
  const favorites = useFavorites()

  const [email, setEmail] = useState<string | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  // ไม่ได้ตั้งค่า Supabase = ไม่มีอะไรต้องรอโหลด แสดงเมนูแบบยังไม่ล็อกอินได้เลย
  const [noBackend] = useState(() => !createClient())
  const [authLoaded, setAuthLoaded] = useState(false)
  const ready = authLoaded || noBackend
  const [menuOpen, setMenuOpen] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  // เปลี่ยนหน้า → ปิดเมนูทั้งสอง (ปรับ state ระหว่าง render ตามแนวทางของ React แทนการใช้ effect)
  const [lastPath, setLastPath] = useState(pathname)
  if (pathname !== lastPath) {
    setLastPath(pathname)
    setMenuOpen(false)
    setNavOpen(false)
  }

  useEffect(() => {
    const supabase = createClient()
    if (!supabase) return

    async function load(user: { id: string; email?: string } | null) {
      setEmail(user?.email ?? null)
      if (user && supabase) {
        const [admin, profile] = await Promise.all([
          supabase.rpc('is_admin'),
          // ถ้ายังไม่มีคอลัมน์ avatar_url (ยังไม่ได้รัน Step 14) query จะ error → แสดงตัวอักษรแทน
          supabase.from('profiles').select('avatar_url').eq('id', user.id).maybeSingle(),
        ])
        setIsAdmin(admin.data === true)
        setAvatarUrl((!profile.error && profile.data?.avatar_url) || null)
      } else {
        setIsAdmin(false)
        setAvatarUrl(null)
      }
      setAuthLoaded(true)
    }

    supabase.auth.getUser().then(({ data }) => load(data.user))

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => load(session?.user ?? null), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  // อัปโหลด/ลบรูปในหน้าบัญชี → เปลี่ยนรูปบน navbar ทันทีโดยไม่ต้องรีเฟรช
  useEffect(() => {
    const onAvatarChange = (e: Event) => setAvatarUrl((e as CustomEvent<string | null>).detail)
    window.addEventListener(AVATAR_CHANGE_EVENT, onAvatarChange)
    return () => window.removeEventListener(AVATAR_CHANGE_EVENT, onAvatarChange)
  }, [])

  // เมนูมือถือเปิด → ล็อกการเลื่อนหน้าด้านหลัง · ขยายจอถึง md (เมนูหลักโผล่บนแถบ) → ปิดเมนูให้เอง
  useEffect(() => {
    if (!navOpen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const mq = window.matchMedia('(min-width: 768px)')
    const onChange = (e: MediaQueryListEvent) => e.matches && setNavOpen(false)
    mq.addEventListener('change', onChange)
    return () => {
      document.body.style.overflow = prev
      mq.removeEventListener('change', onChange)
    }
  }, [navOpen])

  useEffect(() => {
    if (!menuOpen) return
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [menuOpen])

  async function handleLogout() {
    const supabase = createClient()
    await supabase?.auth.signOut()
    setMenuOpen(false)
    router.replace('/')
    router.refresh()
  }

  const isActive = (href: string) => {
    if (href.includes('#')) return false
    return href === '/' ? pathname === '/' : pathname.startsWith(href)
  }

  // ปุ่มไอคอนไม่มีกรอบ: ขยับเล็กน้อยตอนชี้ (.nudge) · 44px ตาม touch target
  const iconButton =
    'nudge focus-ring relative flex h-11 w-10 items-center justify-center rounded-full text-ink sm:w-11'

  return (
    // ตัวละครบนแบนเนอร์หน้าแรกล้นขึ้นมาทับขอบ navbar ด้วย z-50 → ตอนเปิดเมนูโปรไฟล์ยก header ขึ้นเหนือรูป ไม่ให้เมนูโดนบัง
    // เปิดเมนูมือถือ → header เป็นพื้นขาวทึบต่อเนื่องกับแผงเมนูที่ทับเนื้อหาด้านล่าง
    // (backdrop-filter ซ้อนกันไม่ได้ แผงจึงเบลอเองไม่ได้ ต้องใช้พื้นทึบทั้งคู่)
    <header
      className={`sticky top-0 ${menuOpen || navOpen ? 'z-[60]' : 'z-40'} transition-colors duration-300 ${
        navOpen ? 'bg-surface' : 'bg-white/60 backdrop-blur-2xl backdrop-saturate-150'
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-4 sm:px-6">
        <Link href="/" aria-label="CosMate หน้าหลัก" className="flex-shrink-0">
          <CosMateLogo size="responsive" />
        </Link>

        <nav className="hidden flex-1 items-center justify-center gap-2 md:flex">
          {NAV_LINKS.map((link) => {
            const active = isActive(link.href)
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                // แท็บ/เมนู: ปกติ muted · ชี้ ink + พื้นจาง · เลือกแล้วเป็นแคปซูลดำ ตัวขาวหนา
                className={`focus-ring rounded-full px-5 py-2 text-base transition-colors ${
                  active ? 'bg-ink font-bold text-white' : 'font-medium text-muted hover:bg-ink/5 hover:text-ink'
                }`}
              >
                {link.label}
              </Link>
            )
          })}
        </nav>

        <div className="ml-auto flex items-center gap-0.5 sm:gap-1 md:ml-0">
          <Link href="/favorites" aria-label="รายการโปรด" className={iconButton}>
            <HeartIcon
              size={24}
              weight={isActive('/favorites') ? 'fill' : 'regular'}
              className={isActive('/favorites') ? 'text-brand' : undefined}
            />
            {favorites.length > 0 && <Badge count={favorites.length} />}
          </Link>
          <Link href="/cart" aria-label="ตะกร้า" className={iconButton}>
            <ShoppingBagIcon
              size={24}
              weight={isActive('/cart') ? 'fill' : 'regular'}
              className={isActive('/cart') ? 'text-brand' : undefined}
            />
            {cartCount > 0 && <Badge count={cartCount} />}
          </Link>

          {!ready ? (
            // ยังโหลดสถานะล็อกอินไม่เสร็จ → เว้นที่ไว้ก่อน ไม่ให้ลิงก์เข้าสู่ระบบโผล่แวบแล้วกลายเป็นอวาตาร์
            <div className="h-10 w-10" />
          ) : email ? (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen((o) => !o)
                  setNavOpen(false)
                }}
                aria-label="บัญชีของฉัน"
                aria-expanded={menuOpen}
                className="nudge focus-ring flex h-11 w-11 items-center justify-center overflow-hidden rounded-full border border-ink bg-brand-tint text-ink"
              >
                {avatarUrl ? (
                  <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="text-base font-bold uppercase">{email.charAt(0)}</span>
                )}
              </button>

              {menuOpen && (
                // v4: เงาแข็งสงวนไว้ให้ hover → เมนูลอยใช้เงานุ่ม (overlay) แทน
                <div className="absolute right-0 top-13 w-60 overflow-hidden rounded-2xl border border-ink bg-surface shadow-overlay">
                  <MenuLink href="/account" icon={<UserIcon size={18} />} label="บัญชีของฉัน" />
                  <MenuLink href="/orders" icon={<ReceiptIcon size={18} />} label="ออเดอร์ของฉัน" />
                  {isAdmin && (
                    <MenuLink href="/admin"icon={<StorefrontIcon size={18} />} label="หลังร้าน (แอดมิน)" />
                  )}
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="group flex w-full items-center gap-2 border-t border-[#E5E5E5] px-4 py-3 text-left text-base font-medium text-danger hover:bg-sunken"
                  >
                    <span className="flex items-center gap-2 transition-transform duration-150 group-hover:translate-x-1">
                      <SignOutIcon size={18} />
                      ออกจากระบบ
                    </span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Link
              href={`/login?next=${encodeURIComponent(pathname)}`}
              // "เข้าสู่ระบบ" เป็นปุ่มขาวขอบดำ — ไม่ให้ชนกับแคปซูลดำของเมนูที่เลือกอยู่
              className="lift focus-ring ml-1 inline-flex h-11 items-center whitespace-nowrap rounded-full border-[1.5px] border-ink bg-surface px-3 text-base font-semibold text-ink sm:px-4"
            >
              เข้าสู่ระบบ
            </Link>
          )}

          {/* ปุ่มแฮมเบอร์เกอร์: จอเล็กกว่า md หุบเมนูหลักไว้ในนี้ */}
          <button
            type="button"
            onClick={() => {
              setNavOpen((o) => !o)
              setMenuOpen(false)
            }}
            aria-label={navOpen ? 'ปิดเมนู' : 'เปิดเมนู'}
            aria-expanded={navOpen}
            aria-controls="mobile-nav"
            className={`${iconButton} md:hidden`}
          >
            <span className="burger" data-open={navOpen} aria-hidden>
              <span />
              <span />
            </span>
          </button>
        </div>
      </div>

      {/* เมนูหลักบนมือถือ */}
      {/* แสดงไว้ตลอดเพื่อให้มี motion ตอนเปิด/ปิด · ปิดอยู่ = inert กดหรือ tab เข้าไม่ได้ */}
      <nav
        id="mobile-nav"
        className="nav-panel absolute inset-x-0 top-full md:hidden"
        data-open={navOpen}
        inert={!navOpen}
      >
        <div>
          <ul className="h-dvh bg-surface px-6 pb-8 pt-2">
            {NAV_LINKS.map((link, i) => {
              const active = isActive(link.href)
              return (
                <li key={link.href} className="nav-item" style={{ '--i': i } as CSSProperties}>
                  <Link
                    href={link.href}
                    aria-current={active ? 'page' : undefined}
                    className={`focus-ring flex items-center gap-3 rounded-md py-2.5 text-xl leading-tight transition-colors ${
                      active ? 'font-bold text-brand' : 'font-medium text-muted hover:text-ink'
                    }`}
                  >
                    {link.label}
                    {active && <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden />}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      </nav>
    </header>
  )
}

function Badge({ count }: { count: number }) {
  return (
    <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-full border-2 border-white bg-brand-strong px-1 text-[11px] font-bold text-white tabular-nums">
      {count > 99 ? '99+' : count}
    </span>
  )
}

function MenuLink({ href, icon, label }: { href: string; icon: ReactNode; label: string }) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-2 px-4 py-2.5 text-base font-medium text-ink hover:bg-sunken"
    >
      <span className="flex items-center gap-2 transition-transform duration-150 group-hover:translate-x-1">
        {icon}
        {label}
      </span>
    </Link>
  )
}
