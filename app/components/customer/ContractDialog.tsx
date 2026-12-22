'use client'

// สัญญาเช่า (Step 51) — ป๊อปอัปเลื่อนอ่านในหน้า checkout · ลูกค้าติ๊กยอมรับ แล้วฐานข้อมูลบันทึกเวลาและเวอร์ชันลงออเดอร์ให้เอง
// แก้ข้อความในไฟล์นี้แล้ว ต้องเปลี่ยน app_settings.rental_contract_version ด้วย (ออเดอร์จะได้รู้ว่ายอมรับฉบับไหน)
// ข้อความในวงเล็บเหลี่ยม [ ... ] = ร้านยังต้องเขียนเอง (ตอนนี้เหลือระยะเวลาเก็บข้อมูลในหัวข้อ "ข้อมูลของคุณ")
// ค่าปรับคืนช้าในสัญญาเขียนตายตัว 150 บาท — ถ้าเปลี่ยน late_fee_per_day ในหลังร้าน ต้องแก้ข้อความที่นี่ด้วย
// ใช้ <dialog> ของเบราว์เซอร์: ล็อกโฟกัสในป๊อปอัป · ปิดด้วย Esc · คืนโฟกัสให้ปุ่มเดิมเมื่อปิด

import { useEffect, useRef, useState } from 'react'
import { XIcon } from '@phosphor-icons/react'
import { createClient } from '@/utils/client'

// แต่ละหัวข้อ = ย่อหน้า (p) · รายการจุด (list) · ตาราง (table) เรียงตามลำดับที่แสดง
type Block = { p: string } | { list: string[] } | { table: { head: string[]; rows: string[][] } }
type Clause = { title: string; blocks: Block[] }

