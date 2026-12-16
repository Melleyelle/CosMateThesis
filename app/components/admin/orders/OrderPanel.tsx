'use client'
/* eslint-disable @next/next/no-img-element */

// แผงขวาของหน้าออเดอร์ (คิวงาน): แสดงเฉพาะฟอร์มของงานที่ออเดอร์นี้ต้องทำ
// ทำเสร็จแล้วเรียก onDone → หน้ารายการเลื่อนไปออเดอร์ถัดไปในคิวเดียวกันเอง

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  BankIcon,
  IdentificationCardIcon,
  LightningIcon,
  CalendarBlankIcon,
  CalendarCheckIcon,
  CameraIcon,
  CaretRightIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockCounterClockwiseIcon,
  ClockIcon,
  CopyIcon,
  ImageIcon,
  MapPinIcon,
  MinusCircleIcon,
  PackageIcon,
  PhoneIcon,
  ProhibitIcon,
  ReceiptIcon,
  StorefrontIcon,
  TShirtIcon,
  WarningCircleIcon,
  WarningIcon,
  XIcon,
} from '@phosphor-icons/react'
import { StatusBadge, primaryButtonClass, secondaryButtonClass } from '@/app/components/admin/ui'
import WebcamCapture from '@/app/components/admin/orders/WebcamCapture'
import { pieceRefundOf, shoeRefundOf, type OrderLine, type OrderSummary, type ShoeSourcingStatus } from '@/utils/customer/fetchOrders'
import { riderAreaOk, type BookingSettings } from '@/utils/customer/bookingSettings'
import { ADMIN_STATUS_LABEL, orderBadge } from '@/utils/admin/statusTone'
import { ORDER_STATUS_LABEL } from '@/utils/orderStatus'
import { translateRpcError } from '@/utils/bookingErrors'
import { formatBaht, formatDateTime, formatThaiDateWithWeekday } from '@/utils/dateUtils'
import { SENDER_REASON, checkSenderName } from '@/utils/nameMatch'
import { normalizeTracking, returnCarrierName, riderLink, shipCarrierName, trackingProblem } from '@/utils/tracking'
import {
  ACTOR_LABEL,
  DEDUCTION_LABEL,
  fetchOrderDetail,
  fetchPackChecklist,
  fullAddress,
  handoverOrder,
  isGoodsCheck,
  lateDays,
  markGoodsRefund,
  markRefund,
  receiveAndInspect,
  refundKindOf,
  refundPurchase,
  returnByDate,
  setOrderStatus,
  setPieceSourcing,
  setShoeSourcing,
  shipRider,
  notifyCustomer,
  shipOrder,
  taskOf,
  uploadEvidence,
  type DeductionInput,
  type OrderDetail,
} from '@/utils/admin/orderOps'

type PanelProps = {
  order: OrderSummary
  settings: BookingSettings
  today: string
  position: string
  onDone: (message: string) => void
}

export default function OrderPanel({ order, settings, today, position, onDone }: PanelProps) {
  // เก็บรายละเอียดคู่กับออเดอร์ที่โหลดมา: เปลี่ยนออเดอร์หรือออเดอร์ถูกอัปเดต → key ไม่ตรง = ยังไม่มีข้อมูล (แสดงกำลังโหลด)
  const detailKey = `${order.id}:${order.updatedAt}`
  const [loaded, setLoaded] = useState<{ key: string; detail: OrderDetail } | null>(null)
  const detail = loaded?.key === detailKey ? loaded.detail : null
  const task = taskOf(order, today)
  const badge = orderBadge(order)
  // ลูกค้านำชุดมาคืนที่ร้าน / ไรเดอร์มาส่งคืน (ยังไม่ได้กรอกเลขพัสดุคืน) → เปิดฟอร์มตรวจคืนเฉพาะออเดอร์นี้
  const [walkInFor, setWalkInFor] = useState<{ id: string; method: 'walk_in' | 'rider' } | null>(null)
  const walkIn = walkInFor?.id === order.id && order.status === 'active' ? walkInFor.method : false
  const canWalkIn = order.status === 'active' && !order.returnTrackingNo
  // ไรเดอร์มาส่งคืนโดยลูกค้าไม่ได้กดยืนยัน (Step 53) · เฉพาะที่อยู่ในพื้นที่ไรเดอร์ · นับวันคืนช้าถึงวันนี้
  const canRiderReturn = canWalkIn && order.deliveryMethod !== 'pickup' && riderAreaOk(settings, order.shipProvince)

  useEffect(() => {
    let alive = true
    fetchOrderDetail(order.id).then((d) => alive && setLoaded({ key: detailKey, detail: d }))
    return () => {
      alive = false
    }
  }, [order.id, detailKey])

  return (
    <section aria-label={`จัดการออเดอร์ ${order.orderNumber}`} className="overflow-hidden rounded-card border border-line-subtle bg-white">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line-subtle bg-brand-subtle px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-mono text-lg font-bold text-ink">{order.orderNumber}</h2>
            <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
            {order.deliveryMethod === 'pickup' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2 py-0.5 text-xs font-semibold text-ink">
                <StorefrontIcon size={12} weight="bold" />
                รับที่ร้าน
              </span>
            )}
            {order.deliveryMethod === 'rider' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2 py-0.5 text-xs font-semibold text-ink">
                <LightningIcon size={12} weight="bold" />
                ส่งด่วนไรเดอร์
              </span>
            )}
            {detail && payerMismatch(detail) && <StatusBadge tone="action">ชื่อผู้โอนไม่ตรงกับผู้เช่า</StatusBadge>}
          </div>
          <p className="mt-0.5 text-sm text-secondary">
            {order.shipName} · {order.shipPhone} · สั่งเมื่อ {formatDateTime(order.createdAt)}
          </p>
        </div>
        {position && <span className="text-xs text-muted">{position}</span>}
      </header>

      {sourcingTasks(order).map(({ line, task }) => (
        <SourcingCard key={`${task.key}:${task.status}`} order={order} line={line} task={task} onDone={onDone} />
      ))}

      {task === 'pack' && <PackForm key={order.id} order={order} onDone={onDone} />}
      {task === 'slip' && <SlipReview key={order.id} order={order} detail={detail} onDone={onDone} />}
      {walkIn ? (
        <InspectForm
          key={`${order.id}-walkin`}
          order={order}
          detail={detail}
          settings={settings}
          today={today}
          lostOnly={false}
          walkIn={walkIn}
          onCancelWalkIn={() => setWalkInFor(null)}
          onDone={onDone}
        />
      ) : (
        (task === 'inspect' || task === 'lost') && (
          <InspectForm key={order.id} order={order} detail={detail} settings={settings} today={today} lostOnly={task === 'lost'} onDone={onDone} />
        )
      )}
      {task === 'refund' &&
        (refundKindOf(order) === 'goods' ? (
          <GoodsRefundForm key={order.id} order={order} onDone={onDone} />
        ) : (
          <RefundForm key={order.id} order={order} detail={detail} onDone={onDone} />
        ))}
      {task === 'view' && !walkIn && <WaitingNote order={order} today={today} />}
      {canWalkIn && !walkIn && (task === 'view' || task === 'lost') && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle bg-canvas px-5 py-3">
          <p className="text-sm text-secondary">
            {canRiderReturn ? 'ลูกค้านำมาคืนเอง หรือไรเดอร์มาส่งโดยลูกค้าไม่ได้กดยืนยัน?' : 'ลูกค้านำชุดมาคืนที่ร้านเอง ไม่ได้ส่งพัสดุ?'}
          </p>
          <div className="flex flex-wrap gap-2">
            {canRiderReturn && (
              <button type="button" onClick={() => setWalkInFor({ id: order.id, method: 'rider' })} className={secondaryButtonClass}>
                <LightningIcon size={16} />
                ไรเดอร์มาส่งคืน
              </button>
            )}
            <button type="button" onClick={() => setWalkInFor({ id: order.id, method: 'walk_in' })} className={secondaryButtonClass}>
              <StorefrontIcon size={16} />
              รับคืนที่ร้าน
            </button>
          </div>
        </div>
      )}

      <OrderDetails order={order} detail={detail} openByDefault={task === 'view'} onDone={onDone} />
    </section>
  )
}

// ---------------------------------------------------------------------------
// ชิ้นส่วนร่วม
// ---------------------------------------------------------------------------

function Step({ n, title, hint, children }: { n: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5">
      <h3 className="text-[15px] font-semibold text-ink">
        <span className="text-brand-strong">{n}.</span> {title}
        {hint && <span className="ml-2 text-sm font-normal text-secondary">{hint}</span>}
      </h3>
      {children}
    </div>
  )
}

function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-control border border-[#F5C2C0] bg-danger-subtle px-3 py-2 text-sm font-medium text-danger">
      {children}
    </p>
  )
}

function Footer({ hint, children }: { hint: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle bg-canvas px-5 py-4">
      <p className="text-sm text-secondary">{hint}</p>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null)
  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(key)
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800)
    } catch {
      /* เบราว์เซอร์ไม่อนุญาต: ผู้ใช้คัดลอกเองได้จากข้อความ */
    }
  }
  return { copied, copy }
}

function AddressCard({ order }: { order: OrderSummary }) {
  const { copied, copy } = useCopy()
  const address = fullAddress(order)
  return (
    <div className="flex flex-wrap items-start gap-3 rounded-control border border-line px-4 py-3">
      <div className="min-w-0 flex-[1_1_260px]">
        <p className="text-xs text-muted">ที่อยู่จัดส่ง (จ่าหน้ากล่อง)</p>
        <p className="font-bold text-ink">
          {order.shipName} · {order.shipPhone}
        </p>
        <p className="text-[15px] text-ink">{address}</p>
        {order.customerNote && (
          <p className="mt-2 rounded-control bg-warning-subtle px-3 py-1.5 text-sm text-warning">หมายเหตุจากลูกค้า: {order.customerNote}</p>
        )}
      </div>
      <button
        type="button"
        onClick={() => copy('addr', `${order.shipName} ${order.shipPhone}\n${address}`)}
        className={`${secondaryButtonClass} whitespace-nowrap`}
      >
        {copied === 'addr' ? <CheckIcon size={16} weight="bold" /> : <CopyIcon size={16} />}
        {copied === 'addr' ? 'คัดลอกแล้ว' : 'คัดลอกที่อยู่'}
      </button>
    </div>
  )
}

// รับเองที่ร้าน: ไม่มีที่อยู่ แสดงผู้ติดต่อแทน (ไรเดอร์ที่มารับมักแจ้งชื่อผู้จอง)
function ContactCard({ order }: { order: OrderSummary }) {
  return (
    <div className="flex flex-wrap items-start gap-3 rounded-control border border-line px-4 py-3">
      <StorefrontIcon size={22} className="mt-0.5 flex-none text-brand-strong" />
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted">รับเองที่ร้าน · ผู้ติดต่อ</p>
        <p className="font-bold text-ink">
          {order.shipName} · {order.shipPhone}
        </p>
        <p className="text-sm text-secondary">ตรวจเลขออเดอร์ {order.orderNumber} กับผู้มารับก่อนส่งมอบ</p>
        {order.customerNote && (
          <p className="mt-2 rounded-control bg-warning-subtle px-3 py-1.5 text-sm text-warning">หมายเหตุจากลูกค้า: {order.customerNote}</p>
        )}
      </div>
    </div>
  )
}

