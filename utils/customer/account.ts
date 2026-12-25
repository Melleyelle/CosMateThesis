import { createClient } from '@/utils/client'
import { translateRpcError } from '@/utils/bookingErrors'
import { thaiAddressProblem } from '@/utils/customer/thaiAddress'

// ข้อมูล "บัญชีของฉัน": โปรไฟล์ + ที่อยู่หลัก + บัญชีธนาคารรับเงินคืน (ถาวร ใช้เติมหน้าชำระเงินอัตโนมัติ)

export const BANKS = [
  'พร้อมเพย์ (เบอร์โทร/เลขบัตรประชาชน)',
  'กสิกรไทย',
  'ไทยพาณิชย์',
  'กรุงเทพ',
  'กรุงไทย',
  'กรุงศรีอยุธยา',
  'ทหารไทยธนชาต (ttb)',
  'ออมสิน',
  'ธ.ก.ส.',
  'ยูโอบี',
  'ซีไอเอ็มบี ไทย',
  'เกียรตินาคินภัทร',
  'แลนด์ แอนด์ เฮ้าส์',
]

export type BankAccount = { accountName: string; bank: string; accountNumber: string }
export type Profile = {
  email: string
  firstName: string
  lastName: string
  phone: string
  avatarUrl: string | null
  measurements: Measurements
}

// สัดส่วนลูกค้า — หน่วยเดียวกับ size_charts (รอบอก/เอว/สะโพกเป็นนิ้ว ส่วนสูงเป็นซม.) เทียบกับตารางไซส์ได้ตรง ๆ
// เก็บเป็น string ในฟอร์ม ('' = ยังไม่กรอก)
export type Measurements = { heightCm: string; chestIn: string; waistIn: string; hipIn: string }
export const EMPTY_MEASUREMENTS: Measurements = { heightCm: '', chestIn: '', waistIn: '', hipIn: '' }

const MEASUREMENT_RANGES: Record<keyof Measurements, { label: string; min: number; max: number; unit: string }> = {
  heightCm: { label: 'ส่วนสูง', min: 100, max: 220, unit: 'ซม.' },
  chestIn: { label: 'รอบอก', min: 20, max: 70, unit: 'นิ้ว' },
  waistIn: { label: 'รอบเอว', min: 15, max: 70, unit: 'นิ้ว' },
  hipIn: { label: 'รอบสะโพก', min: 20, max: 70, unit: 'นิ้ว' },
}

// ตัวเลขทศนิยมได้ 1 ตำแหน่ง (ให้ตรงกับ numeric(4,1) ในฐานข้อมูล)
export const onlyDecimal = (s: string) => s.replace(/[^0-9.]/g, '').replace(/^(\d*\.?\d?).*$/, '$1')

export function measurementsProblem(m: Measurements): string | null {
  for (const key of Object.keys(MEASUREMENT_RANGES) as (keyof Measurements)[]) {
    if (!m[key]) continue // ไม่บังคับกรอก
    const { label, min, max, unit } = MEASUREMENT_RANGES[key]
    const n = Number(m[key])
    if (!Number.isFinite(n) || n < min || n > max) return `${label}ต้องอยู่ระหว่าง ${min}–${max} ${unit}`
  }
  return null
}

const MEASUREMENT_COLUMNS = 'height_cm, chest_in, waist_in, hip_in'

function measurementsPayload(m: Measurements) {
  const num = (s: string) => (s ? Number(s) : null)
  return { height_cm: num(m.heightCm), chest_in: num(m.chestIn), waist_in: num(m.waistIn), hip_in: num(m.hipIn) }
}
export type Address = {
  name: string
  phone: string
  line: string
  subdistrict: string
  district: string
  province: string
  postalCode: string
}

export const EMPTY_ADDRESS: Address = { name: '', phone: '', line: '', subdistrict: '', district: '', province: '', postalCode: '' }
export const EMPTY_BANK: BankAccount = { accountName: '', bank: '', accountNumber: '' }

export const onlyDigits = (s: string) => s.replace(/[^0-9]/g, '')

// ชื่อผู้รับเก็บเป็นช่องเดียว (recipient_name) แต่ฟอร์มแยกช่องชื่อ/นามสกุล แล้วต่อกลับด้วยช่องว่าง
// ชื่อที่บันทึกไว้แยกตามช่องว่างแรก: คำแรก = ชื่อ ที่เหลือ = นามสกุล
export const tidyName = (s: string) => s.trim().replace(/\s+/g, ' ')

