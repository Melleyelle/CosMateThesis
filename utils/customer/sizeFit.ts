'use client'

import { useCallback, useEffect, useState } from 'react'
import { useAuthUser } from '@/utils/customer/authUser'
import {
  EMPTY_MEASUREMENTS,
  fetchMyMeasurements,
  saveMyMeasurements,
  type Measurements,
} from '@/utils/customer/account'

// "ชุดที่พอดีกับคุณ" — เทียบสัดส่วนลูกค้ากับช่วงสัดส่วนของแต่ละไซส์ (size_charts)
// ใช้ทั้ง section หน้าหลักและตัวกรองหน้าค้นหาชุด จึงอยู่ที่เดียวกัน
//
// กติกา "พอดี":
//   · ทุกสัดส่วนที่ลูกค้ากรอก และไซส์นั้นระบุไว้ ต้องอยู่ในช่วงของไซส์
//   · สัดส่วนที่ไซส์ไม่ได้ระบุ → ข้าม (ไม่นับว่าไม่พอดี) · แต่ต้องเทียบได้อย่างน้อย 1 สัดส่วน ไม่งั้นถือว่าไม่รู้
//   · ไซส์ที่ระบุแค่ค่าเดียว (ไม่มีค่าสูงสุด) เผื่อ ±1 นิ้ว
//   · ไม่นับหมวดพร็อพ/รองเท้า (รองเท้าใช้ความยาวเท้า ไม่ใช่สัดส่วนตัว)

/** ช่วงสัดส่วนของไซส์หนึ่ง — รอบอก/เอว/สะโพกเป็นนิ้ว ส่วนสูงเป็นซม. (null = ไม่ระบุ) */
export type SizeRange = {
  chestMin: number | null
  chestMax: number | null
  waistMin: number | null
  waistMax: number | null
  hipMin: number | null
  hipMax: number | null
  heightMin: number | null
  heightMax: number | null
}

const SINGLE_VALUE_TOLERANCE_IN = 1

const num = (s: string) => {
  const n = Number(s)
  return s.trim() && Number.isFinite(n) ? n : null
}

/** กรอกสัดส่วนตัวไว้อย่างน้อย 1 ค่า (รอบอก/เอว/สะโพก) — ส่วนสูงอย่างเดียวบอกไซส์ชุดไม่ได้ */
export function hasBodyMeasurements(m: Measurements | null): m is Measurements {
  return !!m && [m.chestIn, m.waistIn, m.hipIn].some((v) => num(v) !== null)
}

// รอบตัว: มีทั้งต่ำสุด-สูงสุด = ต้องอยู่ในช่วง · มีค่าเดียว = เผื่อ ±1 นิ้ว · ไม่มีเลย = เทียบไม่ได้ (null)
function circumferenceFits(v: number | null, min: number | null, max: number | null): boolean | null {
  if (v === null || (min === null && max === null)) return null
  if (min !== null && max !== null && max > min) return v >= min && v <= max
  const at = (min ?? max)!
  return Math.abs(v - at) <= SINGLE_VALUE_TOLERANCE_IN
}

// ส่วนสูงแนะนำเป็นช่วงเปิดได้ (เช่น "160 ซม. ขึ้นไป")
function heightFits(v: number | null, min: number | null, max: number | null): boolean | null {
  if (v === null || (min === null && max === null)) return null
  return (min === null || v >= min) && (max === null || v <= max)
}

export function sizeFits(m: Measurements, r: SizeRange): boolean {
  const checks = [
    circumferenceFits(num(m.chestIn), r.chestMin, r.chestMax),
    circumferenceFits(num(m.waistIn), r.waistMin, r.waistMax),
    circumferenceFits(num(m.hipIn), r.hipMin, r.hipMax),
    heightFits(num(m.heightCm), r.heightMin, r.heightMax),
  ].filter((c): c is boolean => c !== null)
  return checks.length > 0 && checks.every(Boolean)
}

/** ไซส์ที่พร้อมเช่าและพอดีกับสัดส่วนนี้ (เรียงตามลำดับไซส์ของชุด) */
export function fitSizesOf(
  costume: { costumeCategory: string | null; rentableVariants: { size: string; range: SizeRange | null }[] },
  m: Measurements | null,
): string[] {
  if (!hasBodyMeasurements(m) || costume.costumeCategory === 'props_shoes') return []
  const sizes = costume.rentableVariants.filter((v) => v.range && sizeFits(m, v.range)).map((v) => v.size)
  return Array.from(new Set(sizes))
}

/** สรุปสัดส่วนสั้น ๆ เช่น "สูง 165 ซม. · อก 34″ · เอว 28″" */
export function measurementSummary(m: Measurements): string {
  return [
    m.heightCm && `สูง ${m.heightCm} ซม.`,
    m.chestIn && `อก ${m.chestIn}″`,
    m.waistIn && `เอว ${m.waistIn}″`,
    m.hipIn && `สะโพก ${m.hipIn}″`,
  ]
    .filter(Boolean)
    .join(' · ')
}

// ---------- เก็บสัดส่วน: บัญชี (ล็อกอินแล้ว) + เครื่องนี้ (ยังไม่ล็อกอินก็ใช้ได้) ----------

const LOCAL_KEY = 'cosmate:measurements'

function readLocal(): Measurements | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as Partial<Measurements>
    return { ...EMPTY_MEASUREMENTS, ...v }
  } catch {
    return null
  }
}

function writeLocal(m: Measurements) {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(m))
  } catch {
    // โหมดส่วนตัว/ปิด storage → ใช้ได้แค่ในหน้านี้
  }
}

// ล็อกอินแล้วใช้ค่าในบัญชีก่อน · บัญชียังว่างแต่เครื่องนี้เคยกรอกไว้ (ตอนยังไม่ล็อกอิน) → ย้ายขึ้นบัญชีให้
async function loadMeasurements(userId: string | null): Promise<Measurements | null> {
  const local = readLocal()
  if (!userId) return local
  const saved = await fetchMyMeasurements()
  if (hasBodyMeasurements(saved)) return saved
  if (hasBodyMeasurements(local)) {
    await saveMyMeasurements(local)
    return local
  }
  return saved
}

/** สัดส่วนของผู้ใช้คนนี้ · loaded = รู้ผลแล้ว (มีหรือไม่มี) · save บันทึกทั้งเครื่องนี้และบัญชี (ถ้าล็อกอิน) */
export function useMyMeasurements() {
  const { userId, ready } = useAuthUser()
  const [measurements, setMeasurements] = useState<Measurements | null>(null)
  const [loadedFor, setLoadedFor] = useState<string | null | undefined>(undefined)

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    loadMeasurements(userId).then((m) => {
      if (cancelled) return
      setMeasurements(m)
      setLoadedFor(userId)
    })
    return () => {
      cancelled = true
    }
  }, [ready, userId])

  const save = useCallback(
    async (m: Measurements): Promise<string | null> => {
      writeLocal(m)
      setMeasurements(m)
      return userId ? saveMyMeasurements(m) : null
    },
    [userId],
  )

  return { measurements, loaded: ready && loadedFor === userId, save, loggedIn: !!userId }
}