// เลือกไฟล์ หรือถ่ายจากเว็บแคม → ย่อ → อัปโหลดทันที (กดยืนยันจะได้ไม่ต้องรออัปโหลด)
function PhotoPicker({
  orderId,
  stage,
  paths,
  onChange,
  max = 6,
}: {
  orderId: string
  stage: 'pack' | 'return'
  paths: string[]
  onChange: (paths: string[]) => void
  max?: number
}) {
  const [previews, setPreviews] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [camera, setCamera] = useState(false)
  const urlsRef = useRef<string[]>([])
  // กดถ่ายจากกล้องรัวได้เร็วกว่าอัปโหลดเสร็จ → ต่อคิวทีละชุด และอ่าน paths ล่าสุดจาก ref ไม่ให้รูปทับกันหาย
  const pathsRef = useRef(paths)
  const queueRef = useRef(Promise.resolve())
  const busy = pending > 0
  const remaining = max - paths.length - pending

  useEffect(() => {
    pathsRef.current = paths
  }, [paths])
  useEffect(() => () => urlsRef.current.forEach((u) => URL.revokeObjectURL(u)), [])

  function add(input: FileList | File[] | null) {
    const files = Array.from(input ?? []).slice(0, Math.max(0, remaining))
    if (!files.length) return
    setError(null)
    setPending((n) => n + files.length)
    queueRef.current = queueRef.current.then(async () => {
      for (const file of files) {
        const { path, error: err } = await uploadEvidence(orderId, stage, file)
        setPending((n) => n - 1)
        if (err || !path) {
          setError(err)
          continue
        }
        const url = URL.createObjectURL(file)
        urlsRef.current.push(url)
        setPreviews((p) => ({ ...p, [path]: url }))
        pathsRef.current = [...pathsRef.current, path]
        onChange(pathsRef.current)
      }
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2 empty:hidden">
        {paths.map((p, i) => (
          <div key={p} className="relative h-24 w-24 overflow-hidden rounded-control border border-line-subtle bg-sunken">
            {previews[p] && <img src={previews[p]} alt={`รูปที่ ${i + 1}`} className="h-full w-full object-cover" />}
            <button
              type="button"
              onClick={() => onChange(paths.filter((x) => x !== p))}
              aria-label={`เอารูปที่ ${i + 1} ออก`}
              className="absolute right-1 top-1 rounded-full border border-line bg-white p-1 text-ink"
            >
              <XIcon size={12} weight="bold" />
            </button>
          </div>
        ))}
        {busy && (
          <div className="flex h-24 w-24 items-center justify-center rounded-control border border-line-subtle bg-sunken text-center text-xs text-secondary">
            กำลังอัปโหลด {pending} รูป…
          </div>
        )}
      </div>
      {remaining > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setCamera(true)} className={secondaryButtonClass}>
            <CameraIcon size={18} className="text-brand-strong" />
            ถ่ายจากกล้อง
          </button>
          <label className={`${secondaryButtonClass} cursor-pointer focus-within:ring-[3px] focus-within:ring-brand/25`}>
            <ImageIcon size={18} className="text-brand-strong" />
            เลือกไฟล์รูป
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => {
                add(e.target.files)
                e.target.value = ''
              }}
            />
          </label>
          {paths.length > 0 && <span className="text-xs text-muted">เพิ่มได้อีก {remaining} รูป</span>}
        </div>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      {camera && <WebcamCapture remaining={remaining} busy={busy} onCapture={(f) => add([f])} onClose={() => setCamera(false)} />}
    </div>
  )
}

// ---------------------------------------------------------------------------
// ของที่ร้านต้องหาทดแทน: รองเท้าไซส์ที่ไม่ว่าง (Step 29) และชิ้นในชุดที่มีคนเช่าแยกไปก่อน (Step 41)
// ลูกค้ายอมรับแล้วตอนจอง → ร้านหาเอง → หาได้ = sourced · หาไม่ได้ = refund (คืนค่าชิ้นตามราคาตอนจอง)
// ข้อความถึงลูกค้าแสดงในหน้าออเดอร์ของลูกค้า · โน้ตภายในร้านลูกค้าไม่เห็น
// ---------------------------------------------------------------------------

type SourcingTask = {
  key: string
  what: string // เช่น "รองเท้า ไซส์ 40" / "เสื้อคลุม"
  why: string // ทำไมต้องหา
  status: ShoeSourcingStatus
  amount: number
  note: string | null
  message: string | null
  save: (status: ShoeSourcingStatus, note: string, message: string) => Promise<{ error: string | null }>
}

function sourcingTasks(order: OrderSummary): { line: OrderLine; task: SourcingTask }[] {
  return order.lines.flatMap((line) => [
    ...(line.shoeSourcing
      ? [
          {
            line,
            task: {
              key: `shoe:${line.id}`,
              what: `รองเท้า${line.shoeSourcing.size ? ` ไซส์ ${line.shoeSourcing.size}` : ''}`,
              why: 'ไซส์นี้ไม่ว่างตอนจอง ลูกค้ายอมรับคู่ใกล้เคียงแล้ว',
              status: line.shoeSourcing.status,
              amount: line.shoeSourcing.amount,
              note: line.shoeSourcing.note,
              message: line.shoeSourcing.message,
              save: (status: ShoeSourcingStatus, note: string, message: string) => setShoeSourcing(line.id, status, note, message),
            },
          },
        ]
      : []),
    ...line.substitutes.map((p) => ({
      line,
      task: {
        key: `piece:${p.id}`,
        what: p.name,
        why: 'ชิ้นนี้มีลูกค้าเช่าแยกไปก่อนในช่วงเดียวกัน ลูกค้ายอมรับของทดแทนแล้ว',
        status: p.status,
        amount: p.amount,
        note: p.note,
        message: p.message,
        save: (status: ShoeSourcingStatus, note: string, message: string) => setPieceSourcing(p.id, status, note, message),
      },
    })),
  ])
}

function SourcingCard({
  order,
  line,
  task,
  onDone,
}: {
  order: OrderSummary
  line: OrderLine
  task: SourcingTask
  onDone: PanelProps['onDone']
}) {
  const [note, setNote] = useState(task.note ?? '')
  const [message, setMessage] = useState(task.message ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // จบแล้ว = ยอดคืนเงินคำนวณไปแล้ว แก้ไม่ได้ (ตรงกับ SHOE_SOURCING_LOCKED / PIECE_SOURCING_LOCKED)
  const closed = order.status === 'completed' || order.status === 'cancelled' || order.status === 'expired'
  const { what } = task

  async function save(status: ShoeSourcingStatus) {
    setSaving(true)
    setError(null)
    const { error: err } = await task.save(status, note, message)
    setSaving(false)
    if (err) return setError(translateRpcError(err))
    onDone(
      status === 'sourced'
        ? `บันทึกว่าหา${what}ได้แล้ว`
        : status === 'refund'
          ? `บันทึกว่าหา${what}ไม่ได้ · ต้องคืน ${formatBaht(task.amount)}`
          : `ย้อนกลับไปรอหา${what}`,
    )
  }

  if (task.status !== 'pending') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle px-5 py-3 text-sm">
        <p className="min-w-0 text-ink">
          {task.status === 'sourced' ? (
            <>
              <CheckCircleIcon size={16} weight="fill" className="mr-1 inline text-success" />
              หา{what}ให้ {line.productName} ได้แล้ว
            </>
          ) : (
            <>
              <WarningCircleIcon size={16} weight="fill" className="mr-1 inline text-warning" />
              หา{what}ไม่ได้ · ต้องคืน <span className="font-bold">{formatBaht(task.amount)}</span> ให้ลูกค้า
            </>
          )}
          {task.message && <span className="block text-secondary">แจ้งลูกค้า: {task.message}</span>}
          {task.note && <span className="block text-secondary">โน้ต: {task.note}</span>}
        </p>
        {!closed && (
          <button type="button" onClick={() => save('pending')} disabled={saving} className={secondaryButtonClass}>
            แก้ไข
          </button>
        )}
      </div>
    )
  }

  const inputClass =
    'h-11 w-full rounded-control border border-line bg-white px-4 text-base text-ink outline-none placeholder:text-muted focus:ring-[3px] focus:ring-brand/25'

  return (
    <div className="flex flex-col gap-3 border-b border-line-subtle bg-warning-subtle px-5 py-4">
      <div className="flex items-start gap-2.5">
        <WarningIcon size={20} weight="fill" className="mt-0.5 flex-none text-warning" />
        <div className="min-w-0">
          <p className="font-semibold text-ink">
            ต้องหา{what}ทดแทนให้ {line.productName}
          </p>
          <p className="text-sm text-secondary">
            {task.why} · ติดต่อลูกค้า {order.shipPhone} ก่อนส่ง · หาไม่ได้คืน {formatBaht(task.amount)}
          </p>
        </div>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-ink">ข้อความถึงลูกค้า</span>
        <input
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="เช่น ใช้เสื้อคลุมสีเดียวกันแต่ลายปักต่างเล็กน้อย"
          maxLength={300}
          className={inputClass}
        />
        <span className="mt-1 block text-xs text-secondary">ลูกค้าเห็นข้อความนี้ในหน้าออเดอร์ หลังกดบันทึก</span>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-ink">โน้ตภายในร้าน</span>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="เช่น ยืมจากร้าน… / ลูกค้าโอเคแล้ว"
          maxLength={300}
          className={inputClass}
        />
      </label>
      {error && <ErrorBox>{error}</ErrorBox>}
      {!closed && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => save('sourced')} disabled={saving} className={primaryButtonClass}>
            <CheckIcon size={16} weight="bold" />
            หาได้แล้ว
          </button>
          <button
            type="button"
            onClick={() => confirm(`หา${what}ไม่ได้ และคืน ${formatBaht(task.amount)} ให้ลูกค้า?`) && save('refund')}
            disabled={saving}
            className={secondaryButtonClass}
          >
            หาไม่ได้ · คืน {formatBaht(task.amount)}
          </button>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// paid → ส่งของ
// ---------------------------------------------------------------------------

// paid → ส่งของ (จัดส่ง) หรือ ส่งมอบที่ร้าน (รับเอง) — ขั้นตอนเหมือนกัน ต่างแค่ขั้นสุดท้าย: เลขพัสดุ / ผู้มารับ
function PackForm({ order, onDone }: { order: OrderSummary; onDone: PanelProps['onDone'] }) {
  const pickup = order.deliveryMethod === 'pickup'
  // ส่งด่วนไรเดอร์ (Step 53): ไม่บังคับเลขพัสดุ · กรอกแอป/ลิงก์ติดตามได้
  const rider = order.deliveryMethod === 'rider'
  const [riderApp, setRiderApp] = useState('')
  const [riderRef, setRiderRef] = useState('')
  const [items, setItems] = useState<string[] | null>(null)
  const [checked, setChecked] = useState<Record<number, boolean>>({})
  const [photos, setPhotos] = useState<string[]>([])
  const [tracking, setTracking] = useState('')
  const [handoverTo, setHandoverTo] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchPackChecklist(order).then(setItems)
  }, [order])

  const total = items?.length ?? 0
  const done = Object.values(checked).filter(Boolean).length
  const receiveBy = order.lines.map((l) => l.startDate).sort()[0]
  const missing: string[] = []
  if (!items || done < total) missing.push(`ติ๊กเช็กลิสต์อีก ${Math.max(0, total - done)} รายการ`)
  if (photos.length === 0) missing.push(pickup ? 'ถ่ายรูปตอนส่งมอบอย่างน้อย 1 รูป' : 'ถ่ายรูปแพ็กอย่างน้อย 1 รูป')
  if (pickup && !handoverTo.trim()) missing.push('กรอกชื่อผู้มารับ')
  if (!pickup && !rider && trackingProblem(tracking)) missing.push('กรอกเลขพัสดุ')

  async function submit() {
    if (!items || missing.length) return
    setSaving(true)
    setError(null)
    const { error: err } = pickup
      ? await handoverOrder(order.id, handoverTo.trim(), items, photos)
      : rider
        ? await shipRider(order.id, riderApp, riderRef, items, photos)
        : await shipOrder(order.id, normalizeTracking(tracking), items, photos)
    if (err) {
      setSaving(false)
      return setError(translateRpcError(err))
    }
    if (pickup) {
      setSaving(false)
      return onDone(`ส่งมอบ ${order.orderNumber} แล้ว`)
    }
    // จัดส่งสำเร็จแล้ว อีเมลล้มก็ไม่ย้อนสถานะ แค่บอกแอดมินให้แจ้งลูกค้าเอง
    const { error: mailErr } = await notifyCustomer(order.id, 'shipped')
    setSaving(false)
    onDone(
      mailErr
        ? `ส่งของ ${order.orderNumber} แล้ว แต่ส่งอีเมลแจ้งลูกค้าไม่สำเร็จ (${mailErr})`
        : `ส่งของ ${order.orderNumber} แล้ว · ส่งอีเมลแจ้งลูกค้าแล้ว`,
    )
  }

  async function cancel() {
    if (!confirm(`ยกเลิกออเดอร์ ${order.orderNumber}?\nลูกค้าจ่ายแล้ว ระบบจะตั้ง "รอคืนเงิน" ${formatBaht(order.grandTotal)}`)) return
    const { error: err } = await setOrderStatus(order.id, 'cancelled')
    if (err) return setError(translateRpcError(err))
    onDone(`ยกเลิก ${order.orderNumber} แล้ว`)
  }

  return (
    <>
      <div className="flex flex-col gap-6 p-5">
        {pickup ? <ContactCard order={order} /> : <AddressCard order={order} />}

        <Step
          n={1}
          title={order.lines.length > 0 ? (order.purchases.length > 0 ? 'หยิบชุดและสินค้า' : 'หยิบชุดจากชั้น') : 'หยิบสินค้า'}
          hint={
            receiveBy
              ? pickup
                ? `ลูกค้ามารับ ${formatThaiDateWithWeekday(receiveBy)}`
                : `ลูกค้าต้องได้รับ ${formatThaiDateWithWeekday(receiveBy)}`
              : undefined
          }
        >
          <ul className="flex flex-col gap-2">
            {order.lines.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line-subtle px-3 py-2.5">
                <span className="text-ink">
                  <span className="font-semibold">{l.productName}</span>
                  {l.size && <span className="text-secondary"> · ไซส์ {l.size}</span>}
                  {l.pieceNames && <span className="block text-sm text-warning">แยกชิ้น: {l.pieceNames.join(', ')}</span>}
                  {l.bundledWith && <span className="block text-sm text-secondary">รองเท้าที่มากับ {l.bundledWith}</span>}
                </span>
                {l.itemCode && (
                  <span className="whitespace-nowrap rounded-lg border border-dashed border-line px-3 py-1 font-mono text-[15px] font-bold text-ink">
                    {l.itemCode}
                  </span>
                )}
              </li>
            ))}
            {/* สินค้าซื้อขาด (Step 44): สต็อกถูกตัดไปแล้วตอนสั่ง · ไม่ต้องคืน */}
            {order.purchases.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line-subtle px-3 py-2.5">
                <span className="inline-flex items-center gap-2 text-ink">
                  <PackageIcon size={18} className="flex-none text-brand-strong" />
                  <span className="font-semibold">{p.name}</span>
                  <span className="text-sm text-secondary">สินค้าซื้อขาด</span>
                </span>
                <span className="whitespace-nowrap rounded-lg border border-dashed border-line px-3 py-1 text-[15px] font-bold tabular-nums text-ink">
                  × {p.qty}
                </span>
              </li>
            ))}
          </ul>
        </Step>

        <Step n={2} title="เช็กลิสต์ของในกล่อง" hint={items ? `${done} / ${total}` : 'กำลังโหลด…'}>
          <div className="grid gap-2 sm:grid-cols-2">
            {(items ?? []).map((name, i) => (
              <label key={`${name}-${i}`} className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-control border border-line-subtle px-3 hover:border-line">
                <input
                  type="checkbox"
                  checked={!!checked[i]}
                  onChange={() => setChecked((c) => ({ ...c, [i]: !c[i] }))}
                  className="h-[18px] w-[18px] accent-brand-strong"
                />
                <span className="text-ink">{name}</span>
              </label>
            ))}
          </div>
        </Step>

        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <Step n={3} title={pickup ? 'รูปตอนส่งมอบ' : 'รูปตอนแพ็ก'} hint="ลูกค้าเห็นรูปนี้">
            <PhotoPicker orderId={order.id} stage="pack" paths={photos} onChange={setPhotos} />
          </Step>
          {pickup ? (
            <Step n={4} title="ผู้มารับ" hint="ให้แสดงเลขออเดอร์ก่อนส่งมอบ">
              <input
                value={handoverTo}
                onChange={(e) => setHandoverTo(e.target.value)}
                placeholder="เช่น คุณมิว (ลูกค้า) หรือ ไรเดอร์ Grab · กข 1234"
                aria-label="ชื่อผู้มารับ"
                maxLength={120}
                className="h-11 w-full rounded-control border border-line bg-white px-4 text-base text-ink outline-none placeholder:text-muted focus:ring-[3px] focus:ring-brand/25"
              />
            </Step>
          ) : rider ? (
            <Step n={4} title="ไรเดอร์ (ไม่บังคับ)" hint="ลูกค้าจ่ายค่าส่งกับไรเดอร์เอง ห้ามหักจากมัดจำ">
              <input
                value={riderApp}
                onChange={(e) => setRiderApp(e.target.value)}
                placeholder="แอปที่ใช้ เช่น Grab, Lalamove"
                aria-label="แอปไรเดอร์"
                list="rider-apps"
                maxLength={50}
                className="h-11 w-full rounded-control border border-line bg-white px-4 text-base text-ink outline-none placeholder:text-muted focus:ring-[3px] focus:ring-brand/25"
              />
              <datalist id="rider-apps">
                <option value="Grab" />
                <option value="Lalamove" />
                <option value="LINE MAN" />
                <option value="Bolt" />
              </datalist>
              <input
                value={riderRef}
                onChange={(e) => setRiderRef(e.target.value)}
                placeholder="ลิงก์ติดตามหรือเลขอ้างอิงงานส่ง"
                aria-label="ลิงก์ติดตามไรเดอร์"
                maxLength={500}
                className="h-11 w-full rounded-control border border-line bg-white px-4 text-base text-ink outline-none placeholder:text-muted focus:ring-[3px] focus:ring-brand/25"
              />
            </Step>
          ) : (
            <Step n={4} title="เลขพัสดุ" hint={`ลูกค้าเลือก ${shipCarrierName(order.shipCarrier)}`}>
              <input
                value={tracking}
                onChange={(e) => setTracking(e.target.value)}
                placeholder="เช่น EF123456789TH"
                aria-label="เลขพัสดุ"
                autoCapitalize="characters"
                className="h-11 w-full rounded-control border border-line bg-white px-4 font-mono text-base uppercase text-ink outline-none placeholder:font-sans placeholder:normal-case placeholder:text-muted focus:ring-[3px] focus:ring-brand/25"
              />
              {tracking && trackingProblem(tracking) && <p className="text-sm text-danger">{trackingProblem(tracking)}</p>}
            </Step>
          )}
        </div>

        {error && <ErrorBox>{error}</ErrorBox>}
      </div>
      <Footer
        hint={
          missing.length ? (
            <>ยังขาด: <b className="text-ink">{missing.join(' · ')}</b></>
          ) : pickup ? (
            order.hasRental ? 'ครบแล้ว ออเดอร์จะเปลี่ยนเป็น "ลูกค้าได้รับชุดแล้ว" ทันที' : 'ครบแล้ว ออเดอร์ซื้อสินค้าจะเสร็จสิ้นทันที'
          ) : rider ? (
            'ครบแล้ว ลูกค้าจะเห็นลิงก์ติดตาม (ถ้ากรอก) รูป และเช็กลิสต์ทันที'
          ) : (
            'ครบแล้ว ลูกค้าจะเห็นเลขพัสดุ รูป และเช็กลิสต์ทันที'
          )
        }
      >
        <button type="button" onClick={cancel} className="rounded-full px-3 py-2 text-sm font-medium text-danger hover:bg-danger-subtle">
          ยกเลิกออเดอร์
        </button>
        <button type="button" onClick={submit} disabled={saving || missing.length > 0} className={primaryButtonClass}>
          {saving ? 'กำลังบันทึก…' : pickup ? 'ยืนยันส่งมอบ · ไปถัดไป' : 'ยืนยันส่ง · ไปถัดไป'}
        </button>
      </Footer>
    </>
  )
}

