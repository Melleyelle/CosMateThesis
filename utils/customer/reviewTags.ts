// คำรีวิวชุดเช่า (Step 58) · ฐานข้อมูลเก็บเป็น key แล้วแปลงเป็นข้อความไทยตอนแสดง
// key ต้องตรงกับรายการใน docs/sql/cosmate_step58_rental_review_tags.sql (check constraint + submit_rental_review)
// เพิ่ม/ลบคำ → แก้ทั้งสองที่ แล้วรัน SQL ใหม่ก่อน deploy

export const LIKED_TAGS = {
  clean: 'สะอาด ไม่มีกลิ่น',
  like_new: 'สภาพเหมือนใหม่',
  matches_photo: 'ตรงกับรูปในเว็บ',
  like_character: 'เหมือนตัวละคร',
  photogenic: 'ถ่ายรูปขึ้น',
  comfortable: 'ใส่สบาย',
  size_accurate: 'ไซซ์ตรงตามตาราง',
  nice_wig: 'วิกทรงสวย',
  on_time: 'ได้ชุดตรงเวลา',
  well_packed: 'แพ็กมาดี',
} as const

export const DISLIKED_TAGS = {
  stain_smell: 'มีคราบหรือกลิ่น',
  damaged: 'มีรอยขาดหรือชำรุด',
  incomplete: 'ของไม่ครบ',
  not_as_photo: 'ไม่ตรงกับรูป',
  tight: 'คับกว่าตาราง',
  loose: 'หลวมกว่าตาราง',
  hot: 'ใส่แล้วร้อน',
  hard_to_wear: 'ใส่เองยาก',
  tangled_wig: 'วิกพันกัน',
  uncomfortable_shoes: 'รองเท้าใส่ไม่สบาย',
  late: 'ได้ชุดช้า',
  hard_to_contact: 'ติดต่อร้านยาก',
} as const

export type LikedTag = keyof typeof LIKED_TAGS
export type DislikedTag = keyof typeof DISLIKED_TAGS

export const LIKED_TAG_KEYS = Object.keys(LIKED_TAGS) as LikedTag[]
export const DISLIKED_TAG_KEYS = Object.keys(DISLIKED_TAGS) as DislikedTag[]

/** เลือกได้ฝั่งละไม่เกินเท่านี้ (ตรงกับ check constraint) */
export const MAX_TAGS_PER_SIDE = 5

// แปลง key เป็นข้อความ · key ที่ไม่รู้จัก (เช่นคำที่เลิกใช้แล้ว) ข้ามไป ไม่แสดง key ดิบ
export function likedTagLabels(keys: readonly string[] | null | undefined): string[] {
  return (keys ?? []).filter((k): k is LikedTag => k in LIKED_TAGS).map((k) => LIKED_TAGS[k])
}

export function dislikedTagLabels(keys: readonly string[] | null | undefined): string[] {
  return (keys ?? []).filter((k): k is DislikedTag => k in DISLIKED_TAGS).map((k) => DISLIKED_TAGS[k])
}