export function splitName(full: string) {
  const s = tidyName(full)
  const i = s.indexOf(' ')
  return i < 0 ? { first: s, last: '' } : { first: s.slice(0, i), last: s.slice(i + 1) }
}

export const hasLastName = (full: string) => tidyName(full).includes(' ')

// เบอร์มือถือ 10 หลัก → 081-234-5678 · เบอร์บ้าน 9 หลัก → 02-123-4567 · อื่น ๆ แสดงตามเดิม
export function formatPhone(s: string) {
  const d = onlyDigits(s)
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`
  if (d.length === 9) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`
  return d || '—'
}

export function maskAccount(n: string) {
  const d = onlyDigits(n)
  return d.length <= 4 ? d : `${'x'.repeat(d.length - 4)}${d.slice(-4)}`
}

export function addressProblem(a: Address): string | null {
  if (!a.name.trim() || !a.line.trim() || !a.province.trim()) return 'กรอกชื่อผู้รับ ที่อยู่ และจังหวัดให้ครบ'
  if (!hasLastName(a.name)) return 'กรอกนามสกุลผู้รับ'
  if (!/^0\d{8,9}$/.test(a.phone)) return 'เบอร์โทรต้องเป็นตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0'
  if (!/^\d{5}$/.test(a.postalCode)) return 'รหัสไปรษณีย์ต้องเป็นตัวเลข 5 หลัก'
  return thaiAddressProblem(a) // จังหวัด/อำเภอ/ตำบล/รหัสไปรษณีย์ต้องเข้ากัน
}

// รับเองที่ร้าน: ต้องการแค่ชื่อและเบอร์ผู้ติดต่อ
export function contactProblem(a: Pick<Address, 'name' | 'phone'>): string | null {
  if (!a.name.trim()) return 'กรอกชื่อผู้ติดต่อ'
  if (!hasLastName(a.name)) return 'กรอกนามสกุลผู้ติดต่อ'
  if (!/^0\d{8,9}$/.test(a.phone)) return 'เบอร์โทรต้องเป็นตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0'
  return null
}

export function bankProblem(b: BankAccount): string | null {
  if (!b.accountName.trim() || !b.bank) return 'กรอกชื่อเจ้าของบัญชีและเลือกธนาคารให้ครบ'
  const n = onlyDigits(b.accountNumber).length
  if (n < 10 || n > 15) return 'เลขบัญชี/พร้อมเพย์ต้องเป็นตัวเลข 10–15 หลัก'
  return null
}

async function currentUserId() {
  const supabase = createClient()
  if (!supabase) return { supabase: null, userId: null }
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return { supabase, userId: user?.id ?? null, email: user?.email ?? '' }
}

// ---------- สัดส่วนอย่างเดียว (ใช้กับ "ชุดที่พอดีกับคุณ") ----------

/** สัดส่วนที่บันทึกในบัญชี · ยังไม่ล็อกอิน / ยังไม่ได้รัน Step 17 = null */
export async function fetchMyMeasurements(): Promise<Measurements | null> {
  const { supabase, userId } = await currentUserId()
  if (!supabase || !userId) return null
  const { data, error } = await supabase.from('profiles').select(MEASUREMENT_COLUMNS).eq('id', userId).maybeSingle()
  if (error || !data) return null
  return {
    heightCm: data.height_cm?.toString() ?? '',
    chestIn: data.chest_in?.toString() ?? '',
    waistIn: data.waist_in?.toString() ?? '',
    hipIn: data.hip_in?.toString() ?? '',
  }
}

/** บันทึกเฉพาะสัดส่วนลงบัญชี (ไม่แตะชื่อ/เบอร์โทร) */
export async function saveMyMeasurements(m: Measurements): Promise<string | null> {
  const { supabase, userId } = await currentUserId()
  if (!supabase || !userId) return 'กรุณาเข้าสู่ระบบ'
  const { error } = await supabase.from('profiles').update(measurementsPayload(m)).eq('id', userId)
  return error?.message ?? null
}

export type SavedAddress = Address & { id: string; isDefault: boolean }
export type SavedBankAccount = BankAccount & { id: string; isDefault: boolean }

const ADDRESS_COLUMNS = 'id, is_default, recipient_name, recipient_phone, address_line, subdistrict, district, province, postal_code'