// ---------------------------------------------------------------------------
// manual_review → ตรวจสลิปเอง
// ---------------------------------------------------------------------------

function SlipReview({ order, detail, onDone }: { order: OrderSummary; detail: OrderDetail | null; onDone: PanelProps['onDone'] }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ex = detail?.extras

  async function decide(to: 'paid' | 'pending_payment' | 'cancelled') {
    if (to === 'cancelled' && !confirm(`ยกเลิกออเดอร์ ${order.orderNumber}? ระบบจะตั้ง "รอคืนเงิน" ให้`)) return
    setSaving(true)
    setError(null)
    const { error: err } = await setOrderStatus(order.id, to)
    setSaving(false)
    if (err) return setError(translateRpcError(err))
    onDone(to === 'paid' ? `ยืนยันยอด ${order.orderNumber} แล้ว` : to === 'pending_payment' ? `ตีกลับ ${order.orderNumber} ให้ส่งสลิปใหม่` : `ยกเลิก ${order.orderNumber} แล้ว`)
  }

  const diff = ex?.slipAmount != null ? ex.slipAmount - order.grandTotal : null

  return (
    <>
      <div className="flex flex-wrap gap-5 p-5">
        <div className="w-[220px] flex-none">
          {detail === null ? (
            <div className="aspect-[3/4] animate-pulse rounded-control bg-sunken" />
          ) : detail.slipUrl ? (
            <a href={detail.slipUrl} target="_blank" rel="noreferrer" title="เปิดรูปเต็ม">
              <img src={detail.slipUrl} alt="สลิปการโอน" className="aspect-[3/4] w-full rounded-control border border-line-subtle object-contain bg-sunken" />
            </a>
          ) : (
            <div className="flex aspect-[3/4] items-center justify-center rounded-control border border-dashed border-line-subtle p-4 text-center text-sm text-muted">
              ไม่มีรูปสลิป (ออเดอร์จากระบบชำระเงินจำลองเดิม)
            </div>
          )}
        </div>
        <div className="flex min-w-[240px] flex-1 flex-col gap-3 text-[15px]">
          {ex?.slipNote && (
            <p className="rounded-control border border-[#F2D49B] bg-warning-subtle px-3 py-2 font-semibold text-warning">
              ระบบส่งมาให้ดูเพราะ: {ex.slipNote}
            </p>
          )}
          <Row label="ยอดออเดอร์" value={formatBaht(order.grandTotal)} strong />
          <Row label="ยอดในสลิป" value={ex?.slipAmount != null ? formatBaht(ex.slipAmount) : '—'} strong />
          {diff != null && diff !== 0 && (
            <p className={`text-sm ${diff > 0 ? 'text-secondary' : 'text-danger'}`}>
              {diff > 0 ? `โอนเกิน ${formatBaht(diff)} ยืนยันได้ แล้วโอนส่วนเกินคืนพร้อมมัดจำ` : `โอนขาด ${formatBaht(-diff)} ควรตีกลับให้โอนเพิ่ม`}
            </p>
          )}
          {ex?.slipSubmittedAt && <Row label="ส่งสลิปเมื่อ" value={formatDateTime(ex.slipSubmittedAt)} />}
          {detail && <PayerNames detail={detail} />}
          {error && <ErrorBox>{error}</ErrorBox>}
        </div>
      </div>
      <Footer hint="ดูรูปสลิปให้ยอดและชื่อบัญชีร้านตรง และผู้โอนเป็นคนเดียวกับผู้เช่าก่อนยืนยัน">
        <button type="button" onClick={() => decide('cancelled')} disabled={saving} className="rounded-full px-3 py-2 text-sm font-medium text-danger hover:bg-danger-subtle">
          ยกเลิก
        </button>
        <button type="button" onClick={() => decide('pending_payment')} disabled={saving} className={secondaryButtonClass}>
          ตีกลับ ให้ส่งสลิปใหม่
        </button>
        <button type="button" onClick={() => decide('paid')} disabled={saving} className={primaryButtonClass}>
          ยืนยันยอด
        </button>
      </Footer>
    </>
  )
}

