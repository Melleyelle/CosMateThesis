// ฐานข้อมูลจังหวัด/อำเภอ/ตำบล/รหัสไปรษณีย์ของไทย (public/data/thai-address.json)
// ที่มา: github.com/kongvut/thai-province-data (MIT) · ย่อเป็น [จังหวัด, [อำเภอ, [ตำบล, รหัส][]][]][]
// โหลดครั้งแรกที่ฟอร์มที่อยู่เปิด แล้วเก็บไว้ทั้งแท็บ

type Tree = [string, [string, [string, string][]][]][]

export type AddressRow = { province: string; district: string; subdistrict: string; zip: string }

export type ThaiAddressData = {
  rows: AddressRow[]
  provinces: string[]
}

let cache: ThaiAddressData | null = null
let pending: Promise<ThaiAddressData> | null = null

export function loadThaiAddress(): Promise<ThaiAddressData> {
  if (cache) return Promise.resolve(cache)
  pending ??= fetch('/data/thai-address.json')
    .then((r) => {
      if (!r.ok) throw new Error(`thai-address ${r.status}`)
      return r.json() as Promise<Tree>
    })
    .then((tree) => {
      const rows: AddressRow[] = []
      for (const [province, districts] of tree)
        for (const [district, subs] of districts)
          for (const [subdistrict, zip] of subs) rows.push({ province, district, subdistrict, zip })
      cache = { rows, provinces: tree.map(([p]) => p) }
      return cache
    })
    .catch((err) => {
      pending = null // ให้ลองใหม่ได้ครั้งหน้า
      throw err
    })
  return pending
}

// ข้อมูลที่โหลดแล้ว (ยังไม่โหลด = null) — ใช้ตรวจแบบ sync ตอนกดบันทึก
export const thaiAddressData = () => cache

// เทียบแบบหลวม: ไม่สนเว้นวรรค จุด ฯ และคำนำหน้า (ต. ตำบล แขวง อ. อำเภอ เขต จ. จังหวัด)
export function addrKey(s: string): string {
  // ตัวย่อ ต./อ./จ. ตัดเฉพาะแบบมีจุด — ไม่งั้นชื่อจริงอย่าง "ตลาด" "จอมทอง" จะโดนตัดไปด้วย
  const k = s
    .trim()
    .replace(/^(จังหวัด|อำเภอ|ตำบล|แขวง|เขต|[จอต]\.)\s*/, '')
    .replace(/[\s.ฯ]/g, '')
  return k === 'กทม' || k === 'กรุงเทพ' ? 'กรุงเทพมหานคร' : k
}

const same = (a: string, b: string) => addrKey(a) === addrKey(b)

export function findProvince(data: ThaiAddressData, name: string): string | null {
  if (!name.trim()) return null
  return data.provinces.find((p) => same(p, name)) ?? null
}

export function findDistrict(data: ThaiAddressData, province: string, name: string): string | null {
  if (!name.trim()) return null
  return data.rows.find((r) => r.province === province && same(r.district, name))?.district ?? null
}

export function findRow(data: ThaiAddressData, province: string, district: string, name: string): AddressRow | null {
  if (!name.trim()) return null
  return data.rows.find((r) => r.province === province && r.district === district && same(r.subdistrict, name)) ?? null
}

// ตรวจว่าตำบล/อำเภอ/จังหวัด/รหัสไปรษณีย์เข้ากันได้ — ข้อมูลยังไม่โหลด → ไม่ตรวจ (ไม่บล็อกลูกค้า)
export function thaiAddressProblem(a: {
  subdistrict: string
  district: string
  province: string
  postalCode: string
}): string | null {
  const data = cache
  if (!data) return null
  const province = findProvince(data, a.province)
  if (a.province.trim() && !province) return `ไม่พบจังหวัด "${a.province.trim()}" กรุณาเลือกจากรายการ`
  if (!province) return null

  const district = findDistrict(data, province, a.district)
  if (a.district.trim() && !district) return `ไม่พบอำเภอ/เขต "${a.district.trim()}" ในจังหวัด${province} กรุณาเลือกจากรายการ`
  if (!district) return null

  const row = findRow(data, province, district, a.subdistrict)
  if (a.subdistrict.trim() && !row) return `ไม่พบตำบล/แขวง "${a.subdistrict.trim()}" ใน${district} กรุณาเลือกจากรายการ`

  const zip = a.postalCode.trim()
  if (/^\d{5}$/.test(zip)) {
    if (row && row.zip !== zip) return `รหัสไปรษณีย์ของ${row.subdistrict} ${district} คือ ${row.zip}`
    if (!row && !data.rows.some((r) => r.province === province && r.district === district && r.zip === zip))
      return `รหัสไปรษณีย์ ${zip} ไม่อยู่ใน${district} จังหวัด${province}`
  }
  return null
}
