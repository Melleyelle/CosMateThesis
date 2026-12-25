'use client'
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  CameraIcon,
  CaretLeftIcon,
  CaretRightIcon,
  ChatCircleIcon,
  ChatsCircleIcon,
  DotsThreeIcon,
  HeartIcon,
  PencilSimpleIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react'
import { loginHref, useAuthUser } from '@/utils/customer/authUser'
import {
  createEventPost,
  createEventReply,
  deleteEventPost,
  deleteEventReply,
  editEventPost,
  editEventReply,
  fetchEventPosts,
  fetchMyLikes,
  MAX_POST_IMAGES,
  MAX_POST_LENGTH,
  postLength,
  toggleLike,
  type EventPost,
  type EventReply,
} from '@/utils/customer/eventPosts'
import { formatDateTime } from '@/utils/dateUtils'

// คำตอบที่แสดงก่อนกด "ดูเพิ่ม" (ใหม่สุดอยู่ล่าง จึงตัดของเก่าออก)
const REPLIES_PREVIEW = 3

type Likes = { posts: Set<string>; replies: Set<string> }

// ความประทับใจจากงานที่เริ่มแล้ว (ตั้งแต่วันเริ่มงาน): ทุกคนอ่านได้ · สมาชิกโพสต์ข้อความ ≤ 280 + รูป ≤ 4 · ตอบกลับชั้นเดียว · ไลก์ได้
export default function EventPosts({ eventId, canPost }: { eventId: string; canPost: boolean }) {
  const { userId, ready } = useAuthUser()
  const [posts, setPosts] = useState<EventPost[]>([])
  const [likes, setLikes] = useState<Likes>({ posts: new Set(), replies: new Set() })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [viewer, setViewer] = useState<{ post: EventPost; index: number } | null>(null)

  const reload = useCallback(
    () =>
      fetchEventPosts(eventId).then(({ posts, error }) => {
        setPosts(posts)
        setLoadError(error)
        setLoading(false)
        return fetchMyLikes(userId, posts).then(setLikes)
      }),
    [eventId, userId],
  )

  // ผู้ใช้ล็อกอิน/ออก → โหลดใหม่ ให้เห็นโพสต์ที่ถูกซ่อนของตัวเองและสถานะไลก์ (RLS ต่างกันตามคน)
  useEffect(() => {
    reload()
  }, [reload])

  const visible = posts.filter((p) => !p.isHidden || p.userId === userId)

  async function handleLike(kind: 'post' | 'reply', id: string) {
    const res = await toggleLike(kind, id)
    if ('error' in res) return alert(res.error)
    setLikes((prev) => {
      const set = new Set(kind === 'post' ? prev.posts : prev.replies)
      if (res.liked) set.add(id)
      else set.delete(id)
      return kind === 'post' ? { ...prev, posts: set } : { ...prev, replies: set }
    })
    setPosts((prev) =>
      prev.map((p) =>
        kind === 'post'
          ? p.id === id
            ? { ...p, likeCount: res.count }
            : p
          : { ...p, replies: p.replies.map((r) => (r.id === id ? { ...r, likeCount: res.count } : r)) },
      ),
    )
  }

  async function handleDeletePost(post: EventPost) {
    if (!confirm('ลบโพสต์นี้? ข้อความตอบกลับใต้โพสต์จะถูกลบไปด้วย')) return
    const { error } = await deleteEventPost(post)
    if (error) alert(`ลบไม่สำเร็จ: ${error}`)
    else setPosts((prev) => prev.filter((p) => p.id !== post.id))
  }

  // แก้ข้อความสำเร็จ → อัปเดตเฉพาะข้อความนั้น ไม่ต้องโหลดทั้งหน้าใหม่
  function handleEdited(kind: 'post' | 'reply', id: string, body: string, editedAt: string, images?: EventPost['images']) {
    setPosts((prev) =>
      prev.map((p) =>
        kind === 'post'
          ? p.id === id
            ? { ...p, body, editedAt, images: images ?? p.images }
            : p
          : { ...p, replies: p.replies.map((r) => (r.id === id ? { ...r, body, editedAt } : r)) },
      ),
    )
  }

  async function handleDeleteReply(reply: EventReply) {
    if (!confirm('ลบข้อความนี้?')) return
    const { error } = await deleteEventReply(reply.id)
    if (error) return alert(`ลบไม่สำเร็จ: ${error}`)
    setPosts((prev) =>
      prev.map((p) =>
        p.id === reply.postId
          ? { ...p, replyCount: Math.max(p.replyCount - 1, 0), replies: p.replies.filter((r) => r.id !== reply.id) }
          : p,
      ),
    )
  }

  return (
    <section id="posts" className="scroll-mt-24">
      <h2 className="text-h2 font-bold text-ink">ความประทับใจจากงาน</h2>
      <p className="mt-1 text-body-sm text-secondary">
        {loading ? 'กำลังโหลด…' : visible.length > 0 ? `${visible.length} โพสต์จากสมาชิก CosMate` : 'ไปงานนี้มา? มาเล่าให้ฟังหน่อย'}
      </p>

      {canPost && ready && (
        userId ? (
          <Composer eventId={eventId} onPosted={reload} />
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card bg-sunken p-4">
            <p className="text-body text-ink">ไปงานนี้มาเหมือนกัน? เข้าสู่ระบบเพื่อแชร์รูปและความประทับใจ</p>
            <Link
              href={loginHref(`/events/${eventId}#posts`)}
              className="lift focus-ring inline-flex min-h-11 items-center rounded-full border border-line bg-brand px-5 text-body font-bold text-white active:bg-brand-strong"
            >
              เข้าสู่ระบบ
            </Link>
          </div>
        )
      )}

      {loading ? (
        <div className="mt-5 space-y-4">
          {[0, 1].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-card bg-sunken" />
          ))}
        </div>
      ) : loadError ? (
        <p role="alert" className="mt-5 rounded-card bg-danger-subtle p-4 text-body-sm text-danger">
          โหลดโพสต์ไม่สำเร็จ: {loadError}
        </p>
      ) : visible.length === 0 ? (
        <div className="mt-5 flex flex-col items-center px-6 py-10 text-center">
          <ChatsCircleIcon size={36} className="text-muted" aria-hidden />
          <p className="mt-2 text-h3 font-semibold text-ink">ยังไม่มีใครโพสต์ในงานนี้</p>
          {canPost && <p className="mt-1 text-body-sm text-secondary">เป็นคนแรกที่แชร์รูปและความประทับใจ</p>}
        </div>
      ) : (
        <ul className="mt-5 space-y-4">
          {visible.map((p) => (
            <li key={p.id}>
              <PostCard
                post={p}
                userId={userId}
                eventId={eventId}
                likes={likes}
                onLike={handleLike}
                onDelete={() => handleDeletePost(p)}
                onDeleteReply={handleDeleteReply}
                onEdited={handleEdited}
                onReplied={reload}
                onOpenImage={(index) => setViewer({ post: p, index })}
              />
            </li>
          ))}
        </ul>
      )}

      {viewer && (
        <Lightbox
          post={viewer.post}
          index={viewer.index}
          onIndex={(index) => setViewer({ ...viewer, index })}
          onClose={() => setViewer(null)}
        />
      )}
    </section>
  )
}

