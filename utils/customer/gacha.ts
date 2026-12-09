import { createClient } from '@/utils/client'
import { isPieceSlot, type PieceSlot } from '@/utils/pieceSlots'

// กาชามิกซ์ชุด: สุ่มชิ้นที่เปิดเช่าแยกจากชุดต่างกัน มาประกอบเป็นลุคใหม่ แล้วตั้งชื่อธีมจากแท็กธีมของชุดต้นทาง
// เช่น ตัวบนจากชุดย้อนยุค + หมวกจากชุดไซไฟ → "คาวบอยอวกาศ"
// เช่าจริงผ่านระบบเช่าแยกชิ้นเดิม (หน้า /gacha) · ชิ้นไม่ว่าง = ร้านหาของทดแทน (Step 41)

export type GachaPiece = {
  id: string // product_inclusions.id
  name: string
  imageUrl: string | null
  slot: PieceSlot
  productId: string
  productName: string
  coverImageUrl: string | null
  themes: string[]
  variants: { id: string; size: string }[]
}

export type GachaLook = { name: string; pieces: GachaPiece[] }

type Row = {
  id: string
  name: string
  image_url: string | null
  slot: string | null
  products: {
    id: string
    name: string
    status: string
    theme_tags: string[] | null
    cover_image_url: string | null
    product_variants: { id: string; size: string }[] | null
  } | null
}

// product_inclusions!product_id — ตารางนี้มี FK ไป products 2 เส้น (product_id + shoe_product_id) ต้องระบุเส้น
const COLUMNS = `
  id, name, image_url, slot,
  products!product_id ( id, name, status, theme_tags, cover_image_url, product_variants ( id, size ) )
`

function mapRows(rows: Row[]): GachaPiece[] {
  return rows.flatMap((r) => {
    const p = r.products
    if (!p || p.status !== 'active' || !isPieceSlot(r.slot)) return []
    const variants = p.product_variants ?? []
    if (variants.length === 0) return []
    return [
      {
        id: r.id,
        name: r.name,
        imageUrl: r.image_url,
        slot: r.slot,
        productId: p.id,
        productName: p.name,
        coverImageUrl: p.cover_image_url,
        themes: p.theme_tags ?? [],
        variants,
      },
    ]
  })
}

