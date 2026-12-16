import { useEffect, useState } from 'react'
import { createClient } from '@/utils/client'
import { useAuthUser } from '@/utils/customer/authUser'
import { riderAreaOk, type BookingSettings } from '@/utils/customer/bookingSettings'

// ส่งด่วนไรเดอร์ก่อนถึงหน้า checkout (หน้าชุด/ตะกร้า) ยังไม่รู้ที่อยู่จัดส่งจริง
//   · ร้านปิดไรเดอร์ → ไม่แสดง
//   · ล็อกอินและมีที่อยู่หลักนอกพื้นที่ → ไม่แสดง
//   · ยังไม่ล็อกอิน / ไม่มีที่อยู่หลัก / ที่อยู่หลักอยู่ในพื้นที่ → แสดง (หน้า checkout ตรวจกับที่อยู่จริงอีกครั้ง)
export function useRiderOffer(settings: BookingSettings): boolean {
  const { userId } = useAuthUser()
  const [saved, setSaved] = useState<{ userId: string; province: string | null } | null>(null)

  useEffect(() => {
    if (!userId || !settings.rider.enabled) return
    const supabase = createClient()
    if (!supabase) return
    let cancelled = false
    supabase
      .from('user_addresses')
      .select('province')
      .eq('user_id', userId)
      .eq('is_default', true)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setSaved({ userId, province: data?.province ?? null })
      })
    return () => {
      cancelled = true
    }
  }, [userId, settings.rider.enabled])

  if (!settings.rider.enabled) return false
  const province = saved && saved.userId === userId ? saved.province : null
  return !province || riderAreaOk(settings, province)
}