// ---------- เขียนโพสต์ ----------

function Composer({ eventId, onPosted }: { eventId: string; onPosted: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [body, setBody] = useState('')
  const [files, setFiles] = useState<{ file: File; preview: string }[]>([])
  const [anonymous, setAnonymous] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null)

  // คืนหน่วยความจำของรูปตัวอย่างตอนออกจากหน้า (ตัวที่ถูกเอาออกระหว่างทางคืนทันทีใน removeFile)
  const filesRef = useRef(files)
  useEffect(() => {
    filesRef.current = files
  }, [files])
  useEffect(() => () => filesRef.current.forEach((f) => URL.revokeObjectURL(f.preview)), [])

  const length = postLength(body)
  const over = length > MAX_POST_LENGTH
  const empty = length === 0 && files.length === 0

  function pick(list: FileList | null) {
    if (!list) return
    const room = MAX_POST_IMAGES - files.length
    const picked = Array.from(list).slice(0, Math.max(0, room))
    setFiles((prev) => [...prev, ...picked.map((file) => ({ file, preview: URL.createObjectURL(file) }))])
    setMessage(list.length > room ? { tone: 'error', text: `แนบรูปได้ไม่เกิน ${MAX_POST_IMAGES} รูปต่อโพสต์` } : null)
    if (inputRef.current) inputRef.current.value = ''
  }

  function removeFile(i: number) {
    URL.revokeObjectURL(files[i].preview)
    setFiles((prev) => prev.filter((_, j) => j !== i))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (empty || over) return
    setBusy(true)
    setMessage(null)
    const { error } = await createEventPost({ eventId, body, files: files.map((f) => f.file), anonymous })
    setBusy(false)
    if (error) return setMessage({ tone: 'error', text: error })
    files.forEach((f) => URL.revokeObjectURL(f.preview))
    setFiles([])
    setBody('')
    setMessage({ tone: 'ok', text: 'โพสต์เรียบร้อย ขอบคุณที่มาแชร์!' })
    onPosted()
  }

  return (
    <form onSubmit={submit} className="mt-4 rounded-card border border-line bg-surface p-4">
      <label htmlFor="post-body" className="sr-only">
        ความประทับใจที่มีต่องาน
      </label>
      <textarea
        id="post-body"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={3}
        placeholder="งานเป็นยังไงบ้าง? คอสเป็นใคร เจออะไรประทับใจ…"
        className="w-full resize-y rounded-control border border-line bg-surface px-3 py-2.5 text-body text-ink outline-none transition placeholder:text-muted focus:border-brand-strong focus:ring-[3px] focus:ring-brand/25"
      />

      {files.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {files.map((f, i) => (
            <li key={f.preview} className="relative h-20 w-16 overflow-hidden rounded-control border border-line">
              <img src={f.preview} alt="" className="h-full w-full object-cover" />
              {!busy && (
                <button
                  type="button"
                  aria-label="เอารูปนี้ออก"
                  onClick={() => removeFile(i)}
                  className="absolute right-0.5 top-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-line bg-surface"
                >
                  <XIcon size={12} weight="bold" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy || files.length >= MAX_POST_IMAGES}
          className="lift focus-ring inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-body font-semibold text-ink disabled:opacity-40"
        >
          <CameraIcon size={20} aria-hidden />
          แนบรูป {files.length}/{MAX_POST_IMAGES}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          hidden
          onChange={(e) => pick(e.target.files)}
        />
        <label className="flex items-center gap-2 text-body-sm text-ink">
          <input
            type="checkbox"
            checked={anonymous}
            onChange={(e) => setAnonymous(e.target.checked)}
            className="h-4 w-4 accent-[#E4487D]"
          />
          ไม่แสดงชื่อของฉัน
        </label>
        <div className="ml-auto flex items-center gap-3">
          <CharCount length={length} />
          <button
            type="submit"
            disabled={busy || empty || over}
            className="lift focus-ring inline-flex min-h-11 items-center rounded-full border border-line bg-brand px-5 text-body font-bold text-white active:bg-brand-strong disabled:opacity-40"
          >
            {busy ? 'กำลังโพสต์…' : 'โพสต์'}
          </button>
        </div>
      </div>

      {message && (
        <p role="status" className={`mt-3 text-body-sm ${message.tone === 'error' ? 'text-danger' : 'text-success'}`}>
          {message.text}
        </p>
      )}
    </form>
  )
}

// ตัวนับตัวอักษร: เกินแล้วเป็นสีแดงและติดลบ ให้รู้ว่าต้องลบออกเท่าไหร่
function CharCount({ length }: { length: number }) {
  const left = MAX_POST_LENGTH - length
  return (
    <span aria-live="polite" className={`text-body-sm tabular-nums ${left < 0 ? 'font-semibold text-danger' : left <= 20 ? 'text-warning' : 'text-muted'}`}>
      {left < 0 ? `เกิน ${-left}` : `${length}/${MAX_POST_LENGTH}`}
    </span>
  )
}

// ---------- โพสต์ ----------

function PostCard({
  post,
  userId,
  eventId,
  likes,
  onLike,
  onDelete,
  onDeleteReply,
  onEdited,
  onReplied,
  onOpenImage,
}: {
  post: EventPost
  userId: string | null
  eventId: string
  likes: Likes
  onLike: (kind: 'post' | 'reply', id: string) => Promise<void>
  onDelete: () => void
  onDeleteReply: (reply: EventReply) => void
  onEdited: (kind: 'post' | 'reply', id: string, body: string, editedAt: string, images?: EventPost['images']) => void
  onReplied: () => Promise<void>
  onOpenImage: (index: number) => void
}) {
  // null = ไม่ได้เปิดช่องตอบ · { to: null } = ตอบโพสต์ · { to: reply } = ตอบคำตอบของคนนั้น (@ชื่อ)
  const [replying, setReplying] = useState<{ to: EventReply | null } | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [editing, setEditing] = useState(false)
  const mine = post.userId === userId

  const replies = post.replies.filter((r) => !r.isHidden || r.userId === userId)
  const shown = showAll ? replies : replies.slice(-REPLIES_PREVIEW)
  const loginLink = loginHref(`/events/${eventId}#posts`)

  return (
    <article className="rounded-card border border-line bg-surface p-4">
      <header className="flex items-start gap-3">
        <Avatar name={post.authorName} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-body font-semibold text-ink">{post.authorName}</p>
          <p className="text-caption text-muted">
            {formatDateTime(post.createdAt)}
            {post.editedAt && <span title={`แก้ไขเมื่อ ${formatDateTime(post.editedAt)}`}> · แก้ไขแล้ว</span>}
          </p>
        </div>
        {mine && !editing && (
          <OwnerMenu label="ตัวเลือกโพสต์" canEdit={!post.isHidden} onEdit={() => setEditing(true)} onDelete={onDelete} />
        )}
      </header>

      {post.isHidden && (
        <p className="mt-3 rounded-control bg-danger-subtle px-3 py-1.5 text-body-sm font-semibold text-danger">
          ร้านซ่อนโพสต์นี้ไว้ เห็นแค่คุณ
        </p>
      )}

      {editing ? (
        <TextEditor
          post={post}
          initial={post.body}
          onCancel={() => setEditing(false)}
          onSaved={(body, editedAt, images) => {
            setEditing(false)
            onEdited('post', post.id, body, editedAt, images)
          }}
        />
      ) : (
        post.body && <p className="mt-3 whitespace-pre-line break-words text-body text-ink">{post.body}</p>
      )}

      {/* ระหว่างแก้ รูปอยู่ในช่องแก้ไข (ลบ/เพิ่มได้) */}
      {!editing && post.images.length > 0 && <ImageGrid post={post} onOpen={onOpenImage} />}

      <div className="mt-3 flex items-center gap-1 border-t border-line-subtle pt-2">
        <LikeButton
          liked={likes.posts.has(post.id)}
          count={post.likeCount}
          loginLink={userId ? null : loginLink}
          onToggle={() => onLike('post', post.id)}
        />
        {userId ? (
          <button
            type="button"
            onClick={() => setReplying({ to: null })}
            className="focus-ring inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-body-sm font-semibold text-secondary hover:bg-sunken hover:text-ink"
          >
            <ChatCircleIcon size={18} aria-hidden />
            ตอบกลับ{post.replyCount > 0 && <span className="tabular-nums"> · {post.replyCount}</span>}
          </button>
        ) : (
          <Link
            href={loginLink}
            className="focus-ring inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-body-sm font-semibold text-secondary hover:bg-sunken hover:text-ink"
          >
            <ChatCircleIcon size={18} aria-hidden />
            ตอบกลับ{post.replyCount > 0 && <span className="tabular-nums"> · {post.replyCount}</span>}
          </Link>
        )}
      </div>

      {(replies.length > 0 || replying) && (
        <div className="mt-2 space-y-3 border-l-2 border-line-subtle pl-3 sm:ml-5 sm:pl-4">
          {replies.length > shown.length && (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="focus-ring rounded-full text-body-sm font-semibold text-secondary underline underline-offset-2 hover:text-ink"
            >
              ดูข้อความก่อนหน้าอีก {replies.length - shown.length} ข้อความ
            </button>
          )}
          {shown.map((r) => (
            <ReplyItem
              key={r.id}
              reply={r}
              userId={userId}
              liked={likes.replies.has(r.id)}
              loginLink={loginLink}
              onLike={() => onLike('reply', r.id)}
              onReply={() => setReplying({ to: r })}
              onDelete={() => onDeleteReply(r)}
              onEdited={(body, editedAt) => onEdited('reply', r.id, body, editedAt)}
            />
          ))}
          {replying && (
            <ReplyComposer
              postId={post.id}
              to={replying.to}
              onCancel={() => setReplying(null)}
              onSent={async () => {
                setReplying(null)
                setShowAll(true)
                await onReplied()
              }}
            />
          )}
        </div>
      )}
    </article>
  )
}

// รูปย่อเรียงแถว (กดดูขนาดเต็มใน Lightbox) — รูปเดียวเป็นแนวตั้งเล็กน้อยรับรูปคอสเพลย์ · หลายรูปเป็นจัตุรัสเท่ากัน
function ImageGrid({ post, onOpen }: { post: EventPost; onOpen: (index: number) => void }) {
  const n = post.images.length
  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {post.images.map((img, i) => (
        <button
          key={img.path}
          type="button"
          onClick={() => onOpen(i)}
          aria-label={`ดูรูปที่ ${i + 1} จาก ${n} ของ ${post.authorName}`}
          className={`focus-ring group relative overflow-hidden rounded-control border border-line bg-sunken ${
            n === 1 ? 'h-48 w-36 sm:h-56 sm:w-44' : 'h-24 w-24 sm:h-28 sm:w-28'
          }`}
        >
          <img
            src={img.url}
            alt=""
            loading="lazy"
            className={`h-full w-full object-cover transition duration-300 group-hover:scale-[1.03] ${post.isHidden ? 'opacity-40' : ''}`}
          />
        </button>
      ))}
    </div>
  )
}

// ---------- คำตอบ ----------

function ReplyItem({
  reply,
  userId,
  liked,
  loginLink,
  onLike,
  onReply,
  onDelete,
  onEdited,
}: {
  reply: EventReply
  userId: string | null
  liked: boolean
  loginLink: string
  onLike: () => Promise<void>
  onReply: () => void
  onDelete: () => void
  onEdited: (body: string, editedAt: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const mine = reply.userId === userId

  if (editing) {
    return (
      <div className="flex items-start gap-2.5">
        <Avatar name={reply.authorName} size="sm" />
        <div className="min-w-0 flex-1">
          <TextEditor
            replyId={reply.id}
            initial={reply.body}
            small
            onCancel={() => setEditing(false)}
            onSaved={(body, editedAt) => {
              setEditing(false)
              onEdited(body, editedAt)
            }}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="flex items-start gap-2.5">
      <Avatar name={reply.authorName} size="sm" />
      <div className="min-w-0 flex-1">
        {/* ปุ่ม … อยู่ข้างกล่องข้อความแบบ Facebook */}
        <div className="flex items-center gap-1">
          <div className={`min-w-0 rounded-control bg-sunken px-3 py-2 ${reply.isHidden ? 'opacity-60' : ''}`}>
            <p className="text-body-sm font-semibold text-ink">{reply.authorName}</p>
            {reply.isHidden && <p className="text-caption font-semibold text-danger">ร้านซ่อนข้อความนี้ไว้ เห็นแค่คุณ</p>}
            <p className="whitespace-pre-line break-words text-body-sm text-ink">
              {reply.replyToName && <span className="font-semibold text-brand-strong">@{reply.replyToName} </span>}
              {reply.body}
            </p>
          </div>
          {mine && (
            <OwnerMenu label="ตัวเลือกข้อความ" small canEdit={!reply.isHidden} onEdit={() => setEditing(true)} onDelete={onDelete} />
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-1 text-caption text-muted">
          <span className="px-1">
            {formatDateTime(reply.createdAt)}
            {reply.editedAt && <span title={`แก้ไขเมื่อ ${formatDateTime(reply.editedAt)}`}> · แก้ไขแล้ว</span>}
          </span>
          <LikeButton liked={liked} count={reply.likeCount} loginLink={userId ? null : loginLink} onToggle={onLike} small />
          {userId && (
            <button
              type="button"
              onClick={onReply}
              className="focus-ring inline-flex min-h-8 items-center rounded-full px-2 font-semibold text-secondary hover:bg-sunken hover:text-ink"
            >
              ตอบกลับ
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ---------- เมนู … ของเจ้าของ (แก้ไข / ลบ) ----------

function OwnerMenu({
  label,
  canEdit,
  onEdit,
  onDelete,
  small = false,
}: {
  label: string
  canEdit: boolean // ร้านซ่อนแล้วแก้ไม่ได้ ลบได้อย่างเดียว
  onEdit: () => void
  onDelete: () => void
  small?: boolean
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // เปิดเมนู → โฟกัสตัวเลือกแรก · คลิกข้างนอกหรือกด Esc → ปิดแล้วคืนโฟกัสให้ปุ่ม …
  useEffect(() => {
    if (!open) return
    menuRef.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus()
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // ลูกศรขึ้น/ลงเลื่อนระหว่างตัวเลือกในเมนู
  function onMenuKey(e: React.KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])
    const i = items.indexOf(document.activeElement as HTMLElement)
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
  }

  const pick = (fn: () => void) => () => {
    setOpen(false)
    fn()
  }

  return (
    <div ref={rootRef} className="relative flex-shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`focus-ring flex items-center justify-center rounded-full text-secondary hover:bg-sunken hover:text-ink ${
          small ? 'h-8 w-8' : 'h-9 w-9'
        } ${open ? 'bg-sunken text-ink' : ''}`}
      >
        <DotsThreeIcon size={small ? 18 : 22} weight="bold" aria-hidden />
      </button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          className="absolute right-0 top-full z-20 mt-1 w-44 overflow-hidden rounded-control border border-line bg-surface py-1 shadow-overlay"
        >
          {canEdit && (
            <button
              type="button"
              role="menuitem"
              onClick={pick(onEdit)}
              className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-body-sm font-semibold text-ink outline-none hover:bg-sunken focus-visible:bg-sunken"
            >
              <PencilSimpleIcon size={18} aria-hidden />
              แก้ไขข้อความ
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={pick(onDelete)}
            className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-body-sm font-semibold text-danger outline-none hover:bg-danger-subtle focus-visible:bg-danger-subtle"
          >
            <TrashIcon size={18} aria-hidden />
            ลบ
          </button>
        </div>
      )}
    </div>
  )
}

// แก้โพสต์/ข้อความตอบกลับในที่เดิม · Esc = ยกเลิก · Ctrl/⌘+Enter = บันทึก
// แก้โพสต์ (ส่ง post มา) ลบรูปเดิมหรือเพิ่มรูปใหม่ได้ รวมไม่เกิน 4 รูป · ข้อความตอบกลับแก้ได้แค่ข้อความ
function TextEditor({
  post,
  replyId,
  initial,
  small = false,
  onCancel,
  onSaved,
}: {
  post?: EventPost
  replyId?: string
  initial: string
  small?: boolean
  onCancel: () => void
  onSaved: (body: string, editedAt: string, images?: EventPost['images']) => void
}) {
  const id = post?.id ?? replyId ?? ''
  const [body, setBody] = useState(initial)
  // รูปเดิมที่ยังเก็บไว้ (path) + รูปใหม่ที่เลือกเพิ่ม
  const [keep, setKeep] = useState<string[]>(() => post?.images.map((i) => i.path) ?? [])
  const [added, setAdded] = useState<{ file: File; preview: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const length = postLength(body)
  const imageCount = keep.length + added.length
  const imagesChanged = !!post && (added.length > 0 || keep.length !== post.images.length)
  const unchanged = body.trim() === initial.trim() && !imagesChanged
  const invalid = length > MAX_POST_LENGTH || (length === 0 && (!post || imageCount === 0))

  // เปิดแล้วโฟกัสพร้อมวางเคอร์เซอร์ท้ายข้อความ
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])

  // คืนหน่วยความจำรูปตัวอย่างตอนปิดช่องแก้ (ตัวที่เอาออกระหว่างทางคืนทันทีใน removeAdded)
  const addedRef = useRef(added)
  useEffect(() => {
    addedRef.current = added
  }, [added])
  useEffect(() => () => addedRef.current.forEach((a) => URL.revokeObjectURL(a.preview)), [])

  function pick(list: FileList | null) {
    if (!list) return
    const room = MAX_POST_IMAGES - imageCount
    const picked = Array.from(list).slice(0, Math.max(0, room))
    setAdded((prev) => [...prev, ...picked.map((file) => ({ file, preview: URL.createObjectURL(file) }))])
    setError(list.length > room ? `แนบรูปได้ไม่เกิน ${MAX_POST_IMAGES} รูปต่อโพสต์` : null)
    if (fileRef.current) fileRef.current.value = ''
  }

  function removeAdded(i: number) {
    URL.revokeObjectURL(added[i].preview)
    setAdded((prev) => prev.filter((_, j) => j !== i))
  }

  async function save() {
    if (unchanged) return onCancel()
    if (invalid) return
    setBusy(true)
    setError(null)
    if (post) {
      const res = await editEventPost(post, body, keep, added.map((a) => a.file))
      setBusy(false)
      if ('error' in res) return setError(res.error)
      onSaved(body.trim(), res.editedAt, res.images)
    } else {
      const res = await editEventReply(id, body)
      setBusy(false)
      if ('error' in res) return setError(res.error)
      onSaved(body.trim(), res.editedAt)
    }
  }

  const thumb = 'relative h-20 w-16 overflow-hidden rounded-control border border-line bg-sunken'
  const removeBtn =
    'absolute right-0.5 top-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-line bg-surface hover:bg-danger-subtle hover:text-danger'

  return (
    <div className={small ? '' : 'mt-3'}>
      <label htmlFor={`edit-${id}`} className="sr-only">
        แก้ไขข้อความ
      </label>
      <textarea
        id={`edit-${id}`}
        ref={ref}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onCancel()
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save()
        }}
        rows={small ? 2 : 3}
        className={`w-full resize-y rounded-control border border-line bg-surface px-3 py-2 text-ink outline-none transition focus:border-brand-strong focus:ring-[3px] focus:ring-brand/25 ${
          small ? 'text-body-sm' : 'text-body'
        }`}
      />

      {post && (
        <div className="mt-2">
          <ul className="flex flex-wrap gap-2">
            {post.images
              .filter((img) => keep.includes(img.path))
              .map((img) => (
                <li key={img.path} className={thumb}>
                  <img src={img.url} alt="" className="h-full w-full object-cover" />
                  {!busy && (
                    <button
                      type="button"
                      aria-label="เอารูปนี้ออก"
                      onClick={() => setKeep((prev) => prev.filter((p) => p !== img.path))}
                      className={removeBtn}
                    >
                      <XIcon size={12} weight="bold" />
                    </button>
                  )}
                </li>
              ))}
            {added.map((a, i) => (
              <li key={a.preview} className={thumb}>
                <img src={a.preview} alt="" className="h-full w-full object-cover" />
                {!busy && (
                  <button type="button" aria-label="เอารูปนี้ออก" onClick={() => removeAdded(i)} className={removeBtn}>
                    <XIcon size={12} weight="bold" />
                  </button>
                )}
              </li>
            ))}
            {imageCount < MAX_POST_IMAGES && !busy && (
              <li>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="focus-ring flex h-20 w-16 flex-col items-center justify-center gap-0.5 rounded-control border border-dashed border-line text-caption font-semibold text-secondary hover:bg-sunken hover:text-ink"
                >
                  <CameraIcon size={18} aria-hidden />
                  เพิ่มรูป
                </button>
              </li>
            )}
          </ul>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            hidden
            onChange={(e) => pick(e.target.files)}
          />
          <p className="mt-1 text-caption text-muted">
            รูป {imageCount}/{MAX_POST_IMAGES}
          </p>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-1 text-caption text-danger">
          {error}
        </p>
      )}
      <div className="mt-1.5 flex items-center justify-end gap-2">
        <CharCount length={length} />
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="focus-ring inline-flex min-h-9 items-center rounded-full px-3 text-body-sm font-semibold text-secondary hover:bg-sunken disabled:opacity-40"
        >
          ยกเลิก
        </button>
        <button
          type="button"
          onClick={save}
          disabled={busy || invalid}
          className="lift focus-ring inline-flex min-h-9 items-center rounded-full border border-line bg-brand px-4 text-body-sm font-bold text-white active:bg-brand-strong disabled:opacity-40"
        >
          {busy ? 'กำลังบันทึก…' : 'บันทึก'}
        </button>
      </div>
    </div>
  )
}

function ReplyComposer({
  postId,
  to,
  onCancel,
  onSent,
}: {
  postId: string
  to: EventReply | null
  onCancel: () => void
  onSent: () => Promise<void>
}) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<HTMLTextAreaElement>(null)
  const length = postLength(body)

  // เปิดช่องตอบ (หรือเปลี่ยนคนที่ตอบ) → โฟกัสช่องพิมพ์ทันที
  useEffect(() => {
    ref.current?.focus()
  }, [to])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const res = await createEventReply({ postId, body, replyTo: to?.id ?? null })
    setBusy(false)
    if (res.error) return setError(res.error)
    setBody('')
    await onSent()
  }

  return (
    <form onSubmit={submit} className="rounded-control border border-line bg-surface p-2.5">
      {to && (
        <p className="mb-1.5 text-caption text-secondary">
          ตอบกลับ <span className="font-semibold text-ink">@{to.authorName}</span>
        </p>
      )}
      <label htmlFor={`reply-${postId}`} className="sr-only">
        ข้อความตอบกลับ
      </label>
      <textarea
        id={`reply-${postId}`}
        ref={ref}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onCancel()}
        rows={2}
        placeholder="เขียนข้อความตอบกลับ…"
        className="w-full resize-y rounded-control border border-line-subtle bg-surface px-3 py-2 text-body-sm text-ink outline-none transition placeholder:text-muted focus:border-brand-strong focus:ring-[3px] focus:ring-brand/25"
      />
      {error && (
        <p role="alert" className="mt-1 text-caption text-danger">
          {error}
        </p>
      )}
      <div className="mt-1.5 flex items-center justify-end gap-2">
        <CharCount length={length} />
        <button
          type="button"
          onClick={onCancel}
          className="focus-ring inline-flex min-h-9 items-center rounded-full px-3 text-body-sm font-semibold text-secondary hover:bg-sunken"
        >
          ยกเลิก
        </button>
        <button
          type="submit"
          disabled={busy || length === 0 || length > MAX_POST_LENGTH}
          className="lift focus-ring inline-flex min-h-9 items-center rounded-full border border-line bg-brand px-4 text-body-sm font-bold text-white active:bg-brand-strong disabled:opacity-40"
        >
          {busy ? 'กำลังส่ง…' : 'ส่ง'}
        </button>
      </div>
    </form>
  )
}

// ---------- ชิ้นส่วนเล็ก ----------

function LikeButton({
  liked,
  count,
  loginLink,
  onToggle,
  small = false,
}: {
  liked: boolean
  count: number
  loginLink: string | null // ยังไม่ล็อกอิน → เป็นลิงก์ไปหน้าล็อกอินแทน
  onToggle: () => Promise<void>
  small?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const cls = `focus-ring inline-flex items-center gap-1 rounded-full font-semibold hover:bg-sunken ${
    small ? 'min-h-8 px-2' : 'min-h-10 px-3 text-body-sm'
  } ${liked ? 'text-brand-strong' : 'text-secondary hover:text-ink'}`
  const content = (
    <>
      <HeartIcon size={small ? 14 : 18} weight={liked ? 'fill' : 'regular'} aria-hidden />
      <span className="tabular-nums">{count > 0 ? count : 'ถูกใจ'}</span>
    </>
  )

  if (loginLink) {
    return (
      <Link href={loginLink} className={cls} aria-label={`ถูกใจ (${count}) · เข้าสู่ระบบก่อน`}>
        {content}
      </Link>
    )
  }
  return (
    <button
      type="button"
      disabled={busy}
      aria-pressed={liked}
      aria-label={`${liked ? 'เลิกถูกใจ' : 'ถูกใจ'} (${count})`}
      onClick={async () => {
        setBusy(true)
        await onToggle()
        setBusy(false)
      }}
      className={cls}
    >
      {content}
    </button>
  )
}

function Avatar({ name, size = 'md' }: { name: string; size?: 'md' | 'sm' }) {
  return (
    <span
      aria-hidden
      className={`flex flex-shrink-0 items-center justify-center rounded-full border border-line bg-sunken font-bold text-ink ${
        size === 'sm' ? 'h-8 w-8 text-caption' : 'h-10 w-10 text-body'
      }`}
    >
      {Array.from(name.trim())[0] ?? '?'}
    </span>
  )
}

function Lightbox({
  post,
  index,
  onIndex,
  onClose,
}: {
  post: EventPost
  index: number
  onIndex: (i: number) => void
  onClose: () => void
}) {
  const n = post.images.length
  const img = post.images[index]

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft') onIndex((index - 1 + n) % n)
      if (e.key === 'ArrowRight') onIndex((index + 1) % n)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [index, n, onIndex, onClose])

  if (!img) return null
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`รูปจากโพสต์ของ ${post.authorName}`}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4"
      onClick={onClose}
    >
      <div className="relative flex max-h-full max-w-3xl flex-col" onClick={(e) => e.stopPropagation()}>
        <img
          src={img.url}
          alt={`รูปที่ ${index + 1} จาก ${n} ของ ${post.authorName}`}
          className="max-h-[78vh] w-auto rounded-card object-contain"
        />
        {/* ดูรูปอย่างเดียว ไม่แสดงข้อความโพสต์ซ้ำ — บอกแค่เจ้าของรูปและลำดับรูป */}
        <p className="mt-3 text-center font-semibold text-white">
          {post.authorName}
          {n > 1 && <span className="font-normal text-white/70"> · {index + 1}/{n}</span>}
        </p>
      </div>
      <button
        type="button"
        aria-label="ปิด"
        onClick={onClose}
        // ดูรูปเต็มจอ ไม่มีกล่อง → ปุ่มแบบเดียวกับป๊อปอัปอื่น วางที่มุมขวาบนของจอ
        className="lift focus-ring absolute right-4 top-4 z-10 flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-ink bg-surface text-ink"
      >
        <XIcon size={20} weight="bold" />
      </button>
      {n > 1 && (
        <>
          <button
            type="button"
            aria-label="รูปก่อนหน้า"
            onClick={(e) => {
              e.stopPropagation()
              onIndex((index - 1 + n) % n)
            }}
            className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <CaretLeftIcon size={22} />
          </button>
          <button
            type="button"
            aria-label="รูปถัดไป"
            onClick={(e) => {
              e.stopPropagation()
              onIndex((index + 1) % n)
            }}
            className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <CaretRightIcon size={22} />
          </button>
        </>
      )}
    </div>
  )
}