// ---------------------------------------------------------------------------
// returned → รับคืนและตรวจ (+ "สงสัยไม่คืน" ใช้ฟอร์มเดียวกันแบบสูญหายอย่างเดียว)
// ---------------------------------------------------------------------------

type DedKey = 'damage' | 'missing_part' | 'special_cleaning' | 'lost'
const DED_ROWS: { key: DedKey; label: string; hint: string; placeholder: string; amount: number }[] = [
  { key: 'damage', label: 'ชำรุด', hint: 'ขาด เปื้อนถาวร อุปกรณ์หัก', placeholder: 'เช่น แขนเสื้อขาดตรงตะเข็บ', amount: 150 },
  { key: 'missing_part', label: 'ของไม่ครบ', hint: 'เติมจากเช็กลิสต์ด้านบนให้เอง', placeholder: 'ชิ้นที่ไม่ได้รับ', amount: 100 },
  { key: 'special_cleaning', label: 'ซักพิเศษ', hint: 'คราบเมคอัพ สีย้อมผม กลิ่น', placeholder: 'เช่น คราบรองพื้นที่คอเสื้อ', amount: 80 },
  { key: 'lost', label: 'สูญหาย / ไม่คืนชุด', hint: 'ริบมัดจำทั้งหมด · ใช้แทนข้ออื่น', placeholder: '', amount: 0 },
]