const CLAUSES: Clause[] = [
  {
    title: 'จองและจ่ายเงิน',
    blocks: [
      {
        list: [
          'จ่ายให้ครบภายใน 30 นาทีหลังระบบเปิดให้จ่าย ถ้าเลยเวลา คิวจะหลุดและคนอื่นจองชุดนั้นได้',
          'โอนขาดไป โอนเพิ่มได้ภายในเวลาเดิม',
          'ถ้าเงินเข้ามาหลังคิวหลุดไปแล้ว เราคืนให้เต็มจำนวน',
          'ราคาและมัดจำยึดตามวันที่จอง ถึงหน้าเว็บจะเปลี่ยนราคาทีหลังก็ไม่กระทบออเดอร์ของคุณ',
          'ถ้าอายุยังไม่ถึง 20 ปี ขออนุญาตผู้ปกครองก่อนจอง',
        ],
      },
    ],
  },
  {
    title: 'มัดจำ',
    blocks: [
      {
        p: 'แต่ละชุดมัดจำไม่เท่ากัน ดูยอดได้ก่อนจ่ายเงิน เราเก็บไว้เผื่อชุดเสียหาย หาย หรือคืนช้า ถ้าคืนตรงเวลาและชุดเรียบร้อยดี คุณได้คืนเต็มจำนวน',
      },
      { p: 'เราใช้มัดจำแทนการขอบัตรประชาชน คุณจึงไม่ต้องส่งรูปบัตรให้เรา' },
    ],
  },
  {
    title: 'รับชุดแล้วเช็กก่อน',
    blocks: [
      {
        list: [
          'เราถ่ายรูปและเช็กของทุกชิ้นก่อนส่ง ดูรูปได้ในหน้าออเดอร์',
          'ถ้าของไม่ครบหรือมีตรงไหนเสียหาย ถ่ายรูปแล้วแจ้งเราภายใน 24 ชั่วโมงหลังได้รับ',
          'ถ้าไม่ได้แจ้งในเวลานี้ เราจะถือว่าของครบตามรูป แต่ถ้ามีหลักฐานว่าไม่ใช่ ส่งมาให้ดูทีหลังได้',
          'ถ้าชุดมีปัญหาจนใส่ไม่ได้และไม่ได้เกิดจากคุณ เราจะเปลี่ยนให้ทันวันใช้งาน ถ้าเปลี่ยนไม่ทัน เราคืนเงินทั้งหมดรวมค่าส่ง',
          'ถ้านัดรับที่ร้านแล้วมาไม่ได้ เราเก็บชุดไว้ให้จนถึงวันครบกำหนดคืน แต่ไม่เลื่อนวันคืนและไม่คืนค่าเช่า ถ้าสุดท้ายไม่ได้มารับ เราคืนมัดจำให้เต็มจำนวน',
        ],
      },
    ],
  },
  {
    title: 'ระหว่างที่ชุดอยู่กับคุณ',
    blocks: [
      { p: 'ใส่ได้เต็มที่ แค่ดูแลเหมือนเป็นของตัวเอง และอย่าทำสิ่งเหล่านี้ถ้ายังไม่ได้ถามเรา' },
      {
        list: [
          'ตัด เย็บ ย้อม ติดกาว หรือดัดแปลงชุด',
          'ซัก อบ หรือรีดเอง เราดูแลส่วนนี้ให้หลังคืนชุด',
          'ให้คนอื่นเช่าหรือยืมต่อ ขาย หรือเอาไปจำนำ',
        ],
      },
      { p: 'ถ้าชุดเลอะหรือขาด ทักมาบอกเราได้เลย ไม่ต้องซ่อมเอง' },
    ],
  },
  {
    title: 'คืนชุด',
    blocks: [
      {
        list: [
          'วันครบกำหนดคืนคือวันแรกที่ใส่ บวกจำนวนวันที่เช่า เช่น ใส่วันที่ 3 เช่า 1 วัน ต้องคืนภายในวันที่ 4',
          'คืนที่ร้านได้ในเวลาทำการ หรือส่งพัสดุแบบมีเลขติดตามภายใน 23.59 น. ของวันครบกำหนด',
          'ถ้าส่งพัสดุ ฝากของแล้วกรอกเลขพัสดุในหน้าออเดอร์ด้วย เรานับว่าคืนแล้วตั้งแต่ตอนนั้น ขนส่งช้าไม่นับเป็นความผิดคุณ',
          'ค่าส่งคืนคุณเป็นคนจ่าย',
          'แพ็กให้แน่นหนา ใส่ของให้ครบทุกชิ้น และเก็บใบเสร็จขนส่งไว้ ถ้าพัสดุหายหรือเสียหายกลางทางโดยไม่ใช่ความผิดของคุณ คุณไม่ต้องจ่าย แค่ช่วยส่งเอกสารให้เราไปเคลมกับขนส่ง',
        ],
      },
    ],
  },
  {
    title: 'ถ้าคืนช้า',
    blocks: [
      { p: 'ค่าปรับวันละ 150 บาทต่อออเดอร์ เริ่มนับวันถัดจากวันครบกำหนด และรวมแล้วไม่เกินมัดจำที่จ่ายไว้' },
      { p: 'ถ้ารู้ว่าคืนไม่ทัน รีบบอกเราก่อน กรณีมีเหตุสุดวิสัยหรือเหตุจำเป็นจริง ๆ เราลดหรือยกเว้นค่าปรับให้ได้' },
      {
        p: 'ถ้าช้าเกิน 7 วันและเราทวงแล้วยังไม่ได้ชุดคืน เราจะถือว่าชุดหาย ไม่คืนมัดจำ และอาจงดให้เช่าครั้งต่อไป มัดจำก้อนนี้รวมค่าปรับคืนช้าแล้ว เราไม่เก็บซ้ำ',
      },
    ],
  },
  {
    title: 'ถ้าชุดเสียหายหรือของหาย',
    blocks: [
      {
        p: 'ร่องรอยจากการใส่ตามปกติ หรือตำหนิที่มีมาก่อน เราไม่คิดเงิน แต่ถ้าเสียหายเพราะคุณหรือคนที่อยู่กับคุณ เราหักจากมัดจำตามนี้',
      },
      {
        list: [
          'คราบที่ต้องทำความสะอาดเป็นพิเศษ: ค่าทำความสะอาดจริง เฉพาะส่วนที่เกินค่าซ่อมบำรุงที่จ่ายไว้แล้ว',
          'ซ่อมได้: ค่าซ่อมจริง',
          'ของหายบางชิ้น: ราคาหาชิ้นใหม่มาแทนตามจริง',
          'ซ่อมไม่ได้แล้ว: ไม่เกินราคาทุนของชุด โดยดูสภาพก่อนเช่าประกอบ',
        ],
      },
      {
        p: 'ก่อนหัก เราจะบอกว่าหักค่าอะไร เท่าไหร่ พร้อมรูปเทียบก่อนส่งกับตอนรับคืน ถ้าไม่เห็นด้วย ส่งหลักฐานมาคุยกันได้ภายใน 2 วันหลังได้รับแจ้ง',
      },
      {
        p: 'ถ้าความเสียหายจริงมากกว่ามัดจำ เราอาจขอเก็บส่วนต่างโดยมีหลักฐานให้ดู แต่รวมกับมัดจำที่หักไปแล้วต้องไม่เกินราคาทุนของชุด',
      },
    ],
  },
  {
    title: 'ได้มัดจำคืนเมื่อไหร่',
    blocks: [
      { p: 'เราตรวจชุดภายใน 1 วันหลังได้รับคืน แล้วโอนมัดจำที่เหลือภายใน 72 ชั่วโมงหลังตรวจเสร็จ' },
      {
        p: 'ใช้บัญชีที่ชื่อตรงกับผู้เช่า เราอาจขอรูปหน้าสมุดบัญชีไว้เช็กก่อนโอน ถ้าเลขบัญชีผิดจนโอนไม่ได้ เวลาจะเริ่มนับใหม่เมื่อคุณแก้ข้อมูลแล้ว',
      },
    ],
  },
  {
    title: 'ถ้าต้องยกเลิก',
    blocks: [
      {
        table: {
          head: ['คุณยกเลิกเมื่อไหร่', 'ค่าเช่า', 'มัดจำ ค่าซ่อมบำรุง และค่าส่ง'],
          rows: [
            ['ก่อนวันรับหรือวันส่งชุด 3 วันขึ้นไป', 'คืน 100%', 'คืนเต็มจำนวน'],
            ['ชุดออกจากร้านแล้ว', 'ไม่คืน', 'คืนเฉพาะมัดจำ หลังได้ชุดคืนและตรวจแล้ว'],
          ],
        },
      },
      {
        p: 'ถ้าเราเป็นฝ่ายส่งชุดให้ไม่ได้ เราจะหาชุดแบบเดียวกันไซซ์เดียวกันมาแทน ถ้าไม่มี เราจะรีบแจ้งและคืนเงินให้เต็มจำนวน',
      },
      { p: 'ถ้าคุณตกลงรับรองเท้าคู่ใกล้เคียงไว้ แต่เราหาให้ไม่ได้ เราคืนค่ารองเท้าให้' },
    ],
  },
  {
    title: 'ข้อมูลของคุณ',
    blocks: [
      {
        p: 'เราเก็บเท่าที่ต้องใช้ในการเช่า คือชื่อ ช่องทางติดต่อ ที่อยู่ สลิป บัญชีรับเงินคืน และรูปชุดก่อนส่งกับตอนรับคืน ใช้สำหรับดูแลออเดอร์ คืนเงิน และตรวจสอบเมื่อมีปัญหา',
      },
      {
        p: 'เราส่งข้อมูลให้เฉพาะคนที่ต้องใช้ เช่น บริษัทขนส่งและระบบตรวจสลิป เก็บไว้ [      ] หลังจบการเช่าแล้วลบ เว้นแต่กฎหมายให้เก็บนานกว่านั้น อยากดู แก้ หรือลบข้อมูลของตัวเอง ติดต่อเราได้',
      },
    ],
  },
  {
    title: 'มีอะไรสงสัย ทักมาได้เลย',
    blocks: [
      {
        p: 'ส่งข้อความมาทาง LINE ของร้านพร้อมเลขออเดอร์ ถ้ามีเรื่องที่เห็นไม่ตรงกัน เราอยากคุยกับคุณก่อน และเงื่อนไขในหน้านี้ไม่ได้ลดสิทธิ์ที่คุณมีตามกฎหมาย',
      },
    ],
  },
]

