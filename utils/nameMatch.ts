// เทียบชื่อผู้โอนในสลิปกับชื่อสมาชิก (Step 50) — ใช้แสดงผลให้แอดมินเห็นเท่านั้น ไม่เปลี่ยนสถานะออเดอร์
// สลิปส่วนใหญ่โชว์ "คำนำหน้า ชื่อต้น อักษรแรกของนามสกุล" เช่น "นาย สมชาย ใ" จึงเทียบแค่ชื่อต้น + อักษรแรกของนามสกุล

// ยาวก่อนสั้น ("นางสาว" ต้องมาก่อน "นาง") · เทียบหลังตัดจุดและตัวพิมพ์เล็กแล้ว
const TITLES = ['เด็กชาย', 'เด็กหญิง', 'นางสาว', 'ดช', 'ดญ', 'นส', 'นาย', 'นาง', 'miss', 'mrs', 'mr', 'ms']

const LATIN = /[a-z]/i
const THAI = /[฀-๿]/

function clean(name: string): string {
  // ตัดจุดทิ้ง (ด.ช. → ดช, Mr. → mr) และดอกจันที่บางธนาคารใช้ปิดชื่อ
  return name.toLowerCase().replace(/[.*]/g, '').replace(/\s+/g, ' ').trim()
}

/** ชื่อแบบไม่มีคำนำหน้า · คืนหลายแบบเพราะสลิปบางธนาคารเขียนติดกัน ("นายสมชาย") ตัดแบบติดกันอาจกินชื่อจริง จึงลองทั้งสองแบบ */
function withoutTitle(name: string): string[] {
  const c = clean(name)
  const out = [c]
  for (const t of TITLES) {
    if (c.startsWith(t + ' ')) return [c.slice(t.length + 1).trim()]
    if (c.startsWith(t) && c.length > t.length) out.push(c.slice(t.length).trim())
  }
  return out
}

export type SenderCheck =
  | { ok: true }
  | { ok: false; reason: 'no_sender' | 'no_member' | 'script' | 'mismatch' }

export const SENDER_REASON: Record<Exclude<SenderCheck, { ok: true }>['reason'], string> = {
  no_sender: 'ไม่มีชื่อผู้โอนในผลตรวจสลิป',
  no_member: 'สมาชิกยังไม่ได้กรอกชื่อ-นามสกุล',
  script: 'ชื่อในสลิปเป็นภาษาอังกฤษ ระบบไม่เทียบให้',
  mismatch: 'ชื่อต้นหรืออักษรแรกของนามสกุลไม่ตรง',
}

export function checkSenderName(sender: string | null | undefined, firstName: string | null, lastName: string | null): SenderCheck {
  const first = clean(firstName ?? '')
  const last = clean(lastName ?? '')
  if (!sender?.trim()) return { ok: false, reason: 'no_sender' }
  if (!first || !last) return { ok: false, reason: 'no_member' }
  // ชื่อในสลิปเป็นภาษาอังกฤษ → ไม่เทียบ ให้แอดมินดูเอง (ตามข้อกำหนด แม้ชื่อสมาชิกจะเป็นอังกฤษก็ตาม)
  if (LATIN.test(sender) && !THAI.test(sender)) return { ok: false, reason: 'script' }

  const match = withoutTitle(sender).some((candidate) => {
    const [senderFirst, senderLast = ''] = candidate.split(' ')
    return senderFirst === first.split(' ')[0] && senderLast !== '' && senderLast[0] === last[0]
  })
  return match ? { ok: true } : { ok: false, reason: 'mismatch' }
}

/** ชื่อผู้โอนจาก slip_verify_result: sender_name ที่เก็บตอนตรวจ (Step 50) หรือ response เดิมของ Slip2Go */
export function senderNameOf(result: unknown): string | null {
  const r = result as {
    sender_name?: unknown
    provider?: { data?: { sender?: { account?: { name?: unknown }; name?: unknown } } }
  } | null
  const pick = (v: unknown): string | null => {
    if (typeof v === 'string') return v.trim() || null
    if (v && typeof v === 'object') {
      const o = v as { th?: unknown; en?: unknown }
      return pick(o.th) ?? pick(o.en)
    }
    return null
  }
  return pick(r?.sender_name) ?? pick(r?.provider?.data?.sender?.account?.name) ?? pick(r?.provider?.data?.sender?.name)
}

/** ชื่อแบบเทียบได้ — กติกาเดียวกับ public.person_name_key ใน Step 50 (ตัดคำนำหน้าที่ตามด้วยช่องว่าง แล้วตัดช่องว่างทั้งหมด) */
export function personNameKey(name: string | null | undefined): string {
  const c = clean(name ?? '')
  const title = TITLES.find((t) => c.startsWith(t + ' '))
  return (title ? c.slice(title.length + 1) : c).replace(/\s/g, '')
}

export function sameName(a: string | null | undefined, b: string | null | undefined): boolean {
  const ka = personNameKey(a)
  return ka !== '' && ka === personNameKey(b)
}
