import { createClient } from '@/utils/client'
import { shrinkImage } from '@/utils/shrinkImage'
import { eventErrorMessage, eventImageUrl } from '@/utils/customer/events'

// โพสต์ความประทับใจในงานที่เริ่มแล้ว (Step 35 · Step 54 โพสต์ได้ตั้งแต่วันเริ่มงาน) — ข้อความ ≤ 280 + รูป 0–4 · ตอบกลับชั้นเดียว · ไลก์ได้ทั้งโพสต์และคำตอบ
// เขียนผ่าน RPC (เช็กงานเริ่มแล้ว ขอบเขตรูป ชื่อผู้โพสต์ฝั่งฐานข้อมูล) · ลบของตัวเองตรง ๆ ผ่าน RLS

export const MAX_POST_LENGTH = 280
export const MAX_POST_IMAGES = 4

const BUCKET = 'event-images'
const MAX_FILE_SIZE = 5 * 1024 * 1024 // ตรงกับ file_size_limit ของ bucket event-images
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

// นับแบบเดียวกับ char_length ของ Postgres (นับตาม code point — อีโมจิ 1 ตัว = 1)
export const postLength = (s: string) => Array.from(s.trim()).length

export type EventReply = {
  id: string
  postId: string
  userId: string
  body: string
  authorName: string
  replyToName: string | null
  isHidden: boolean
  likeCount: number
  createdAt: string
  editedAt: string | null
}

export type EventPost = {
  id: string
  eventId: string
  userId: string
  body: string
  images: { path: string; url: string }[]
  authorName: string
  isHidden: boolean
  likeCount: number
  replyCount: number
  createdAt: string
  editedAt: string | null
  replies: EventReply[]
}

type ReplyRow = {
  id: string
  post_id: string
  user_id: string
  body: string
  author_name: string
  reply_to_name: string | null
  is_hidden: boolean
  like_count: number
  created_at: string
  edited_at: string | null
}

type PostRow = {
  id: string
  event_id: string
  user_id: string
  body: string
  image_paths: string[]
  author_name: string
  is_hidden: boolean
  like_count: number
  reply_count: number
  created_at: string
  edited_at: string | null
  event_post_replies: ReplyRow[] | null
}

const REPLY_COLUMNS = 'id, post_id, user_id, body, author_name, reply_to_name, is_hidden, like_count, created_at, edited_at'
const POST_COLUMNS = `id, event_id, user_id, body, image_paths, author_name, is_hidden, like_count, reply_count, created_at, edited_at, event_post_replies (${REPLY_COLUMNS})`

function mapReply(r: ReplyRow): EventReply {
  return {
    id: r.id,
    postId: r.post_id,
    userId: r.user_id,
    body: r.body,
    authorName: r.author_name,
    replyToName: r.reply_to_name,
    isHidden: r.is_hidden,
    likeCount: r.like_count,
    createdAt: r.created_at,
    editedAt: r.edited_at,
  }
}

function mapPost(r: PostRow): EventPost {
  return {
    id: r.id,
    eventId: r.event_id,
    userId: r.user_id,
    body: r.body,
    images: (r.image_paths ?? []).map((path) => ({ path, url: eventImageUrl(path) })),
    authorName: r.author_name,
    isHidden: r.is_hidden,
    likeCount: r.like_count,
    replyCount: r.reply_count,
    createdAt: r.created_at,
    editedAt: r.edited_at,
    // คำตอบเรียงเก่า → ใหม่ อ่านเป็นบทสนทนา
    replies: (r.event_post_replies ?? []).map(mapReply).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  }
}

// ---------- อ่าน ----------

