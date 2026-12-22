'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import AuthLayout from '../components/auth/AuthLayout'
import AuthField from '../components/auth/AuthField'

const RESEND_SECONDS = 60

const ERROR_TEXT: Record<string, string> = {
  INVALID_EMAIL: 'รูปแบบอีเมลไม่ถูกต้อง',
  TOO_SOON: 'เพิ่งส่งลิงก์ไปเมื่อสักครู่ รอประมาณ 1 นาทีแล้วลองใหม่',
  SEND_FAILED: 'ส่งอีเมลไม่สำเร็จ ลองใหม่อีกครั้ง',
}

export default function ForgotPasswordForm({ initialEmail }: { initialEmail: string }) {
  const [email, setEmail] = useState(initialEmail)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  // นับถอยหลังก่อนกดส่งซ้ำได้ (ตรงกับ cooldown ฝั่งเซิร์ฟเวอร์)
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  async function send() {
    setError(null)
    setLoading(true)
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    }).catch(() => null)
    setLoading(false)

    if (!res) {
      setError('เชื่อมต่อไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่')
      return
    }
    if (!res.ok) {
      const { error: code } = await res.json().catch(() => ({ error: '' }))
      setError(ERROR_TEXT[code] ?? 'ระบบขัดข้อง ลองใหม่อีกครั้ง')
      return
    }
    setSentTo(email.trim())
    setCooldown(RESEND_SECONDS)
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    send()
  }

  return (
    <AuthLayout title="ลืมรหัสผ่าน?" subtitle="กรอกอีเมลที่ใช้สมัคร แล้วเราจะส่งลิงก์ตั้งรหัสผ่านใหม่ไปให้">
      {sentTo ? (
        <div className="space-y-5">
          {/* ข้อความเดียวกันไม่ว่าจะมีบัญชีหรือไม่ (ระบบไม่บอกว่าอีเมลไหนสมัครไว้) */}
          <p role="status" className="text-base leading-relaxed text-green-700">
            ถ้ามีบัญชีที่ใช้อีเมล <b className="break-all">{sentTo}</b> เราได้ส่งลิงก์ตั้งรหัสผ่านใหม่ไปแล้ว
            ตรวจสอบกล่องจดหมาย รวมถึงโฟลเดอร์สแปม ลิงก์ใช้ได้ภายใน 1 ชั่วโมง
          </p>
          {error && (
            <p role="alert" className="text-base text-red-600">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-4 pt-3">
            <button
              type="button"
              onClick={send}
              disabled={loading || cooldown > 0}
              className="lift focus-ring min-h-12 rounded-full border-[1.5px] border-ink bg-surface px-8 py-3 text-base font-semibold text-ink active:bg-sunken disabled:cursor-not-allowed disabled:opacity-40"
            >
              {loading ? 'กำลังส่ง...' : cooldown > 0 ? `ส่งอีกครั้งได้ใน ${cooldown} วินาที` : 'ส่งลิงก์อีกครั้ง'}
            </button>
            <button
              type="button"
              onClick={() => {
                setSentTo(null)
                setError(null)
              }}
              className="focus-ring min-h-11 rounded-sm text-base text-secondary underline underline-offset-2 hover:text-ink"
            >
              ใช้อีเมลอื่น
            </button>
          </div>
          <p className="text-center text-base text-gray-500">
            <Link href="/login" className="text-brand-strong underline">
              กลับไปหน้าเข้าสู่ระบบ
            </Link>
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <AuthField
            id="email"
            label="อีเมล"
            type="email"
            required
            autoComplete="email"
            placeholder="กรอกอีเมล"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          {error && (
            <p role="alert" className="text-base text-red-600">
              {error}
            </p>
          )}

          <div className="flex justify-center pt-3">
            <button
              type="submit"
              disabled={loading}
              className="lift lift-cta focus-ring min-h-12 rounded-full border-[1.5px] border-ink bg-brand px-14 py-3 text-[19px] font-bold text-on-brand active:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-40"
            >
              {loading ? 'กำลังส่ง...' : 'ส่งลิงก์ตั้งรหัสผ่านใหม่'}
            </button>
          </div>

          <p className="text-center text-base text-gray-500">
            นึกออกแล้ว?{' '}
            <Link href="/login" className="text-brand-strong underline">
              เข้าสู่ระบบ
            </Link>
          </p>
        </form>
      )}
    </AuthLayout>
  )
}