export async function fetchMyAccount(): Promise<{
  profile: Profile | null
  addresses: SavedAddress[]
  banks: SavedBankAccount[]
  error: string | null
}> {
  const { supabase, userId, email } = await currentUserId()
  if (!supabase || !userId) return { profile: null, addresses: [], banks: [], error: 'กรุณาเข้าสู่ระบบ' }

  const [p, av, ms, a, b] = await Promise.all([
    supabase.from('profiles').select('email, first_name, last_name, phone').eq('id', userId).maybeSingle(),
    // แยก query เพราะถ้ายังไม่ได้รัน Step 14 คอลัมน์ avatar_url ยังไม่มี → ถือว่ายังไม่มีรูป หน้าไม่พัง
    supabase.from('profiles').select('avatar_url').eq('id', userId).maybeSingle(),
    // แยก query เหมือนกัน — ถ้ายังไม่ได้รัน Step 17 ถือว่ายังไม่ได้กรอกสัดส่วน
    supabase.from('profiles').select(MEASUREMENT_COLUMNS).eq('id', userId).maybeSingle(),
    supabase
      .from('user_addresses')
      .select(ADDRESS_COLUMNS)
      .eq('user_id', userId)
      .order('is_default', { ascending: false })
      .order('id'),
    // ต้องรัน Step 15 ก่อน (มี id / is_default) — ถ้ายังไม่รันถือว่ายังไม่มีบัญชี
    supabase
      .from('user_bank_accounts')
      .select('id, is_default, account_name, bank, account_number')
      .eq('user_id', userId)
      .order('is_default', { ascending: false })
      .order('id'),
  ])

  return {
    profile: p.data
      ? {
          email: p.data.email ?? email ?? '',
          firstName: p.data.first_name ?? '',
          lastName: p.data.last_name ?? '',
          phone: p.data.phone ?? '',
          avatarUrl: (!av.error && av.data?.avatar_url) || null,
          measurements: ms.error || !ms.data ? EMPTY_MEASUREMENTS : {
            heightCm: ms.data.height_cm?.toString() ?? '',
            chestIn: ms.data.chest_in?.toString() ?? '',
            waistIn: ms.data.waist_in?.toString() ?? '',
            hipIn: ms.data.hip_in?.toString() ?? '',
          },
        }
      : null,
    addresses: (a.data ?? []).map((r) => ({
      id: String(r.id),
      isDefault: !!r.is_default,
      name: r.recipient_name ?? '',
      phone: onlyDigits(r.recipient_phone ?? ''),
      line: r.address_line ?? '',
      subdistrict: r.subdistrict ?? '',
      district: r.district ?? '',
      province: r.province ?? '',
      postalCode: r.postal_code ?? '',
    })),
    banks: b.error
      ? []
      : (b.data ?? []).map((r) => ({
          id: String(r.id),
          isDefault: !!r.is_default,
          accountName: r.account_name,
          bank: r.bank,
          accountNumber: r.account_number,
        })),
    error: p.error?.message ?? null,
  }
}
export async function saveMyProfile(
  p: Pick<Profile, 'firstName' | 'lastName' | 'phone' | 'measurements'>,
): Promise<string | null> {
  const { supabase, userId } = await currentUserId()
  if (!supabase || !userId) return 'กรุณาเข้าสู่ระบบ'
  const { error } = await supabase
    .from('profiles')
    .update({ first_name: p.firstName.trim(), last_name: p.lastName.trim(), phone: onlyDigits(p.phone) })
    .eq('id', userId)
  // ชื่อล็อกเมื่อมีออเดอร์ที่จ่ายแล้ว (Step 48)
  if (error) return error.message.includes('NAME_LOCKED') ? translateRpcError(error.message) : error.message

  // บันทึกสัดส่วนแยก ชื่อ/เบอร์ยังบันทึกได้แม้ยังไม่ได้รัน Step 17
  const m = await supabase.from('profiles').update(measurementsPayload(p.measurements)).eq('id', userId)
  if (m.error) {
    return /height_cm|chest_in|waist_in|hip_in/.test(m.error.message)
      ? 'บันทึกชื่อและเบอร์แล้ว แต่ระบบยังไม่พร้อมบันทึกสัดส่วน (ยังไม่ได้รัน SQL Step 17)'
      : m.error.message
  }
  return null
}

export const AVATAR_MAX_SIZE = 2 * 1024 * 1024 // ต้องตรงกับ file_size_limit ของ bucket avatars
const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp']

// แจ้งส่วนอื่นในหน้า (เช่น Navbar) ว่ารูปโปรไฟล์เปลี่ยน · detail = url ใหม่ หรือ null เมื่อลบรูป
export const AVATAR_CHANGE_EVENT = 'cosmate:avatar-change'