function ClauseBlock({ block }: { block: Block }) {
  if ('p' in block) return <p className="text-base leading-relaxed text-secondary">{block.p}</p>
  if ('list' in block)
    return (
      <ul className="list-disc space-y-1.5 pl-6 text-base leading-relaxed text-secondary marker:text-muted">
        {block.list.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    )
  // ตาราง: จอแคบเลื่อนแนวนอนได้ · หัวตารางพื้น ink ตัวขาว (v4)
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full min-w-[480px] border-collapse text-left text-base">
        <thead className="bg-ink text-white">
          <tr>
            {block.table.head.map((h) => (
              <th key={h} scope="col" className="px-3 py-2.5 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.table.rows.map((row) => (
            <tr key={row[0]} className="border-t border-line align-top">
              {row.map((cell, i) =>
                i === 0 ? (
                  <th key={cell} scope="row" className="px-3 py-2.5 font-semibold text-ink">
                    {cell}
                  </th>
                ) : (
                  <td key={cell} className="px-3 py-2.5 leading-relaxed text-secondary">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}


export default function ContractDialog({
  open,
  onClose,
  onAccept,
}: {
  open: boolean
  onClose: () => void
  onAccept: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [version, setVersion] = useState<string | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
    // กันหน้าหลังเลื่อนตามขณะเปิดป๊อปอัป
    document.body.style.overflow = open ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [open])

  // ดึงเลขฉบับครั้งแรกที่เปิด
  useEffect(() => {
    if (!open || version) return
    const supabase = createClient()
    if (!supabase) return
    supabase.rpc('get_rental_contract_version').then(({ data, error }) => {
      if (!error && typeof data === 'string') setVersion(data)
    })
  }, [open, version])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="contract-title"
      // Esc หรือ dialog.close() → sync state
      onClose={onClose}
      // คลิกพื้นหลังนอกกล่องเพื่อปิด
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="m-auto max-h-[85vh] w-[calc(100%-32px)] max-w-2xl overflow-hidden rounded-2xl border border-ink bg-surface p-0 text-ink shadow-overlay backdrop:bg-black/50"
    >
      <div className="flex max-h-[85vh] flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 id="contract-title" className="text-2xl font-extrabold leading-tight">
              สัญญาเช่าชุด
            </h2>
            <p className="mt-1 text-sm text-secondary">
              {version ? `ฉบับ ${version} · ` : ''}การกดยืนยันการเช่า ถือว่าผู้เช่ายอมรับสัญญาฉบับนี้
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="focus-ring -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary hover:bg-sunken hover:text-ink"
          >
            <XIcon size={20} weight="bold" />
          </button>
        </header>

        {/* เนื้อหาเลื่อนอ่าน */}
        <div className="overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
          <div className="space-y-7">
            {CLAUSES.map((c) => (
              <section key={c.title}>
                <h3 className="text-lg font-bold">{c.title}</h3>
                <div className="mt-2 space-y-3">
                  {c.blocks.map((b, i) => (
                    <ClauseBlock key={i} block={b} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>

        <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="lift focus-ring inline-flex min-h-11 items-center rounded-full border-[1.5px] border-ink bg-surface px-5 text-base font-semibold text-ink"
          >
            ปิด
          </button>
          <button
            type="button"
            onClick={() => {
              onAccept()
              onClose()
            }}
            // ตัว 16px บนพื้นม่วง → brand-strong ให้ตัวขาวผ่าน 4.5:1
            className="lift lift-cta focus-ring inline-flex min-h-11 items-center rounded-full border-[1.5px] border-ink bg-brand-strong px-5 text-base font-bold text-on-brand"
          >
            ยอมรับสัญญา
          </button>
        </footer>
      </div>
    </dialog>
  )
}
