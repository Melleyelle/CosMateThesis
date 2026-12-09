// ประเภทชิ้นสำหรับกาชามิกซ์ชุด (product_inclusions.slot · SQL Step 42)
// full = ชุดตัวเดียว (เดรส จั๊มสูท) ใช้แทนตัวบน + ตัวล่าง
export type PieceSlot = 'head' | 'top' | 'bottom' | 'full' | 'prop'

export const PIECE_SLOTS: { value: PieceSlot; label: string; hint: string }[] = [
  { value: 'head', label: 'หัว / ผม', hint: 'วิก หมวก ที่คาดผม' },
  { value: 'top', label: 'ตัวบน', hint: 'เสื้อ เสื้อคลุม' },
  { value: 'bottom', label: 'ตัวล่าง', hint: 'กางเกง กระโปรง' },
  { value: 'full', label: 'ชุดตัวเดียว', hint: 'เดรส จั๊มสูท' },
  { value: 'prop', label: 'อุปกรณ์', hint: 'พร็อพถือ ของประกอบ' },
]

export const PIECE_SLOT_LABEL: Record<PieceSlot, string> = Object.fromEntries(
  PIECE_SLOTS.map((s) => [s.value, s.label]),
) as Record<PieceSlot, string>

export function isPieceSlot(value: unknown): value is PieceSlot {
  return typeof value === 'string' && PIECE_SLOTS.some((s) => s.value === value)
}