// รูปโปรไฟล์เริ่มต้นของบัญชีที่ยังไม่ได้อัปโหลดรูป (บัญชีใหม่ หรือลบรูปแล้ว)
// ย่อจาก public/images/profile.png เหลือ 256px · เปลี่ยนภาพต้นฉบับแล้วต้องย่อใหม่
export const DEFAULT_AVATAR_URL = '/images/profile-avatar.png'

function announceAvatarChange(url: string | null) {
  window.dispatchEvent(new CustomEvent<string | null>(AVATAR_CHANGE_EVENT, { detail: url }))
}

// อัปโหลดรูปโปรไฟล์ไปที่ avatars/<user id>/avatar.<นามสกุล> (ทับรูปเดิม) แล้วบันทึก url ลง profiles
export async function uploadMyAvatar(file: File): Promise<{ url: string } | { error: string }> {
  if (!AVATAR_TYPES.includes(file.type)) return { error: 'รองรับเฉพาะไฟล์ JPG, PNG หรือ WEBP' }
  if (file.size > AVATAR_MAX_SIZE) return { error: 'ไฟล์ต้องมีขนาดไม่เกิน 2 MB' }

  const { supabase, userId } = await currentUserId()
  if (!supabase || !userId) return { error: 'กรุณาเข้าสู่ระบบ' }

  const ext = file.type.split('/')[1].replace('jpeg', 'jpg')
  const path = `${userId}/avatar.${ext}`
  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(path, file, { cacheControl: '3600', upsert: true })
  if (uploadError) {
    return { error: /bucket not found/i.test(uploadError.message) ? 'ระบบยังไม่พร้อมอัปโหลดรูป (ยังไม่ได้รัน SQL Step 14)' : uploadError.message }
  }

  // ลบรูปเดิมที่เป็นนามสกุลอื่น (เช่นเคยอัป .png แล้วเปลี่ยนเป็น .jpg) ไม่ให้ค้างใน bucket
  await supabase.storage
    .from('avatars')
    .remove(['jpg', 'png', 'webp'].filter((e) => e !== ext).map((e) => `${userId}/avatar.${e}`))

  // ชื่อไฟล์เดิมทุกครั้ง จึงต่อ ?v= ให้เบราว์เซอร์/CDN ดึงรูปใหม่แทนรูปที่แคชไว้
  const url = `${supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl}?v=${Date.now()}`
  const { error } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', userId)
  if (error) return { error: error.message.includes('avatar_url') ? 'ระบบยังไม่พร้อมอัปโหลดรูป' : error.message }
  announceAvatarChange(url)
  return { url }
}

export async function removeMyAvatar(): Promise<string | null> {
  const { supabase, userId } = await currentUserId()
  if (!supabase || !userId) return 'กรุณาเข้าสู่ระบบ'
  await supabase.storage
    .from('avatars')
    .remove(['jpg', 'png', 'webp'].map((ext) => `${userId}/avatar.${ext}`))
  const { error } = await supabase.from('profiles').update({ avatar_url: null }).eq('id', userId)
  if (error) return error.message
  announceAvatarChange(null)
  return null
}

function addressPayload(a: Address) {
  return {
    recipient_name: a.name.trim(),
    recipient_phone: a.phone,
    address_line: a.line.trim(),
    subdistrict: a.subdistrict.trim() || null,
    district: a.district.trim() || null,
    province: a.province.trim(),
    postal_code: a.postalCode,
  }
}

function bankPayload(b: BankAccount) {
  return { account_name: b.accountName.trim(), bank: b.bank, account_number: onlyDigits(b.accountNumber) }
}

// ข้อความ error ของตารางบัญชีธนาคารตอนยังไม่ได้รัน Step 15 (ยังไม่มีคอลัมน์ id / is_default)
function bankError(message: string) {
  return /is_default|column "?id"? |user_bank_accounts.* does not exist/.test(message) ?'ระบบยังไม่พร้อมบันทึกหลายบัญชี (ยังไม่ได้รัน SQL Step 15)' : message
}

// ตั้งค่าเริ่มต้น: ปลดอันเดิมก่อนแล้วค่อยตั้งอันใหม่ (มี unique index ให้ค่าเริ่มต้นได้อันเดียวต่อคน)
async function setDefault(table: 'user_addresses' | 'user_bank_accounts', id: string): Promise<string | null> {
  const { supabase, userId } = await currentUserId()
  if (!supabase || !userId) return 'กรุณาเข้าสู่ระบบ'
  const unset = await supabase.from(table).update({ is_default: false }).eq('user_id', userId).eq('is_default', true).neq('id', id)
  if (unset.error) return unset.error.message
  const { error } = await supabase.from(table).update({ is_default: true }).eq('id', id).eq('user_id', userId)
  return error?.message ?? null
}

