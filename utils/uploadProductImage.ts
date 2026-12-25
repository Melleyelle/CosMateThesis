import { createClient } from '@/utils/client'

const MAX_FILE_SIZE = 5 * 1024 * 1024 // 5 MB ต้องตรงกับ file_size_limit ของ bucket ที่ตั้งไว้ใน SQL (ตรวจหลังย่อแล้ว)
const MAX_INPUT_SIZE = 25 * 1024 * 1024 // ไฟล์ที่เลือกมาใหญ่ได้ถึงเท่านี้ เพราะจะถูกย่อก่อนอัปโหลด
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

// ด้านยาวสุดของรูปชุด/สินค้าหลังย่อ (หน้าเว็บแสดงกว้างสุดราว 800px · เผื่อจอความละเอียดสูง)
const MAX_SIDE = 1600
// รูปที่เล็กกว่านี้และไม่เกินขนาดด้านยาว ถือว่าเบาพออยู่แล้ว ไม่ต้องย่อซ้ำ
const SMALL_ENOUGH = 400 * 1024
const QUALITY = 0.85

export type UploadResult = { url: string } | { error: string }

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))
}

// ย่อรูปในเบราว์เซอร์ก่อนอัปโหลด: ด้านยาวไม่เกิน MAX_SIDE แล้วบีบอัดเป็น WebP (เก็บพื้นใสได้)
// รูป PNG 1–5 MB มักเหลือราว 100–300 KB · หน้าเว็บโหลดเร็วขึ้น และ Next ย่อรูปต่อได้ทันเวลา (ดึงรูปได้ไม่เกิน 7 วินาที)
// เบราว์เซอร์ที่ทำ WebP ไม่ได้: รูปทึบ → JPEG · รูปมีพื้นใส → PNG (ไม่ใช้ JPEG เพราะพื้นใสจะกลายเป็นสีดำ)
// ย่อไม่ได้ (ไฟล์เสีย/ชนิดแปลก) หรือย่อแล้วใหญ่กว่าเดิม → ใช้ไฟล์เดิม
async function shrinkProductImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    return file
  }

  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    if (scale === 1 && file.size <= SMALL_ENOUGH) return file

    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

    // เบราว์เซอร์ที่ไม่รองรับ WebP จะคืน PNG มาแทน จึงเช็ก type ของผลลัพธ์
    let out = await toBlob(canvas, 'image/webp', QUALITY)
    if (!out || out.type !== 'image/webp') {
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
      let transparent = false
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] < 255) {
          transparent = true
          break
        }
      }
      out = transparent ? await toBlob(canvas, 'image/png') : await toBlob(canvas, 'image/jpeg', QUALITY)
    }

    if (!out || (scale === 1 && out.size >= file.size)) return file
    return out
  } finally {
    bitmap.close()
  }
}

// อัปโหลดรูปหนึ่งไฟล์ไปที่ bucket "product-images" แล้วคืน public URL กลับมา
// ใช้ path แบบ drafts/... ก่อน เพราะตอนนี้ยังไม่มี product_id จริง (ยังไม่ได้กดบันทึกทั้งฟอร์ม)
export async function uploadProductImage(file: File): Promise<UploadResult> {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return { error: 'รองรับเฉพาะไฟล์ JPG, PNG หรือ WEBP' }
  }
  if (file.size > MAX_INPUT_SIZE) {
    return { error: 'ไฟล์ต้องมีขนาดไม่เกิน 25 MB' }
  }

  const blob = await shrinkProductImage(file)
  if (blob.size > MAX_FILE_SIZE) {
    return { error: 'รูปนี้ใหญ่เกินไปแม้ย่อแล้ว (เกิน 5 MB) ลองใช้รูปที่เล็กลง' }
  }

  const supabase = createClient()
  if (!supabase) {
    return { error: 'Supabase ยังไม่ได้ถูกตั้งค่าใน environment ของโปรเจค' }
  }

  const type = blob.type || file.type
  const path = `drafts/${crypto.randomUUID()}.${EXT[type] ?? 'jpg'}`

  const { error } = await supabase.storage
    .from('product-images')
    .upload(path, blob, { cacheControl: '3600', upsert: false, contentType: type })

  if (error) {
    return { error: error.message }
  }

  const { data } = supabase.storage.from('product-images').getPublicUrl(path)
  return { url: data.publicUrl }
}