// RLS: คนทั่วไปเห็นที่ไม่ถูกซ่อน · เจ้าของเห็นของตัวเองเสมอ · แอดมินเห็นทั้งหมด (ใช้ฟังก์ชันเดียวกันในหน้าแอดมิน)
export async function fetchEventPosts(eventId: string): Promise<{ posts: EventPost[]; error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { posts: [], error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { data, error } = await supabase
    .from('event_posts')
    .select(POST_COLUMNS)
    .eq('event_id', eventId)
    .order('created_at', { ascending: false })
  if (error) return { posts: [], error: error.message }
  return { posts: ((data ?? []) as PostRow[]).map(mapPost), error: null }
}

// โพสต์/คำตอบที่ผู้ใช้คนนี้กดไลก์ไว้ (แสดงสถานะปุ่ม)
export async function fetchMyLikes(
  userId: string | null,
  posts: EventPost[],
): Promise<{ posts: Set<string>; replies: Set<string> }> {
  const supabase = createClient()
  const empty = { posts: new Set<string>(), replies: new Set<string>() }
  if (!supabase || !userId || posts.length === 0) return empty
  const postIds = posts.map((p) => p.id)
  const replyIds = posts.flatMap((p) => p.replies.map((r) => r.id))
  const [pl, rl] = await Promise.all([
    supabase.from('event_post_likes').select('post_id').eq('user_id', userId).in('post_id', postIds),
    replyIds.length
      ? supabase.from('event_reply_likes').select('reply_id').eq('user_id', userId).in('reply_id', replyIds)
      : Promise.resolve({ data: [] as { reply_id: string }[] }),
  ])
  return {
    posts: new Set((pl.data ?? []).map((r: { post_id: string }) => r.post_id)),
    replies: new Set((rl.data ?? []).map((r: { reply_id: string }) => r.reply_id)),
  }
}

// ---------- เขียน ----------

// อัปโหลดรูปไป event-images/photos/<user id>/... (ย่อรูปก่อน) · พังกลางทาง = ลบไฟล์ที่อัปไปแล้วทิ้ง
async function uploadPostImages(files: File[]): Promise<{ paths: string[] } | { error: string }> {
  if (files.some((f) => !ALLOWED_TYPES.includes(f.type))) return { error: 'รองรับเฉพาะไฟล์ JPG, PNG หรือ WEBP' }
  const supabase = createClient()
  if (!supabase) return { error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'กรุณาเข้าสู่ระบบ' }

  const uploaded: string[] = []
  for (const file of files) {
    const blob = await shrinkImage(file)
    if (blob.size > MAX_FILE_SIZE) {
      await removeImages(uploaded)
      return { error: 'ไฟล์ต้องมีขนาดไม่เกิน 5 MB' }
    }
    const ext = blob.type === 'image/jpeg' ? 'jpg' : (file.name.split('.').pop() || 'jpg').toLowerCase()
    const path = `photos/${user.id}/${crypto.randomUUID()}.${ext}`
    const up = await supabase.storage
      .from(BUCKET)
      .upload(path, blob, { cacheControl: '3600', upsert: false, contentType: blob.type || file.type })
    if (up.error) {
      await removeImages(uploaded)
      return { error: up.error.message }
    }
    uploaded.push(path)
  }
  return { paths: uploaded }
}

async function removeImages(paths: string[]) {
  const supabase = createClient()
  if (supabase && paths.length) await supabase.storage.from(BUCKET).remove(paths)
}

// อัปโหลดรูปก่อน แล้วสร้างโพสต์ · บันทึกไม่ผ่าน = ลบรูปที่อัปทิ้ง
export async function createEventPost(args: {
  eventId: string
  body: string
  files: File[]
  anonymous: boolean
}): Promise<{ error: string | null }> {
  const { eventId, body, files, anonymous } = args
  if (postLength(body) > MAX_POST_LENGTH) return { error: `ข้อความยาวได้ไม่เกิน ${MAX_POST_LENGTH} ตัวอักษร` }
  if (files.length > MAX_POST_IMAGES) return { error: `แนบรูปได้ไม่เกิน ${MAX_POST_IMAGES} รูป` }
  if (!body.trim() && files.length === 0) return { error: 'เขียนข้อความหรือแนบรูปอย่างน้อย 1 อย่าง' }
  if (files.some((f) => !ALLOWED_TYPES.includes(f.type))) return { error: 'รองรับเฉพาะไฟล์ JPG, PNG หรือ WEBP' }

  const supabase = createClient()
  if (!supabase) return { error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const up = await uploadPostImages(files)
  if ('error' in up) return up
  const uploaded = up.paths
  const cleanup = () => removeImages(uploaded)

  const { error } = await supabase.rpc('create_event_post', {
    p_event_id: eventId,
    p_body: body.trim(),
    p_image_paths: uploaded,
    p_anonymous: anonymous,
  })
  if (error) {
    await cleanup()
    return { error: postErrorMessage(error.message) }
  }
  return { error: null }
}

export async function deleteEventPost(post: EventPost): Promise<{ error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { error } = await supabase.from('event_posts').delete().eq('id', post.id)
  if (error) return { error: error.message }
  if (post.images.length) await supabase.storage.from(BUCKET).remove(post.images.map((i) => i.path))
  return { error: null }
}

export async function createEventReply(args: {
  postId: string
  body: string
  replyTo: string | null
}): Promise<{ error: string | null }> {
  const len = postLength(args.body)
  if (len === 0) return { error: 'พิมพ์ข้อความก่อนส่ง' }
  if (len > MAX_POST_LENGTH) return { error: `ข้อความยาวได้ไม่เกิน ${MAX_POST_LENGTH} ตัวอักษร` }
  const supabase = createClient()
  if (!supabase) return { error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { error } = await supabase.rpc('create_event_reply', {
    p_post_id: args.postId,
    p_body: args.body.trim(),
    p_reply_to: args.replyTo,
  })
  return { error: error ? postErrorMessage(error.message) : null }
}

// แก้โพสต์ของตัวเอง (Step 40): ข้อความ + รูป · keep = รูปเดิมที่เก็บไว้ (ตามลำดับ) · files = รูปที่เพิ่มใหม่ต่อท้าย
// อัปรูปใหม่ก่อน → บันทึก → สำเร็จแล้วค่อยลบไฟล์รูปที่เอาออก (บันทึกไม่ผ่าน = ลบเฉพาะรูปที่เพิ่งอัป รูปเดิมไม่หาย)
export async function editEventPost(
  post: EventPost,
  body: string,
  keep: string[],
  files: File[],
): Promise<{ editedAt: string; images: EventPost['images'] } | { error: string }> {
  const len = postLength(body)
  if (len > MAX_POST_LENGTH) return { error: `ข้อความยาวได้ไม่เกิน ${MAX_POST_LENGTH} ตัวอักษร` }
  if (keep.length + files.length > MAX_POST_IMAGES) return { error: `แนบรูปได้ไม่เกิน ${MAX_POST_IMAGES} รูป` }
  if (len === 0 && keep.length + files.length === 0) return { error: 'เขียนข้อความหรือแนบรูปอย่างน้อย 1 อย่าง' }
  const supabase = createClient()
  if (!supabase) return { error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }

  const up = await uploadPostImages(files)
  if ('error' in up) return up
  const paths = [...keep, ...up.paths]

  const { data, error } = await supabase.rpc('edit_event_post', {
    p_post_id: post.id,
    p_body: body.trim(),
    p_image_paths: paths,
  })
  if (error) {
    await removeImages(up.paths)
    return { error: postErrorMessage(error.message) }
  }
  await removeImages(post.images.map((i) => i.path).filter((p) => !keep.includes(p)))
  return { editedAt: data as string, images: paths.map((path) => ({ path, url: eventImageUrl(path) })) }
}

// แก้ข้อความตอบกลับของตัวเอง (Step 39)
export async function editEventReply(id: string, body: string): Promise<{ editedAt: string } | { error: string }> {
  const len = postLength(body)
  if (len === 0) return { error: 'พิมพ์ข้อความก่อนบันทึก' }
  if (len > MAX_POST_LENGTH) return { error: `ข้อความยาวได้ไม่เกิน ${MAX_POST_LENGTH} ตัวอักษร` }
  const supabase = createClient()
  if (!supabase) return { error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { data, error } = await supabase.rpc('edit_event_reply', { p_reply_id: id, p_body: body.trim() })
  if (error) return { error: postErrorMessage(error.message) }
  return { editedAt: data as string }
}

export async function deleteEventReply(replyId: string): Promise<{ error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { error } = await supabase.from('event_post_replies').delete().eq('id', replyId)
  return { error: error?.message ?? null }
}

export async function toggleLike(
  kind: 'post' | 'reply',
  id: string,
): Promise<{ liked: boolean; count: number } | { error: string }> {
  const supabase = createClient()
  if (!supabase) return { error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { data, error } =
    kind === 'post'
      ? await supabase.rpc('toggle_event_post_like', { p_post_id: id })
      : await supabase.rpc('toggle_event_reply_like', { p_reply_id: id })
  if (error) return { error: postErrorMessage(error.message) }
  const row = (Array.isArray(data) ? data[0] : data) as { liked: boolean; like_count: number }
  return { liked: row.liked, count: row.like_count }
}

// ---------- แอดมิน: ซ่อน/แสดง (ไม่ลบ ย้อนกลับได้) ----------

export async function setPostHidden(kind: 'post' | 'reply', id: string, isHidden: boolean): Promise<{ error: string | null }> {
  const supabase = createClient()
  if (!supabase) return { error: 'Supabase ยังไม่ได้ถูกตั้งค่า' }
  const { error } = await supabase
    .from(kind === 'post' ? 'event_posts' : 'event_post_replies')
    .update({ is_hidden: isHidden })
    .eq('id', id)
  return { error: error?.message ?? null }
}

// ---------- ข้อความ error ----------

const ERROR_TEXT: Record<string, string> = {
  INVALID_POST: 'ข้อความหรือรูปไม่ถูกต้อง ลองโพสต์ใหม่อีกครั้ง',
  INVALID_REPLY: `ข้อความต้องมี 1–${MAX_POST_LENGTH} ตัวอักษร`,
  POST_LIMIT: 'โพสต์ในงานนี้ได้สูงสุด 10 โพสต์',
  POST_NOT_FOUND: 'ไม่พบโพสต์นี้ อาจถูกลบหรือซ่อนไปแล้ว',
  REPLY_NOT_FOUND: 'ไม่พบข้อความนี้ อาจถูกลบหรือซ่อนไปแล้ว',
  POST_HIDDEN: 'ร้านซ่อนข้อความนี้ไว้ จึงแก้ไขไม่ได้',
}

export function postErrorMessage(raw: string): string {
  const code = Object.keys(ERROR_TEXT).find((k) => raw.includes(k))
  return code ? ERROR_TEXT[code] : eventErrorMessage(raw)
}
