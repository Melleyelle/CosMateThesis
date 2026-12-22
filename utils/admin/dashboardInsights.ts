// ตัวเลขของ dashboard ที่ตอบ "ดูแล้วจะทำอะไรต่อ" (docs: dashboard-requirements)
// คำนวณจากข้อมูลที่ fetchDashboard() โหลดมาแล้วทั้งหมด ไม่ยิง query เพิ่ม
import type { DashboardData } from '@/utils/admin/fetchDashboard'
import { returnByDate } from '@/utils/admin/orderOps'
import { addDays } from '@/utils/dateUtils'

// กลับถึงร้านแล้วแต่ยังตรวจสภาพไม่เสร็จ
const BACK_NOT_CHECKED = ['returned', 'inspecting'] as const

const isIn = <T extends string>(list: readonly T[], v: string): v is T => (list as readonly string[]).includes(v)

// ---------------------------------------------------------------------------
// ทุกสัปดาห์ — เงิน
// ---------------------------------------------------------------------------

// มัดจำที่ร้านถืออยู่ = เงินของลูกค้า ต้องเตรียมไว้โอนคืน
//   ออเดอร์ที่จ่ายแล้วแต่ยังไม่ปิด → มัดจำเต็ม · ตรวจเสร็จรอโอน → ยอดคืนจริง (หักแล้ว)
export function depositsHeld(data: DashboardData, today: string, days = 7) {
  let held = 0
  let pendingNow = 0
  let dueSoon = 0
  const soon = addDays(today, days)
  for (const o of data.orders) {
    // คืนค่าสินค้าที่รอโอน (Step 44) ไม่ใช่มัดจำ แต่เป็นเงินที่ต้องโอนออกเหมือนกัน
    if (o.goodsRefundStatus === 'pending' || o.goodsRefundStatus === 'failed') {
      pendingNow += o.goodsRefundAmount
    }
    if (o.refundStatus === 'pending' || o.refundStatus === 'failed') {
      const amount = o.refundAmount ?? 0
      held += amount
      pendingNow += amount
      continue
    }
    if (o.refundStatus || !['paid', 'shipped', 'active', 'returned', 'inspecting'].includes(o.status)) continue
    held += o.depositTotal
    // กลับถึงร้านแล้ว หรือครบกำหนดคืนภายในช่วงนี้ → ต้องโอนคืนเร็ว ๆ นี้ (ยอดเต็มก่อนหัก)
    const returnBy = returnByDate(o)
    if (isIn(BACK_NOT_CHECKED, o.status) || (returnBy && returnBy <= soon && o.status !== 'paid')) dueSoon += o.depositTotal
  }
  return { held, pendingNow, dueSoon: dueSoon + pendingNow }
}

