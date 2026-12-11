'use client'

import { useSyncExternalStore } from 'react'
import { getAuthState, subscribeAuthUser } from '@/utils/customer/authUser'

// ตะกร้าสินค้าซื้อขาด (Step 44) แยกจากตะกร้าเช่า: ไม่มีวันที่ ไม่ผูกกับรอบเช่า
// เก็บแค่ id + จำนวน · ราคาและสต็อกอ่านจากฐานข้อมูลใหม่ทุกครั้ง ฐานข้อมูลตรวจซ้ำตอนสร้างออเดอร์ (create_order)

export const MAX_QTY_PER_LINE = 10 // ต้องตรงกับ order_purchases.qty (1–10)
export const MAX_GOODS_LINES = 20 // ต้องตรงกับ add_order_purchases

const STORAGE_PREFIX = 'cosmate:cart-goods:'

export type GoodsLine = { consumableId: string; qty: number }

function storageKey(): string | null {
  const { userId } = getAuthState()
  return userId ? STORAGE_PREFIX + userId : null
}

function clampQty(qty: unknown): number {
  const n = Math.floor(Number(qty))
  return Number.isFinite(n) ? Math.min(MAX_QTY_PER_LINE, Math.max(1, n)) : 1
}

function read(): GoodsLine[] {
  const key = storageKey()
  if (!key) return []
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(stored)) return []
    const seen = new Set<string>()
    return stored.flatMap((v) => {
      const id = v && typeof v === 'object' ? (v as GoodsLine).consumableId : null
      if (typeof id !== 'string' || !id || seen.has(id)) return []
      seen.add(id)
      return [{ consumableId: id, qty: clampQty((v as GoodsLine).qty) }]
    })
  } catch {
    return []
  }
}

type State = { lines: GoodsLine[]; ready: boolean }
const SERVER_STATE: State = { lines: [], ready: false }
const subscribers = new Set<() => void>()
let snapshot: { userId: string | null; state: State } | null = null

function publish(lines: GoodsLine[] = read()) {
  const { userId, ready } = getAuthState()
  snapshot = { userId, state: { lines, ready } }
  subscribers.forEach((notify) => notify())
}

function write(lines: GoodsLine[]) {
  const key = storageKey()
  if (!key) return
  try {
    window.localStorage.setItem(key, JSON.stringify(lines))
  } catch {}
  publish(lines)
}

function onStorage(event: StorageEvent) {
  if (event.key === null || event.key === storageKey()) publish()
}

let unsubscribeAuth: (() => void) | null = null

function subscribe(notify: () => void) {
  subscribers.add(notify)
  if (subscribers.size === 1) {
    window.addEventListener('storage', onStorage)
    unsubscribeAuth = subscribeAuthUser(() => publish())
  }
  return () => {
    subscribers.delete(notify)
    if (subscribers.size === 0) {
      window.removeEventListener('storage', onStorage)
      unsubscribeAuth?.()
      unsubscribeAuth = null
    }
  }
}

function getSnapshot(): State {
  const { userId, ready } = getAuthState()
  if (!snapshot || snapshot.userId !== userId || snapshot.state.ready !== ready) {
    snapshot = { userId, state: { lines: read(), ready } }
  }
  return snapshot.state
}

export function useGoodsCart(): State {
  return useSyncExternalStore(subscribe, getSnapshot, () => SERVER_STATE)
}

// เพิ่มจำนวนเข้าบรรทัดเดิมถ้ามีอยู่แล้ว · ไม่เกิน MAX_QTY_PER_LINE และไม่เกินสต็อกที่เห็นตอนนี้
// 'capped' = เพิ่มได้ไม่ครบตามที่ขอ (ชนเพดาน) · 'full' = เพิ่มไม่ได้เลย
export function addGoods(consumableId: string, qty: number, stock: number): 'added' | 'capped' | 'full' | 'login' {
  if (!storageKey()) return 'login'
  const lines = read()
  const limit = Math.min(MAX_QTY_PER_LINE, Math.max(0, Math.floor(stock)))
  const current = lines.find((l) => l.consumableId === consumableId)
  const have = current?.qty ?? 0
  if (!current && lines.length >= MAX_GOODS_LINES) return 'full'
  const next = Math.min(limit, have + Math.max(1, Math.floor(qty)))
  if (next <= have) return 'full'
  write(
    current
      ? lines.map((l) => (l.consumableId === consumableId ? { ...l, qty: next } : l))
      : [...lines, { consumableId, qty: next }],
  )
  return next - have < qty ? 'capped' : 'added'
}

export function setGoodsQty(consumableId: string, qty: number) {
  write(read().map((l) => (l.consumableId === consumableId ? { ...l, qty: clampQty(qty) } : l)))
}

export function removeGoods(consumableIds: string[]) {
  const drop = new Set(consumableIds)
  write(read().filter((l) => !drop.has(l.consumableId)))
}

// ส่งรายการซื้อไป checkout ทาง URL: ?goods=id:qty,id:qty
export function encodeGoods(lines: GoodsLine[]): string {
  return lines.map((l) => `${l.consumableId}:${l.qty}`).join(',')
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function decodeGoods(value: string | null): GoodsLine[] {
  if (!value) return []
  const unique = new Map<string, GoodsLine>()
  for (const entry of value.split(',')) {
    const [id, qty] = entry.split(':')
    if (!id || !UUID.test(id)) continue
    unique.set(id, { consumableId: id, qty: clampQty(qty) })
  }
  return Array.from(unique.values()).slice(0, MAX_GOODS_LINES)
}