/** ชิ้นที่สุ่มได้ทั้งหมด: มีประเภทชิ้น เปิดเช่าแยก ไม่ใช่รองเท้าที่มากับชุด และชุดยังเปิดให้เช่า */
export async function fetchGachaPieces(): Promise<{ data: GachaPiece[]; error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { data: [], error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { data, error } = await supabase
    .from('product_inclusions')
    .select(COLUMNS)
    .not('slot', 'is', null)
    .not('rental_price', 'is', null)
    .is('shoe_product_id', null)
  if (error) {
    // ยังไม่ได้รัน SQL Step 42
    return { data: [], error: /slot/.test(error.message) ? 'ยังไม่ได้รัน SQL Step 42' : error.message }
  }
  return { data: mapRows((data ?? []) as unknown as Row[]), error: null }
}

/** ชิ้นตาม id (หน้า /gacha เปิดจากลิงก์) เรียงตามลำดับที่ขอ */
export async function fetchGachaPiecesByIds(ids: string[]): Promise<GachaPiece[]> {
  const supabase = createClient()
  if (!supabase || ids.length === 0) return []
  const { data, error } = await supabase
    .from('product_inclusions')
    .select(COLUMNS)
    .in('id', ids)
    .not('rental_price', 'is', null)
  if (error) return []
  const pieces = mapRows((data ?? []) as unknown as Row[])
  return ids.map((id) => pieces.find((p) => p.id === id)).filter((p): p is GachaPiece => !!p)
}

// ---------------------------------------------------------------------------
// ชื่อธีม = บทบาท (จากชิ้นหลัก) + ฉาก (จากอีกชิ้น) · คีย์ตรงกับ THEME_OPTIONS
// ---------------------------------------------------------------------------

const ROLES: Record<string, string[]> = {
  fantasy: ['อัศวิน', 'จอมเวท', 'เจ้าหญิง'],
  horror: ['แวมไพร์', 'แม่มด'],
  school: ['นักเรียน', 'ประธานนักเรียน'],
  historical: ['ซามูไร', 'คาวบอย', 'ขุนนาง'],
  sci_fi: ['นักบินอวกาศ', 'ไซบอร์ก'],
  idol: ['ไอดอล', 'นักร้อง'],
  anime: ['ฮีโร่'],
  game: ['นักผจญภัย'],
  movie: ['ตัวเอก'],
  series: ['ตัวเอก'],
}

const SETTINGS: Record<string, string[]> = {
  fantasy: ['แดนเวทมนตร์', 'ในเทพนิยาย'],
  horror: ['สายมืด', 'ยามเที่ยงคืน'],
  school: ['วัยเรียน', 'หลังเลิกเรียน'],
  historical: ['ย้อนยุค', 'ยุคเก่า'],
  sci_fi: ['อวกาศ', 'แห่งอนาคต'],
  idol: ['บนเวที'],
  anime: ['ต่างมิติ'],
  game: ['ในเกม'],
  movie: ['จอเงิน'],
  series: ['ซีซันใหม่'],
}

type Rng = () => number

const pick = <T,>(list: T[], rng: Rng): T => list[Math.floor(rng() * list.length)]

function shuffle<T>(list: T[], rng: Rng): T[] {
  const out = list.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function lookName(pieces: GachaPiece[], rng: Rng = Math.random): string {
  const main = pieces.find((p) => p.slot === 'full' || p.slot === 'top') ?? pieces[0]
  const roleThemes = (main?.themes ?? []).filter((t) => ROLES[t])
  const role = roleThemes.length > 0 ? pick(ROLES[pick(roleThemes, rng)], rng) : 'นักคอส'

  // ฉากจากชิ้นของชุดอื่น และพยายามใช้ธีมที่ต่างจากบทบาท ให้ได้ชื่อที่มิกซ์จริง
  const others = pieces.filter((p) => p.productId !== main?.productId).flatMap((p) => p.themes)
  const fresh = others.filter((t) => SETTINGS[t] && !roleThemes.includes(t))
  const pool = fresh.length > 0 ? fresh : others.filter((t) => SETTINGS[t])
  const setting = pool.length > 0 ? pick(SETTINGS[pick(pool, rng)], rng) : 'สายมิกซ์'
  return `${role}${setting}`
}

// ---------------------------------------------------------------------------
// สุ่มลุค: หัว (ถ้ามี) + ชุดตัวเดียว หรือ ตัวบน + ตัวล่าง + อุปกรณ์ (ถ้ามี ครึ่งต่อครึ่ง)
// ทุกชิ้นมาจากคนละชุดเท่าที่ทำได้ · ต้องได้อย่างน้อย 2 ชิ้นจาก 2 ชุด ไม่งั้นคืน null
// ---------------------------------------------------------------------------

export function rollLook(all: GachaPiece[], rng: Rng = Math.random): GachaLook | null {
  const bySlot = (slot: PieceSlot) => shuffle(all.filter((p) => p.slot === slot), rng)
  const used = new Set<string>()
  const take = (slot: PieceSlot): GachaPiece | null => {
    const list = bySlot(slot)
    const piece = list.find((p) => !used.has(p.productId)) ?? null
    if (piece) used.add(piece.productId)
    return piece
  }

  const hasFull = all.some((p) => p.slot === 'full')
  const hasSplit = all.some((p) => p.slot === 'top') && all.some((p) => p.slot === 'bottom')
  const useFull = hasFull && (!hasSplit || rng() < 0.4)

  const pieces: GachaPiece[] = []
  const add = (p: GachaPiece | null) => p && pieces.push(p)
  if (useFull) add(take('full'))
  else {
    add(take('top'))
    add(take('bottom'))
  }
  add(take('head'))
  if (rng() < 0.5 || pieces.length < 2) add(take('prop'))

  if (pieces.length < 2 || new Set(pieces.map((p) => p.productId)).size < 2) return null
  const order: PieceSlot[] = ['head', 'top', 'full', 'bottom', 'prop']
  pieces.sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot))
  return { name: lookName(pieces, rng), pieces }
}

// ลิงก์ไปหน้าเช่าลุค: /gacha?look=id.id.id&name=…
export function lookHref(look: GachaLook): string {
  return `/gacha?look=${look.pieces.map((p) => p.id).join('.')}&name=${encodeURIComponent(look.name)}`
}