function InspectForm({
  order,
  detail,
  settings,
  today,
  lostOnly,
  walkIn = false,
  onCancelWalkIn,
  onDone,
}: {
  order: OrderSummary
  detail: OrderDetail | null
  settings: BookingSettings
  today: string
  lostOnly: boolean
  walkIn?: 'walk_in' | 'rider' | false // ลูกค้านำมาคืนที่ร้าน / ไรเดอร์มาส่ง (Step 53) — ไม่ต้องมีเลขพัสดุคืน
  onCancelWalkIn?: () => void
  onDone: PanelProps['onDone']
}) {
  const packing = detail?.evidence.find((e) => e.stage === 'packing')
  const [fallbackList, setFallbackList] = useState<string[] | null>(null)
  const [received, setReceived] = useState<Record<string, boolean>>({})
  const [photos, setPhotos] = useState<string[]>([])
  const [on, setOn] = useState<Record<DedKey, boolean>>({ damage: false, missing_part: false, special_cleaning: false, lost: lostOnly })
  const [amount, setAmount] = useState<Record<DedKey, string>>({ damage: '150', missing_part: '100', special_cleaning: '80', lost: '0' })
  const [note, setNote] = useState<Record<DedKey, string>>({ damage: '', missing_part: '', special_cleaning: '', lost: lostOnly ? 'ไม่ได้รับชุดคืน' : '' })
  const [itemOf, setItemOf] = useState<Record<DedKey, string>>({ damage: '', missing_part: '', special_cleaning: '', lost: '' })
  const [waiveLate, setWaiveLate] = useState(false)
  const [severity, setSeverity] = useState<'minor' | 'major'>('minor')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // ออเดอร์ก่อน Step 16 ไม่มีรูป/เช็กลิสต์ตอนแพ็ก → ใช้ "สิ่งที่รวมในชุด" แทน
  useEffect(() => {
    if (detail && !packing) fetchPackChecklist(order).then(setFallbackList)
  }, [detail, packing, order])
  // สินค้าซื้อขาดไม่ต้องคืน → ตัดออกจากเช็กลิสต์รับคืน
  const checklist = useMemo(
    () => (packing?.checklist.map((c) => c.name) ?? fallbackList ?? []).filter((n) => !isGoodsCheck(n)),
    [packing, fallbackList],
  )
  const isReceived = (name: string) => received[name] !== false

  function toggleReceived(name: string) {
    const next = { ...received, [name]: !isReceived(name) }
    setReceived(next)
    const missingNames = checklist.filter((n) => next[n] === false)
    setOn((o) => ({ ...o, missing_part: missingNames.length > 0 ? true : o.missing_part }))
    setNote((o) => ({ ...o, missing_part: missingNames.join(', ') }))
  }

  const deposit = order.depositTotal
  const late = lateDays(order, today)
  const lost = on.lost
  const lateFee = lost || waiveLate ? 0 : Math.min(late * settings.lateFeePerDay, deposit)
  const lines = DED_ROWS.filter((r) => r.key !== 'lost' && on[r.key] && !lost).map((r) => ({
    label: `${r.label}${note[r.key] ? ` · ${note[r.key]}` : ''}`,
    value: Number(amount[r.key] || 0),
  }))
  const total = lost ? deposit : lateFee + lines.reduce((s, l) => s + l.value, 0)
  const over = total > deposit
  // ค่ารองเท้าที่หาไม่ได้คืนพร้อมมัดจำ (ไม่ใช่มัดจำ จึงไม่ถูกหัก แม้สูญหาย) · ยังรอจัดหาอยู่ = ต้องปิดงานจัดหาก่อน
  const shoeRefund = shoeRefundOf(order)
  const shoePending = order.lines.some((l) => l.shoeSourcing?.status === 'pending')
  // ชิ้นที่หาของทดแทนไม่ได้ (Step 41) คิดแบบเดียวกับรองเท้า
  const pieceRefund = pieceRefundOf(order)
  const piecePending = order.lines.some((l) => l.substitutes.some((p) => p.status === 'pending'))
  const refund = Math.max(0, deposit - total) + shoeRefund + pieceRefund
  const broken = !lost && (on.damage || on.missing_part)
  const needPhoto = !lost && photos.length === 0
  const condition = lost ? 'ปลดระวาง · ลูกค้าถูกตั้งเป็น blacklist' : broken ? (severity === 'major' ? 'ชำรุดหนัก · ส่งซ่อม ปิดรับจอง' : 'ชำรุดเล็กน้อย · ซ่อมก่อนให้เช่าต่อ') : 'พร้อมเช่าต่อ'

  async function submit() {
    if (over || needPhoto || shoePending || piecePending) return
    if (lost && !confirm(`ยืนยันว่า ${order.orderNumber} สูญหาย/ไม่คืนชุด?\nริบมัดจำ ${formatBaht(deposit)} · ชุดถูกปลดระวาง · ลูกค้าถูกตั้งเป็น blacklist`)) return
    const deductions: DeductionInput[] = lost
      ? [{ type: 'lost', amount: 0, note: note.lost, orderItemId: itemOf.lost || null }]
      : DED_ROWS.filter((r) => r.key !== 'lost' && on[r.key]).map((r) => ({
          type: r.key,
          amount: Number(amount[r.key] || 0),
          note: note[r.key],
          orderItemId: itemOf[r.key] || null,
        }))
    setSaving(true)
    setError(null)
    const { error: err } = await receiveAndInspect({
      orderId: order.id,
      imagePaths: photos,
      checklist: checklist.map((name) => ({ name, checked: isReceived(name) })),
      deductions,
      waiveLate,
      severity,
      // ลูกค้ากดยืนยันคืนทางไรเดอร์แล้ว (return_carrier = rider) → บันทึกวิธีคืนเป็น rider
      returnMethod: walkIn || (order.returnCarrier === 'rider' ? 'rider' : 'ship'),
    })
    if (err) {
      setSaving(false)
      return setError(translateRpcError(err))
    }
    // บันทึกผลตรวจแล้ว อีเมลล้มก็ไม่ย้อนสถานะ แค่บอกแอดมินให้แจ้งลูกค้าเอง
    const { error: mailErr } = await notifyCustomer(order.id, 'inspected')
    setSaving(false)
    const done = `ตรวจคืน ${order.orderNumber} แล้ว · โอนคืน ${formatBaht(refund)}`
    onDone(mailErr ? `${done} แต่ส่งอีเมลผลตรวจไม่สำเร็จ (${mailErr})` : `${done} · ส่งอีเมลผลตรวจแล้ว`)
  }

  const returnBy = returnByDate(order)

  return (
    <>
      <div className="flex flex-col gap-6 p-5">
        <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-control border border-line-subtle bg-canvas px-4 py-2.5 text-sm">
          {walkIn ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
              {walkIn === 'rider' ? <LightningIcon size={16} /> : <StorefrontIcon size={16} />}
              {walkIn === 'rider' ? 'ไรเดอร์มาส่งคืนวันนี้ (นับวันคืนช้าถึงวันนี้)' : 'ลูกค้านำมาคืนที่ร้านวันนี้'}
              {onCancelWalkIn && (
                <button type="button" onClick={onCancelWalkIn} className="ml-2 font-normal text-secondary underline">
                  ยกเลิก
                </button>
              )}
            </span>
          ) : order.returnTrackingNo ? (
            <>
              <span>
                ลูกค้าส่งคืน <b>{order.returnSubmittedAt ? formatDateTime(order.returnSubmittedAt) : '—'}</b>
              </span>
              <span className="break-all font-mono">
                {returnCarrierName(order.returnCarrier)} ·{' '}
                {riderLink(order.returnTrackingNo) ? (
                  <a href={riderLink(order.returnTrackingNo)!} target="_blank" rel="noreferrer" className="underline">
                    ลิงก์ติดตามไรเดอร์
                  </a>
                ) : (
                  order.returnTrackingNo
                )}
              </span>
            </>
          ) : (
            <span className="font-semibold text-danger">ลูกค้ายังไม่ได้ส่งคืนและไม่ได้กรอกเลขพัสดุ</span>
          )}
          {returnBy && <span>ต้องคืนภายใน {formatThaiDateWithWeekday(returnBy)}</span>}
          <span className={late > 0 ? 'font-semibold text-danger' : 'text-success'}>{late > 0 ? `ช้า ${late} วัน` : 'คืนตรงเวลา'}</span>
        </div>

        {lostOnly ? (
          <div className="flex gap-3 rounded-control border border-[#F5C2C0] bg-danger-subtle px-4 py-3 text-sm text-danger">
            <WarningIcon size={20} className="flex-none" />
            <p>
              เลยกำหนดคืนเกิน 7 วันแล้ว ลองติดต่อลูกค้าที่ {order.shipPhone} ก่อน ถ้าติดต่อไม่ได้ ยืนยัน &quot;สูญหาย&quot; เพื่อริบมัดจำ
              ปลดระวางชุด และตั้งลูกค้าเป็น blacklist
            </p>
          </div>
        ) : (
          <>
            <Step n={1} title="เทียบรูปตอนแพ็กกับตอนเปิดกล่อง">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <p className="text-xs text-muted">ตอนแพ็ก{packing ? ` · ${formatDateTime(packing.at)}` : ''}</p>
                  <div className="flex flex-wrap gap-2">
                    {packing?.urls.length ? (
                      packing.urls.map((u, i) => (
                        <a key={u} href={u} target="_blank" rel="noreferrer">
                          <img src={u} alt={`รูปตอนแพ็ก ${i + 1}`} className="h-24 w-24 rounded-control border border-line-subtle object-cover" />
                        </a>
                      ))
                    ) : (
                      <p className="text-sm text-muted">{detail ? 'ไม่มีรูปตอนแพ็ก' : 'กำลังโหลด…'}</p>
                    )}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <p className="text-xs text-muted">ตอนเปิดกล่อง · อย่างน้อย 1 รูป</p>
                  <PhotoPicker orderId={order.id} stage="return" paths={photos} onChange={setPhotos} />
                </div>
              </div>
            </Step>

            {checklist.length > 0 && (
              <Step n={2} title="เช็กลิสต์ตอนรับคืน" hint="เอาติ๊กออก = ไม่ได้รับ ระบบใส่ในรายการหักให้">
                <div className="grid gap-2 sm:grid-cols-3">
                  {checklist.map((name) => (
                    <label
                      key={name}
                      className={`flex min-h-[40px] cursor-pointer items-center gap-2 rounded-control border px-3 text-sm ${
                        isReceived(name) ? 'border-line-subtle text-ink' : 'border-[#F5C2C0] bg-danger-subtle font-semibold text-danger'
                      }`}
                    >
                      <input type="checkbox" checked={isReceived(name)} onChange={() => toggleReceived(name)} className="h-4 w-4 accent-brand-strong" />
                      {name}
                      {!isReceived(name) && ' · ไม่ได้รับ'}
                    </label>
                  ))}
                </div>
              </Step>
            )}
          </>
        )}

        <Step n={lostOnly ? 1 : 3} title="รายการหักมัดจำ" hint={lostOnly ? undefined : 'เลือกได้หลายข้อ · ไม่เลือก = คืนเต็ม'}>
          <div className="flex flex-col gap-2">
            {!lostOnly && (
              <div className="flex flex-wrap items-center gap-3 rounded-control border border-line-subtle px-3 py-2.5">
                <label className={`flex flex-1 items-center gap-3 ${late === 0 || lost ? 'opacity-50' : 'cursor-pointer'}`}>
                  <input
                    type="checkbox"
                    checked={late > 0 && !waiveLate && !lost}
                    disabled={late === 0 || lost}
                    onChange={() => setWaiveLate((w) => !w)}
                    className="h-[18px] w-[18px] accent-brand-strong"
                  />
                  <span className="font-semibold text-ink">คืนช้า</span>
                  <span className="text-xs text-muted">
                    {late > 0 ? `ระบบคิด ${late} วัน × ${formatBaht(settings.lateFeePerDay)} · เอาติ๊กออก = ยกเว้น` : 'คืนตรงเวลา'}
                  </span>
                </label>
                {late > 0 && !waiveLate && !lost && <span className="font-semibold text-ink">{formatBaht(lateFee)}</span>}
              </div>
            )}
            {DED_ROWS.filter((r) => !lostOnly || r.key === 'lost').map((r) => {
              const disabled = (lost && r.key !== 'lost') || (lostOnly && r.key === 'lost')
              const active = on[r.key] && !(lost && r.key !== 'lost')
              return (
                <div key={r.key} className="flex flex-col gap-2 rounded-control border border-line-subtle px-3 py-2.5">
                  <label className={`flex items-center gap-3 ${disabled && !lostOnly ? 'opacity-50' : 'cursor-pointer'}`}>
                    <input
                      type="checkbox"
                      checked={active}
                      disabled={disabled}
                      onChange={() => setOn((o) => ({ ...o, [r.key]: !o[r.key] }))}
                      className="h-[18px] w-[18px] accent-brand-strong"
                    />
                    <span className="font-semibold text-ink">{r.label}</span>
                    <span className="text-xs text-muted">{r.hint}</span>
                    {r.key === 'lost' && active && <span className="ml-auto font-semibold text-ink">{formatBaht(deposit)}</span>}
                  </label>
                  {active && r.key !== 'lost' && (
                    <div className="ml-7 grid gap-2 sm:grid-cols-[120px_minmax(0,1fr)_auto]">
                      <input
                        type="number"
                        min={0}
                        step={10}
                        value={amount[r.key]}
                        onChange={(e) => setAmount((a) => ({ ...a, [r.key]: e.target.value }))}
                        aria-label={`จำนวนเงิน ${r.label}`}
                        className="h-10 rounded-control border border-line px-3 text-ink outline-none focus:ring-[3px] focus:ring-brand/25"
                      />
                      <input
                        value={note[r.key]}
                        onChange={(e) => setNote((n) => ({ ...n, [r.key]: e.target.value }))}
                        placeholder={r.placeholder}
                        maxLength={300}
                        aria-label={`เหตุผล ${r.label} (ลูกค้าเห็น)`}
                        className="h-10 rounded-control border border-line px-3 text-ink outline-none placeholder:text-muted focus:ring-[3px] focus:ring-brand/25"
                      />
                      {order.lines.length > 1 && (
                        <ItemSelect order={order} value={itemOf[r.key]} onChange={(v) => setItemOf((m) => ({ ...m, [r.key]: v }))} />
                      )}
                    </div>
                  )}
                  {active && r.key === 'lost' && order.lines.length > 1 && (
                    <div className="ml-7">
                      <ItemSelect order={order} value={itemOf.lost} onChange={(v) => setItemOf((m) => ({ ...m, lost: v }))} />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </Step>

        {broken && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-[15px] font-semibold text-ink">ความเสียหายของชุด</legend>
            <div className="flex flex-wrap gap-2">
              {(['minor', 'major'] as const).map((s) => (
                <label key={s} className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border border-line-subtle px-4 text-sm hover:border-line">
                  <input type="radio" name={`sev-${order.id}`} checked={severity === s} onChange={() => setSeverity(s)} className="accent-brand-strong" />
                  {s === 'minor' ? 'เล็กน้อย · ซ่อมแล้วให้เช่าต่อ' : 'หนัก · ต้องส่งซ่อมนาน'}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <div className="flex flex-col gap-1.5 rounded-card border border-line bg-canvas px-4 py-3.5 text-[15px]">
          <p className="mb-1 text-xs text-muted">ใบสรุปมัดจำ · ลูกค้าเห็นแบบนี้</p>
          <Row label="มัดจำ" value={formatBaht(deposit)} strong />
          {lost ? (
            <Row label="− สูญหาย / ไม่คืนชุด" value={formatBaht(deposit)} />
          ) : (
            <>
              {lateFee > 0 && <Row label={`− คืนช้า ${late} วัน`} value={formatBaht(lateFee)} />}
              {lines.map((l) => (
                <Row key={l.label} label={`− ${l.label}`} value={formatBaht(l.value)} />
              ))}
            </>
          )}
          {shoeRefund > 0 && <Row label="+ คืนค่ารองเท้า (หาคู่ใกล้เคียงไม่ได้)" value={formatBaht(shoeRefund)} />}
          {pieceRefund > 0 && <Row label="+ คืนค่าชิ้นที่หาของทดแทนไม่ได้" value={formatBaht(pieceRefund)} />}
          <div className="mt-1 flex justify-between border-t border-dashed border-line-subtle pt-2 text-lg font-bold">
            <span>โอนคืนลูกค้า</span>
            <span className="text-brand-strong">{formatBaht(refund)}</span>
          </div>
          {over && <ErrorBox>ยอดหักรวม {formatBaht(total)} เกินมัดจำ ลดยอดลง หรือเลือก &quot;สูญหาย&quot; ถ้าจะริบมัดจำทั้งหมด</ErrorBox>}
          <p className="mt-1 text-sm text-secondary">
            สภาพชุดหลังตรวจ: <b className="text-ink">{condition}</b>
          </p>
        </div>

        {piecePending && <ErrorBox>ยังมีชิ้นที่รอหาของทดแทน กด &quot;หาได้แล้ว&quot; หรือ &quot;หาไม่ได้&quot; ด้านบนก่อน ยอดคืนเงินขึ้นกับข้อนี้</ErrorBox>}
        {shoePending && <ErrorBox>ยังมีรองเท้าที่รอจัดหา กด &quot;จัดหาได้แล้ว&quot; หรือ &quot;หาไม่ได้&quot; ด้านบนก่อน ยอดคืนเงินขึ้นกับข้อนี้</ErrorBox>}
        {error && <ErrorBox>{error}</ErrorBox>}
      </div>
      <Footer hint={needPhoto ? <>ยังขาด: <b className="text-ink">ถ่ายรูปตอนเปิดกล่อง</b></> : 'ออเดอร์จะปิดเป็นเสร็จสิ้น ลูกค้ารีวิวได้ และขึ้นคิว "รอคืนเงิน"'}>
        <button type="button" onClick={submit} disabled={saving || over || needPhoto || shoePending || piecePending} className={primaryButtonClass}>
          {saving ? 'กำลังบันทึก…' : lostOnly ? 'ยืนยันสูญหาย' : 'ยืนยันผลตรวจ · ไปถัดไป'}
        </button>
      </Footer>
    </>
  )
}

function ItemSelect({ order, value, onChange }: { order: OrderSummary; value: string; onChange: (v: string) => void }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="ชุดตัวไหน"
      className="h-10 rounded-control border border-line bg-white px-2 text-sm text-ink"
    >
      <option value="">ทุกชุดในออเดอร์</option>
      {order.lines.map((l) => (
        <option key={l.id} value={l.id}>
          {l.itemCode ?? l.productName}
        </option>
      ))}
    </select>
  )
}

// ---------------------------------------------------------------------------
// รอคืนเงิน (มัดจำหลังตรวจ หรือยกเลิกหลังจ่าย)
// ---------------------------------------------------------------------------

function RefundForm({ order, detail, onDone }: { order: OrderSummary; detail: OrderDetail | null; onDone: PanelProps['onDone'] }) {
  const { copied, copy } = useCopy()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const amount = order.refundAmount ?? 0

  async function mark(status: 'transferred' | 'failed') {
    if (status === 'failed' && !confirm(`บันทึกว่าโอนคืน ${order.orderNumber} ไม่สำเร็จ? (เช่น เลขบัญชีผิด)`)) return
    setSaving(true)
    setError(null)
    const { error: err } = await markRefund(order.id, status)
    if (err) {
      setSaving(false)
      return setError(translateRpcError(err))
    }
    if (status === 'failed') {
      setSaving(false)
      return onDone(`บันทึกว่าโอน ${order.orderNumber} ไม่สำเร็จ`)
    }
    const { error: mailErr } = await notifyCustomer(order.id, 'refunded')
    setSaving(false)
    onDone(
      mailErr
        ? `บันทึกโอนคืน ${order.orderNumber} แล้ว แต่ส่งอีเมลแจ้งลูกค้าไม่สำเร็จ (${mailErr})`
        : `บันทึกโอนคืน ${order.orderNumber} แล้ว · ส่งอีเมลแจ้งลูกค้าแล้ว`,
    )
  }

  return (
    <>
      <div className="flex flex-col gap-3 p-5 text-[15px]">
        {order.refundStatus === 'failed' && <ErrorBox>โอนครั้งก่อนไม่สำเร็จ ตรวจเลขบัญชีกับลูกค้าก่อนโอนใหม่</ErrorBox>}
        <div className="flex items-baseline justify-between">
          <span className="text-secondary">{order.status === 'completed' ? 'คืนมัดจำ' : 'คืนเงินเต็มจำนวน (ยกเลิก)'}</span>
          <span className="text-2xl font-bold text-brand-strong">{formatBaht(amount)}</span>
        </div>
        {order.refundAccountNumber ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line px-4 py-3">
            <div>
              <p className="font-semibold text-ink">{order.refundAccountName}</p>
              <p className="text-secondary">
                {order.refundBank} · <span className="font-mono font-semibold text-ink">{order.refundAccountNumber}</span>
              </p>
            </div>
            <button type="button" onClick={() => copy('acc', order.refundAccountNumber ?? '')} className={secondaryButtonClass}>
              {copied === 'acc' ? <CheckIcon size={16} weight="bold" /> : <CopyIcon size={16} />}
              {copied === 'acc' ? 'คัดลอกแล้ว' : 'คัดลอกเลขบัญชี'}
            </button>
          </div>
        ) : (
          <ErrorBox>ลูกค้ายังไม่ได้ระบุบัญชีรับเงินคืน ติดต่อลูกค้าที่ {order.shipPhone}</ErrorBox>
        )}
        {order.status === 'completed' ? (
          <div className="flex flex-col gap-1 rounded-control bg-canvas px-4 py-3 text-sm">
            <Row label="มัดจำ" value={formatBaht(order.depositTotal)} />
            {(detail?.deductions ?? []).map((d, i) => (
              <Row key={i} label={`− ${DEDUCTION_LABEL[d.type] ?? d.type}${d.note ? ` · ${d.note}` : ''}`} value={formatBaht(d.amount)} />
            ))}
            {shoeRefundOf(order) > 0 && <Row label="+ คืนค่ารองเท้า (หาคู่ใกล้เคียงไม่ได้)" value={formatBaht(shoeRefundOf(order))} />}
            {pieceRefundOf(order) > 0 && <Row label="+ คืนค่าชิ้นที่หาของทดแทนไม่ได้" value={formatBaht(pieceRefundOf(order))} />}
          </div>
        ) : (
          order.cancelReason && <p className="text-sm text-secondary">เหตุผลที่ยกเลิก: {order.cancelReason}</p>
        )}
        {error && <ErrorBox>{error}</ErrorBox>}
      </div>
      <Footer hint="โอนผ่านแอปธนาคารก่อน แล้วค่อยกดบันทึก">
        {order.refundStatus === 'pending' && (
          <button type="button" onClick={() => mark('failed')} disabled={saving} className="rounded-full px-3 py-2 text-sm font-medium text-danger hover:bg-danger-subtle">
            โอนไม่สำเร็จ
          </button>
        )}
        <button type="button" onClick={() => mark('transferred')} disabled={saving || !order.refundAccountNumber} className={primaryButtonClass}>
          {saving ? 'กำลังบันทึก…' : 'โอนสำเร็จ'}
        </button>
      </Footer>
    </>
  )
}

// คืนเงินค่าสินค้าหลังได้รับของ (Step 44) · แยกจากมัดจำ: goods_refund_* ไม่ถูก admin_receive_and_inspect เขียนทับ
function GoodsRefundForm({ order, onDone }: { order: OrderSummary; onDone: PanelProps['onDone'] }) {
  const { copied, copy } = useCopy()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const refunded = order.purchases.filter((p) => p.refundedQty > 0)

  async function mark(status: 'transferred' | 'failed') {
    if (status === 'failed' && !confirm(`บันทึกว่าโอนคืนค่าสินค้า ${order.orderNumber} ไม่สำเร็จ? (เช่น เลขบัญชีผิด)`)) return
    setSaving(true)
    setError(null)
    const { error: err } = await markGoodsRefund(order.id, status)
    setSaving(false)
    if (err) return setError(translateRpcError(err))
    onDone(status === 'failed' ? `บันทึกว่าโอนคืนค่าสินค้า ${order.orderNumber} ไม่สำเร็จ` : `บันทึกโอนคืนค่าสินค้า ${order.orderNumber} แล้ว`)
  }

  return (
    <>
      <div className="flex flex-col gap-3 p-5 text-[15px]">
        {order.goodsRefundStatus === 'failed' && <ErrorBox>โอนครั้งก่อนไม่สำเร็จ ตรวจเลขบัญชีกับลูกค้าก่อนโอนใหม่</ErrorBox>}
        <div className="flex items-baseline justify-between">
          <span className="text-secondary">คืนเงินค่าสินค้า</span>
          <span className="text-2xl font-bold text-brand-strong">{formatBaht(order.goodsRefundAmount)}</span>
        </div>
        {order.refundAccountNumber ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line px-4 py-3">
            <div>
              <p className="font-semibold text-ink">{order.refundAccountName}</p>
              <p className="text-secondary">
                {order.refundBank} · <span className="font-mono font-semibold text-ink">{order.refundAccountNumber}</span>
              </p>
            </div>
            <button type="button" onClick={() => copy('acc', order.refundAccountNumber ?? '')} className={secondaryButtonClass}>
              {copied === 'acc' ? <CheckIcon size={16} weight="bold" /> : <CopyIcon size={16} />}
              {copied === 'acc' ? 'คัดลอกแล้ว' : 'คัดลอกเลขบัญชี'}
            </button>
          </div>
        ) : (
          <ErrorBox>ลูกค้ายังไม่ได้ระบุบัญชีรับเงินคืน ติดต่อลูกค้าที่ {order.shipPhone}</ErrorBox>
        )}
        {refunded.length > 0 && (
          <div className="flex flex-col gap-1 rounded-control bg-canvas px-4 py-3 text-sm">
            {refunded.map((p) => (
              <Row key={p.id} label={`${p.name} × ${p.refundedQty}${p.refundReason ? ` · ${p.refundReason}` : ''}`} value={formatBaht(p.refundAmount)} />
            ))}
          </div>
        )}
        {error && <ErrorBox>{error}</ErrorBox>}
      </div>
      <Footer hint="โอนผ่านแอปธนาคารก่อน แล้วค่อยกดบันทึก">
        {order.goodsRefundStatus === 'pending' && (
          <button type="button" onClick={() => mark('failed')} disabled={saving} className="rounded-full px-3 py-2 text-sm font-medium text-danger hover:bg-danger-subtle">
            โอนไม่สำเร็จ
          </button>
        )}
        <button type="button" onClick={() => mark('transferred')} disabled={saving || !order.refundAccountNumber} className={primaryButtonClass}>
          {saving ? 'กำลังบันทึก…' : 'โอนสำเร็จ'}
        </button>
      </Footer>
    </>
  )
}

// ---------------------------------------------------------------------------
// สถานะที่ร้านไม่ต้องทำอะไร: บอกว่ากำลังรออะไร
// ---------------------------------------------------------------------------

function WaitingNote({ order, today }: { order: OrderSummary; today: string }) {
  const late = lateDays(order, today)
  const returnBy = returnByDate(order)
  if (!order.hasRental && (order.status === 'shipped' || order.status === 'pending_payment')) {
    return (
      <p className="px-5 py-5 text-[15px] text-secondary">
        {order.status === 'shipped'
          ? `สินค้ากำลังเดินทาง (${order.shipTrackingNo ?? 'ไม่มีเลขพัสดุ'}) รอลูกค้ากดได้รับ ถ้าไม่กด ระบบปิดออเดอร์ให้เองหลังส่ง 7 วัน`
          : 'รอลูกค้าชำระเงิน ถ้าเลยเวลาระบบจะตั้งหมดอายุและคืนสินค้าเข้าสต็อกให้เอง'}
      </p>
    )
  }
  const text: Record<string, string> = {
    pending_payment: 'รอลูกค้าชำระเงิน ถ้าเลยเวลาระบบจะตั้งหมดอายุและปลดล็อกชุดให้เอง',
    shipped: `ชุดกำลังเดินทาง (${order.shipTrackingNo ?? 'ไม่มีเลขพัสดุ'}) รอลูกค้ากดได้รับ หรือถึงวันใช้งานระบบจะเปลี่ยนให้เอง`,
    active:
      late > 0
        ? `เลยกำหนดคืน ${late} วัน ระบบแจ้งเตือนลูกค้าแล้ว ถ้าเกิน 7 วันจะขึ้นให้ยืนยันสูญหาย`
        : `ชุดอยู่กับลูกค้า ต้องส่งคืนภายใน ${returnBy ? formatThaiDateWithWeekday(returnBy) : '—'}`,
    completed: 'ออเดอร์นี้จบแล้ว',
    cancelled: order.cancelReason ?? 'ออเดอร์นี้ถูกยกเลิก',
    expired: order.cancelReason ?? 'ลูกค้าไม่ได้ชำระภายในเวลาที่กำหนด',
  }
  return (
    <p className={`px-5 py-5 text-[15px] ${order.status === 'active' && late > 0 ? 'font-semibold text-danger' : 'text-secondary'}`}>
      {text[order.status] ?? ORDER_STATUS_LABEL[order.status]}
    </p>
  )
}

// ---------------------------------------------------------------------------
// ข้อมูลประกอบ (พับไว้): ที่อยู่ ยอดเงิน หลักฐาน ไทม์ไลน์
// ---------------------------------------------------------------------------

function OrderDetails({
  order,
  detail,
  openByDefault,
  onDone,
}: {
  order: OrderSummary
  detail: OrderDetail | null
  openByDefault: boolean
  onDone: PanelProps['onDone']
}) {
  return (
    <details open={openByDefault} className="group border-t border-line-subtle">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-0.5 px-5 py-3 text-sm font-semibold text-ink hover:bg-sunken [&::-webkit-details-marker]:hidden">
        <CaretRightIcon size={14} weight="bold" className="text-muted transition-transform group-open:rotate-90" />
        รายละเอียดออเดอร์
      </summary>

      <div className="grid gap-x-8 gap-y-7 px-5 pb-6 pt-2 text-sm md:grid-cols-2">
        {/* ซ้าย: ของและเงิน (เรื่องที่แอดมินถูกถามบ่อยสุด) */}
        <div className="flex min-w-0 flex-col gap-7">
          {order.lines.length > 0 && (
          <DetailGroup icon={<TShirtIcon size={16} />} title={`ชุด (${order.lines.length})`}>
            <ul className="flex flex-col gap-3">
              {order.lines.map((l) => (
                <li key={l.id}>
                  <p className="font-semibold text-ink">
                    {l.productName}
                    {l.size && <span className="font-normal text-secondary"> · {l.size}</span>}
                  </p>
                  {l.itemCode && <p className="font-mono text-xs text-muted">{l.itemCode}</p>}
                  {l.bundledWith && <p className="text-secondary">รองเท้าที่มากับ {l.bundledWith} · รวมในค่าเช่าชุด</p>}
                  <p className="mt-1 flex items-center gap-1.5 text-secondary">
                    <CalendarBlankIcon size={14} className="flex-none text-muted" />
                    ใช้ {formatThaiDateWithWeekday(l.startDate)} → คืน {formatThaiDateWithWeekday(l.endDate)}
                  </p>
                  <p className="mt-0.5 tabular-nums text-secondary">
                    เช่า {l.rentalDays} วัน · <span className="font-semibold text-ink">{formatBaht(l.rentalPrice)}</span>
                    {l.extraDaysFee > 0 && (
                      <span className="text-muted">
                        {' '}
                        (วันแรก {formatBaht(l.baseRentalPrice)} + {l.rentalDays - 1} วัน × {formatBaht(l.extraDayRate)})
                      </span>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          </DetailGroup>
          )}

          {order.purchases.length > 0 && <PurchasesGroup order={order} onDone={onDone} />}

          <DetailGroup icon={<ReceiptIcon size={16} />} title="ยอดที่ลูกค้าจ่าย">
            <dl className="flex flex-col gap-1.5">
              {order.hasRental && (
                <>
                  <MoneyRow label="ค่าเช่า" value={order.rentalTotal} />
                  <MoneyRow label="มัดจำ" value={order.depositTotal} />
                </>
              )}
              {order.laundryTotal > 0 && <MoneyRow label="ค่าซักรีด" value={order.laundryTotal} />}
              {order.goodsTotal > 0 && <MoneyRow label="ค่าสินค้า" value={order.goodsTotal} />}
              <MoneyRow label="ค่าส่ง" value={order.shippingFee} />
              <div className="mt-1 flex items-baseline justify-between border-t border-line-subtle pt-2">
                <dt className="font-semibold text-ink">รวม</dt>
                <dd className="text-base font-bold tabular-nums text-ink">{formatBaht(order.grandTotal)}</dd>
              </div>
            </dl>
          </DetailGroup>

          <RefundInfo order={order} detail={detail} />
        </div>

        {/* ขวา: คนและเหตุการณ์ */}
        <div className="flex min-w-0 flex-col gap-7">
          {detail && (detail.extras?.slipSenders.length ?? 0) > 0 && (
            <DetailGroup icon={<IdentificationCardIcon size={16} />} title="ผู้โอนเงิน · ผู้เช่า">
              <PayerNames detail={detail} />
            </DetailGroup>
          )}
          {detail?.extras?.contract && (
            <DetailGroup icon={<ReceiptIcon size={16} />} title="สัญญาเช่า">
              <p className="text-secondary">
                ยอมรับฉบับ {detail.extras.contract.version ?? '—'} เมื่อ {formatDateTime(detail.extras.contract.acceptedAt)}
              </p>
            </DetailGroup>
          )}
          <DetailGroup
            icon={
              order.deliveryMethod === 'pickup' ? (
                <StorefrontIcon size={16} />
              ) : order.deliveryMethod === 'rider' ? (
                <LightningIcon size={16} />
              ) : (
                <MapPinIcon size={16} />
              )
            }
            title={
              order.deliveryMethod === 'pickup'
                ? 'รับเองที่ร้าน · ผู้ติดต่อ'
                : order.deliveryMethod === 'rider'
                  ? 'ส่งด่วนไรเดอร์ถึง · ลูกค้าจ่ายค่าส่งเอง'
                  : `จัดส่งถึง · ${shipCarrierName(order.shipCarrier)}`
            }
          >
            <p className="font-semibold text-ink">{order.shipName}</p>
            <a
              href={`tel:${order.shipPhone}`}
              className="mt-0.5 inline-flex items-center gap-1.5 font-mono text-ink underline-offset-2 hover:underline"
            >
              <PhoneIcon size={14} className="text-muted" />
              {order.shipPhone}
            </a>
            {order.deliveryMethod !== 'pickup' && <p className="mt-1 leading-relaxed text-secondary">{fullAddress(order)}</p>}
            {detail?.extras?.rider && (detail.extras.rider.app || detail.extras.rider.ref) && (
              <p className="mt-1 break-all text-secondary">
                ไรเดอร์{detail.extras.rider.app ? ` · ${detail.extras.rider.app}` : ''}
                {detail.extras.rider.ref &&
                  (riderLink(detail.extras.rider.ref) ? (
                    <>
                      {' · '}
                      <a href={riderLink(detail.extras.rider.ref)!} target="_blank" rel="noreferrer" className="underline">
                        ลิงก์ติดตาม
                      </a>
                    </>
                  ) : (
                    ` · ${detail.extras.rider.ref}`
                  ))}
              </p>
            )}
            {order.handoverTo && (
              <p className="mt-1 text-secondary">
                ส่งมอบให้ <b className="font-semibold text-ink">{order.handoverTo}</b>
                {order.handedOverAt && <span className="tabular-nums"> · {formatDateTime(order.handedOverAt)}</span>}
              </p>
            )}
            {order.returnMethod === 'walk_in' && <p className="mt-1 text-secondary">ลูกค้านำชุดมาคืนที่ร้าน</p>}
            {order.returnMethod === 'rider' && <p className="mt-1 text-secondary">คืนทางไรเดอร์</p>}
            {detail?.extras?.receiptIssueNote && (
              <p className="mt-3 flex gap-2 rounded-control bg-warning-subtle px-3 py-2 text-warning">
                <WarningIcon size={16} weight="fill" className="mt-0.5 flex-none" />
                <span>
                  <b className="font-semibold">ลูกค้าแจ้งปัญหาตอนรับของ</b> {detail.extras.receiptIssueNote}
                </span>
              </p>
            )}
          </DetailGroup>

          <DetailGroup icon={<ClockCounterClockwiseIcon size={16} />} title="ไทม์ไลน์ · ล่าสุดอยู่บน">
            {!detail ? (
              <p className="text-muted">กำลังโหลด…</p>
            ) : detail.history.length === 0 ? (
              <p className="text-muted">ยังไม่มีประวัติ (ออเดอร์ก่อนเปิดระบบบันทึกประวัติ)</p>
            ) : (
              <ol className="relative flex flex-col gap-3.5 before:absolute before:bottom-2 before:left-[4px] before:top-2 before:w-px before:bg-line-subtle">
                {detail.history.map((h, i) => (
                  <li key={i} className="relative flex gap-3">
                    <span
                      className={`relative mt-[7px] h-[9px] w-[9px] flex-none rounded-full ring-2 ring-white ${
                        h.actor === 'system' ? 'bg-[#2E9E62]' : h.actor === 'admin' ? 'bg-brand' : 'bg-[#2F7FD6]'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className={i === 0 ? 'font-bold text-ink' : 'font-medium text-ink'}>{ADMIN_STATUS_LABEL[h.to]}</p>
                      <p className="text-xs text-muted">
                        <span className="tabular-nums">{formatDateTime(h.at)}</span> · {ACTOR_LABEL[h.actor]}
                        {h.reason && ` · ${h.reason}`}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </DetailGroup>
        </div>

        {!!detail?.evidence.length && (
          <div className="md:col-span-2">
            <DetailGroup icon={<CameraIcon size={16} />} title="รูปหลักฐาน">
              <div className="flex flex-wrap gap-6">
                {detail.evidence.map((ev) => {
                  const label = ev.stage === 'packing' ? 'ตอนแพ็ก' : 'ตอนรับคืน'
                  return (
                    <div key={ev.stage}>
                      <p className="mb-1.5 text-xs text-secondary">{label}</p>
                      <div className="flex flex-wrap gap-2">
                        {ev.urls.map((u, i) => (
                          <a key={u} href={u} target="_blank" rel="noreferrer" className="focus-ring rounded-lg">
                            <img src={u} alt={`รูป${label} ${i + 1}`} className="h-16 w-16 rounded-lg border border-line-subtle object-cover" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </DetailGroup>
          </div>
        )}
      </div>
    </details>
  )
}

// สินค้าซื้อขาด (Step 44) + คืนเงินรายบรรทัดหลังลูกค้าได้รับของ
// ก่อนส่งของใช้ "ยกเลิกออเดอร์" แทน (คืนเงินทั้งก้อนและคืนสต็อกให้เอง)
const GOODS_REFUNDABLE: OrderSummary['status'][] = ['shipped', 'active', 'returned', 'inspecting', 'completed']

function PurchasesGroup({ order, onDone }: { order: OrderSummary; onDone: PanelProps['onDone'] }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const canRefund = GOODS_REFUNDABLE.includes(order.status)
  const goodsRefundLabel =
    order.goodsRefundStatus === 'transferred'
      ? `โอนคืนค่าสินค้าแล้ว${order.goodsRefundedAt ? ` · ${formatDateTime(order.goodsRefundedAt)}` : ''}`
      : order.goodsRefundStatus === 'failed'
        ? 'โอนคืนค่าสินค้าไม่สำเร็จ'
        : order.goodsRefundStatus === 'pending'
          ? 'รอโอนคืนค่าสินค้า'
          : null

  return (
    <DetailGroup icon={<PackageIcon size={16} />} title={`สินค้าซื้อขาด (${order.purchases.length})`}>
      <ul className="flex flex-col gap-3">
        {order.purchases.map((p) => {
          const left = p.qty - p.refundedQty
          return (
            <li key={p.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{p.name}</p>
                  <p className="tabular-nums text-secondary">
                    {p.qty} × {formatBaht(p.unitPrice)} · <span className="font-semibold text-ink">{formatBaht(p.lineTotal)}</span>
                  </p>
                  {p.refundedQty > 0 && (
                    <p className="text-warning">
                      คืนเงินแล้ว {p.refundedQty} ชิ้น {formatBaht(p.refundAmount)}
                      {p.refundReason && <span className="text-secondary"> · {p.refundReason}</span>}
                    </p>
                  )}
                  {p.restockedQty > 0 && <p className="text-xs text-muted">คืนเข้าสต็อก {p.restockedQty} ชิ้น</p>}
                </div>
                {canRefund && left > 0 && openId !== p.id && (
                  <button type="button" onClick={() => setOpenId(p.id)} className="whitespace-nowrap text-sm font-semibold text-brand-strong hover:underline">
                    คืนเงิน
                  </button>
                )}
              </div>
              {openId === p.id && (
                <PurchaseRefundForm
                  purchase={p}
                  max={left}
                  onCancel={() => setOpenId(null)}
                  onDone={(msg) => {
                    setOpenId(null)
                    onDone(msg)
                  }}
                />
              )}
            </li>
          )
        })}
      </ul>
      {goodsRefundLabel && (
        <p className="mt-2 flex items-center justify-between gap-3 rounded-control bg-sunken px-3 py-2 text-secondary">
          <span>{goodsRefundLabel}</span>
          <span className="font-semibold tabular-nums text-ink">{formatBaht(order.goodsRefundAmount)}</span>
        </p>
      )}
    </DetailGroup>
  )
}

function PurchaseRefundForm({
  purchase,
  max,
  onCancel,
  onDone,
}: {
  purchase: OrderSummary['purchases'][number]
  max: number
  onCancel: () => void
  onDone: (message: string) => void
}) {
  const [qty, setQty] = useState(max)
  const [reason, setReason] = useState('')
  const [restock, setRestock] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const amount = purchase.unitPrice * qty

  async function submit() {
    if (!reason.trim()) return setError('กรุณาใส่เหตุผล')
    if (!confirm(`คืนเงิน ${purchase.name} × ${qty} = ${formatBaht(amount)}?${restock ? '\nคืนเข้าสต็อกด้วย' : ''}`)) return
    setSaving(true)
    setError(null)
    const { error: err } = await refundPurchase(purchase.id, qty, reason, restock)
    setSaving(false)
    if (err) return setError(translateRpcError(err))
    onDone(`ตั้งคืนเงิน ${purchase.name} ${formatBaht(amount)} แล้ว · อยู่ในคิวรอโอนเงินคืน`)
  }

  const fieldClass =
    'h-10 rounded-control border border-line bg-white px-3 text-ink outline-none placeholder:text-muted focus:ring-[3px] focus:ring-brand/25'

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-control border border-line-subtle bg-canvas p-3">
      <div className="grid gap-2 sm:grid-cols-[90px_minmax(0,1fr)]">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-secondary">จำนวน (สูงสุด {max})</span>
          <input
            type="number"
            min={1}
            max={max}
            value={qty}
            onChange={(e) => setQty(Math.min(max, Math.max(1, Math.floor(Number(e.target.value) || 1))))}
            className={`${fieldClass} tabular-nums`}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-secondary">เหตุผล (ลูกค้าเห็น)</span>
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="เช่น ส่งผิดสี / ชำรุด / คืนเพราะยังไม่แกะซีล"
            maxLength={300}
            className={fieldClass}
          />
        </label>
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} className="h-4 w-4 accent-brand-strong" />
        ได้ของคืนมา สภาพขายต่อได้ · คืนเข้าสต็อก
      </label>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-full px-3 py-2 text-sm font-medium text-secondary hover:bg-sunken">
          ยกเลิก
        </button>
        <button type="button" onClick={submit} disabled={saving} className={primaryButtonClass}>
          {saving ? 'กำลังบันทึก…' : `คืนเงิน ${formatBaht(amount)}`}
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// ชื่อผู้โอนในสลิป เทียบกับชื่อสมาชิก (Step 50) — แสดงผลอย่างเดียว ไม่เปลี่ยนสถานะออเดอร์ แอดมินตัดสินเอง
// ---------------------------------------------------------------------------

function payerMismatch(detail: OrderDetail): boolean {
  const ex = detail.extras
  if (!ex?.renter) return false
  return ex.slipSenders.some((name) => !checkSenderName(name, ex.renter!.firstName, ex.renter!.lastName).ok)
}

function PayerNames({ detail }: { detail: OrderDetail }) {
  const ex = detail.extras
  if (!ex || ex.slipSenders.length === 0) return null
  const renterName = ex.renter ? [ex.renter.firstName, ex.renter.lastName].filter(Boolean).join(' ') : null
  return (
    <div className="flex flex-col gap-1.5 text-[15px]">
      <Row label="ชื่อผู้เช่า (สมาชิก)" value={ex.renter === null ? 'ยังไม่ได้รัน SQL Step 50' : renterName || '—'} />
      {ex.slipSenders.map((name, i) => {
        const check = ex.renter ? checkSenderName(name, ex.renter.firstName, ex.renter.lastName) : null
        return (
          <div key={i} className="flex flex-col gap-1">
            <Row label={ex.slipSenders.length > 1 ? `ชื่อผู้โอน สลิปที่ ${i + 1}` : 'ชื่อผู้โอนในสลิป'} value={name || '—'} />
            {check && !check.ok && (
              <p className="flex items-start gap-1.5 rounded-control border border-[#F2D49B] bg-warning-subtle px-3 py-2 text-sm text-warning">
                <WarningIcon size={16} weight="fill" className="mt-0.5 flex-none" aria-hidden />
                <span>
                  <b className="font-semibold">ชื่อผู้โอนไม่ตรงกับผู้เช่า</b> · {SENDER_REASON[check.reason]}
                </span>
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}

function DetailGroup({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-secondary">
        <span className="text-muted">{icon}</span>
        {title}
      </h3>
      {children}
    </section>
  )
}

function MoneyRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-secondary">{label}</dt>
      <dd className="tabular-nums text-ink">{formatBaht(value)}</dd>
    </div>
  )
}

// ซ่อนเลขบัญชีเหลือ 4 หลักท้าย: ไว้เทียบกับลูกค้าตอนถามว่าเงินเข้าหรือยัง เลขเต็มอยู่ในคิว "รอโอนเงินคืน" ที่เดียว
function maskAccount(no: string): string {
  const digits = no.replace(/\D/g, '')
  return digits.length <= 4 ? digits : `xxx-x-x${digits.slice(-4)}`
}

// ผลการคืนเงิน: สีและไอคอนบอกสถานะให้เห็นก่อนอ่านตัวเลข
function RefundInfo({ order, detail }: { order: OrderSummary; detail: OrderDetail | null }) {
  const what = order.status === 'completed' ? 'มัดจำ' : 'เงิน'
  const deductions = order.status === 'completed' ? (detail?.deductions ?? []) : []
  // ยกเลิกหลังจ่ายคืน grand_total ทั้งก้อนอยู่แล้ว · แยกบรรทัดค่ารองเท้าเฉพาะยอดคืนหลังตรวจรับคืน
  const shoeRefund = order.status === 'completed' ? shoeRefundOf(order) : 0
  const pieceRefund = order.status === 'completed' ? pieceRefundOf(order) : 0

  let state: { tone: string; icon: ReactNode; title: string } | null = null
  if (order.refundStatus === 'transferred')
    state = { tone: 'bg-success-subtle text-success', icon: <CheckCircleIcon size={20} weight="fill" />, title: `คืน${what}แล้ว` }
  else if (order.refundStatus === 'pending')
    state = { tone: 'bg-warning-subtle text-warning', icon: <ClockIcon size={20} weight="fill" />, title: `รอโอนคืน${what}` }
  else if (order.refundStatus === 'failed')
    state = { tone: 'bg-danger-subtle text-danger', icon: <WarningCircleIcon size={20} weight="fill" />, title: 'โอนคืนไม่สำเร็จ' }
  else if (order.status === 'completed' && order.hasRental)
    state =
      order.depositTotal > 0
        ? { tone: 'bg-sunken text-ink', icon: <ProhibitIcon size={20} />, title: 'ยึดมัดจำ ไม่มียอดคืน' }
        : { tone: 'bg-sunken text-secondary', icon: <MinusCircleIcon size={20} />, title: 'ไม่มีมัดจำ ไม่ต้องคืนเงิน' }

  if (!state) return null
  const hasRefund = order.refundStatus !== null
  const showAccount = hasRefund && !!order.refundAccountNumber

  return (
    <DetailGroup icon={<BankIcon size={16} />} title="คืนเงิน">
      <div className="overflow-hidden rounded-control border border-line-subtle">
        <div className={`flex items-center gap-2.5 px-4 py-3 ${state.tone}`}>
          {state.icon}
          <p className="flex-1 font-semibold">{state.title}</p>
          {hasRefund && <p className="text-lg font-bold tabular-nums">{formatBaht(order.refundAmount ?? 0)}</p>}
        </div>

        {(deductions.length > 0 || shoeRefund > 0 || pieceRefund > 0 || showAccount || order.refundedAt) && (
          <div className="flex flex-col gap-3 px-4 py-3">
            {(deductions.length > 0 || shoeRefund > 0 || pieceRefund > 0) && (
              <dl className="flex flex-col gap-1">
                <MoneyRow label="มัดจำ" value={order.depositTotal} />
                {deductions.map((d, i) => (
                  <div key={i} className="flex items-baseline justify-between gap-4">
                    <dt className="text-secondary">
                      หัก {DEDUCTION_LABEL[d.type] ?? d.type}
                      {d.note && <span className="text-muted"> · {d.note}</span>}
                    </dt>
                    <dd className="tabular-nums text-danger">−{formatBaht(d.amount)}</dd>
                  </div>
                ))}
                {shoeRefund > 0 && (
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-secondary">คืนค่ารองเท้า (หาคู่ใกล้เคียงไม่ได้)</dt>
                    <dd className="tabular-nums text-ink">+{formatBaht(shoeRefund)}</dd>
                  </div>
                )}
                {pieceRefund > 0 && (
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-secondary">คืนค่าชิ้นที่หาของทดแทนไม่ได้</dt>
                    <dd className="tabular-nums text-ink">+{formatBaht(pieceRefund)}</dd>
                  </div>
                )}
              </dl>
            )}

            {showAccount && (
              <div className={deductions.length > 0 || shoeRefund > 0 || pieceRefund > 0 ? 'border-t border-line-subtle pt-3' : ''}>
                <p className="text-xs text-muted">{order.refundStatus === 'transferred' ? 'โอนเข้าบัญชี' : 'บัญชีรับเงินคืน'}</p>
                <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
                  <span className="font-semibold text-ink">{order.refundBank}</span>
                  <span className="whitespace-nowrap font-mono text-ink">{maskAccount(order.refundAccountNumber ?? '')}</span>
                </p>
                <p className="text-secondary">{order.refundAccountName}</p>
              </div>
            )}

            {order.refundedAt && (
              <p className="flex items-center gap-1.5 text-xs text-muted">
                <CalendarCheckIcon size={14} />
                โอนเมื่อ <span className="tabular-nums">{formatDateTime(order.refundedAt)}</span>
              </p>
            )}
          </div>
        )}
      </div>
    </DetailGroup>
  )
}


function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <p className="flex justify-between gap-4">
      <span className={strong ? 'font-medium text-ink' : 'text-secondary'}>{label}</span>
      <span className={`tabular-nums ${strong ? 'font-bold text-ink' : 'text-ink'}`}>{value}</span>
    </p>
  )
}