// เพิ่มรายการใหม่ — ถ้ายังไม่มีรายการไหนเลยให้เป็นค่าเริ่มต้นทันที
async function insertItem(
  table: 'user_addresses' | 'user_bank_accounts',
  payload: Record<string, unknown>,
): Promise<{ id: string } | { error: string }> {
  const { supabase, userId } = await currentUserId()
  if (!supabase || !userId) return { error: 'กรุณาเข้าสู่ระบบ' }
  const { count } = await supabase.from(table).select('id', { count: 'exact', head: true }).eq('user_id', userId)
  const { data, error } = await supabase
    .from(table)
    .insert({ ...payload, user_id: userId, is_default: !count })
    .select('id')
    .single()
  if (error) return { error: error.message }
  return { id: String(data.id) }
}

// ---------- ที่อยู่ ----------

export async function saveAddress(a: Address, id: string | null): Promise<string | null> {
  if (!id) {
    const res = await insertItem('user_addresses', { ...addressPayload(a), label: 'ที่อยู่' })
    return 'error' in res ? res.error : null
  }
  const { supabase, userId } = await currentUserId()
  if (!supabase || !userId) return 'กรุณาเข้าสู่ระบบ'
  const { error } = await supabase.from('user_addresses').update(addressPayload(a)).eq('id', id).eq('user_id', userId)
  return error?.message ?? null
}

export async function deleteAddress(id: string): Promise<string | null> {
  const { supabase, userId } = await currentUserId()
  if (!supabase || !userId) return 'กรุณาเข้าสู่ระบบ'
  const { error } = await supabase.from('user_addresses').delete().eq('id', id).eq('user_id', userId)
  return error?.message ?? null
}

export const setDefaultAddress = (id: string) => setDefault('user_addresses', id)

// ใช้ในหน้าชำระเงิน: แก้ที่อยู่ค่าเริ่มต้นเดิม หรือเพิ่มใหม่เป็นค่าเริ่มต้นถ้ายังไม่มี
export async function saveDefaultAddress(a: Address): Promise<string | null> {
  const { supabase, userId } = await currentUserId()
  if (!supabase || !userId) return 'กรุณาเข้าสู่ระบบ'
  const { data: existing } = await supabase
    .from('user_addresses')
    .select('id')
    .eq('user_id', userId)
    .eq('is_default', true)
    .maybeSingle()
  if (existing) return saveAddress(a, String(existing.id))
  const res = await insertItem('user_addresses', { ...addressPayload(a), label: 'ที่อยู่' })
  if ('error' in res) return res.error
  return setDefaultAddress(res.id)
}

// ---------- บัญชีธนาคาร ----------

export async function saveBankAccount(b: BankAccount, id: string | null): Promise<string | null> {
  if (!id) {
    const res = await insertItem('user_bank_accounts', bankPayload(b))
    return 'error' in res ? bankError(res.error) : null
  }
  const { supabase, userId } = await currentUserId()
  if (!supabase || !userId) return 'กรุณาเข้าสู่ระบบ'
  const { error } = await supabase
    .from('user_bank_accounts')
    .update({ ...bankPayload(b), updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId)
  return error ? bankError(error.message) : null
}

export async function deleteBankAccount(id: string): Promise<string | null> {
  const { supabase, userId } = await currentUserId()
  if (!supabase || !userId) return 'กรุณาเข้าสู่ระบบ'
  const { error } = await supabase.from('user_bank_accounts').delete().eq('id', id).eq('user_id', userId)
  return error ? bankError(error.message) : null
}

export const setDefaultBankAccount = async (id: string) => {
  const err = await setDefault('user_bank_accounts', id)
  return err ? bankError(err) : null
}

// ใช้ในหน้าชำระเงิน: เพิ่มบัญชีที่กรอกตอนจองเป็นบัญชีใหม่ และตั้งเป็นค่าเริ่มต้น
export async function saveMyBankAccount(b: BankAccount): Promise<string | null> {
  const res = await insertItem('user_bank_accounts', bankPayload(b))
  if ('error' in res) return bankError(res.error)
  return setDefaultBankAccount(res.id)
}