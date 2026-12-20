'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/utils/client'
import AuthLayout from '../components/auth/AuthLayout'
import AuthField from '../components/auth/AuthField'

// แปลงข้อความ error ของ Supabase ตอนตั้งรหัสผ่านเป็นภาษาไทย
function translateResetError(message: string) {
  if (message.includes('should be different')) return 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม'
  if (message.includes('at least')) return 'รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร'
  return message
}

export default function ResetPasswordForm({ tokenHash }: { tokenHash: string }) {
  const router = useRouter()
  const supabase = createClient()

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [linkDead, setLinkDead] = useState(!tokenHash)
  // token ใช้ได้ครั้งเดียว: ยืนยันแล้วได้ session → ถ้าตั้งรหัสไม่ผ่าน (เช่น ซ้ำรหัสเดิม) รอบหน้าข้ามไปตั้งรหัสเลย
  const [verified, setVerified] = useState(false)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)

    if (password.length < 8) {
      setError('รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร')
      return
    }
    if (password !== confirmPassword) {
      setError('รหัสผ่านทั้งสองช่องไม่ตรงกัน')
      return
    }
    if (!supabase) {
      setError('Supabase ยังไม่ได้ถูกตั้งค่าใน environment ของโปรเจค')
      return
    }

    setLoading(true)
    // ยืนยัน token ตอนกดบันทึก ไม่ใช่ตอนเปิดหน้า — โปรแกรมสแกนลิงก์ในอีเมลบางตัวเปิดลิงก์ก่อน token จะได้ไม่ถูกใช้ทิ้ง
    if (!verified) {
      const { error } = await supabase.auth.verifyOtp({ type: 'recovery', token_hash: tokenHash })
      if (error) {
        setLoading(false)
        setLinkDead(true)
        setError('ลิงก์นี้หมดอายุหรือถูกใช้ไปแล้ว ขอลิงก์ใหม่อีกครั้ง')
        return
      }
      setVerified(true)
    }

    const { error } = await supabase.auth.updateUser({ password })
    setLoading(false)
    if (error) {
      setError(translateResetError(error.message))
      return
    }

    // ตั้งรหัสเสร็จแล้วอยู่ในสถานะล็อกอินเลย
    router.push('/')
    router.refresh()
  }

  if (linkDead) {
    return (
      <AuthLayout title="ลิงก์ใช้ไม่ได้" subtitle="ลิงก์ตั้งรหัสผ่านใหม่ใช้ได้ครั้งเดียวและหมดอายุภายใน 1 ชั่วโมง">
        <div className="space-y-5">
          <p role="alert" className="text-base text-red-600">
            {error ?? 'ไม่พบลิงก์ตั้งรหัสผ่าน เปิดลิงก์จากอีเมลอีกครั้ง หรือขอลิงก์ใหม่'}
          </p>
          <div className="flex justify-center pt-3">
            <Link
              href="/forgot-password"
              className="lift lift-cta focus-ring min-h-12 rounded-full border-[1.5px] border-ink bg-brand px-14 py-3 text-[19px] font-bold text-on-brand active:bg-brand-strong"
            >
              ขอลิงก์ใหม่
            </Link>
          </div>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="ตั้งรหัสผ่านใหม่" subtitle="กรอกรหัสผ่านใหม่ที่ต้องการใช้เข้าสู่ระบบ">
      <form onSubmit={handleSubmit} className="space-y-5">
        <AuthField
          id="password"
          label="รหัสผ่านใหม่"
          type="password"
          required
          autoComplete="new-password"
          placeholder="อย่างน้อย 8 ตัวอักษร"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        <AuthField
          id="confirm"
          label="ยืนยันรหัสผ่านใหม่"
          type="password"
          required
          autoComplete="new-password"
          placeholder="กรอกรหัสผ่านใหม่อีกครั้ง"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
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
            {loading ? 'กำลังบันทึก...' : 'บันทึกรหัสผ่านใหม่'}
          </button>
        </div>
      </form>
    </AuthLayout>
  )
}
