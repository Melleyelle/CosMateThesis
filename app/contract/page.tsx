'use client'

// หน้าสัญญาเช่า (Step 51) — ลูกค้าติ๊กยอมรับในหน้า checkout · ฐานข้อมูลบันทึกเวลาและเวอร์ชันลงออเดอร์ให้เอง
// แก้ข้อความในไฟล์นี้แล้ว ต้องเปลี่ยน app_settings.rental_contract_version ด้วย (ออเดอร์จะได้รู้ว่ายอมรับฉบับไหน)
// ข้อความในวงเล็บเหลี่ยม [ ... ] = ร้านยังต้องเขียนเอง

import { useEffect, useState } from 'react'
import CustomerLayout from '@/app/components/customer/CustomerLayout'
import { createClient } from '@/utils/client'

type Clause = { title: string; items: string[] }

const CLAUSES: Clause[] = [
  {
    title: '1. คู่สัญญา',
    items: [
      'ผู้เช่าคือเจ้าของบัญชีสมาชิกที่สั่งเช่า และต้องเป็นบุคคลเดียวกับเจ้าของบัญชีธนาคารที่ใช้โอนเงิน',
      'หากผู้ปกครองชำระแทน ผู้ปกครองต้องสมัครสมาชิกและเป็นผู้เช่าเอง',
      '[ร้านกรอก: ข้อมูลผู้ให้เช่า ชื่อร้าน/นิติบุคคล ที่อยู่ ช่องทางติดต่อ]',
    ],
  },
  {
    title: '2. การชำระเงินและการคืนเงิน',
    items: [
      'โอนเงินจากบัญชีธนาคารที่เป็นชื่อเดียวกับผู้เช่าเท่านั้น',
      'ร้านคืนมัดจำเข้าบัญชีธนาคารชื่อเดียวกับผู้เช่าเท่านั้น',
      '[ร้านกรอก: ระยะเวลาคืนมัดจำ เงื่อนไขการยกเลิกและคืนเงิน]',
    ],
  },
  {
    title: '3. มัดจำ',
    items: [
      'ร้านแจ้งยอดมัดจำของแต่ละรายการก่อนยืนยันการเช่า มัดจำได้คืนหลังร้านตรวจสภาพชุดเรียบร้อย',
      '[ร้านกรอก: รายการที่หักจากมัดจำ เช่น คืนช้า ชำรุด ของไม่ครบ ซักพิเศษ ชุดสูญหาย และอัตราการหัก]',
    ],
  },
  {
    title: '4. การรับและคืนชุด',
    items: ['[ร้านกรอก: วันรับ วันคืน การส่งคืน ค่าปรับคืนช้า]'],
  },
  {
    title: '5. ความเสียหายและการสูญหาย',
    items: ['[ร้านกรอก: ความรับผิดชอบของผู้เช่า วิธีประเมินค่าเสียหาย กรณีค่าเสียหายเกินมัดจำ]'],
  },
  {
    title: '6. ข้อมูลส่วนบุคคล',
    items: ['[ร้านกรอก: ข้อมูลที่เก็บ วัตถุประสงค์ ระยะเวลาเก็บ ช่องทางขอลบข้อมูล]'],
  },
]

export default function ContractPage() {
  const [version, setVersion] = useState<string | null>(null)

  useEffect(() => {
    const supabase = createClient()
    if (!supabase) return
    supabase.rpc('get_rental_contract_version').then(({ data, error }) => {
      if (!error && typeof data === 'string') setVersion(data)
    })
  }, [])

  return (
    <CustomerLayout>
      <article className="theme-v2 mx-auto max-w-3xl pb-16 pt-2 text-ink sm:pt-8">
        <h1 className="text-[32px] font-extrabold leading-tight sm:text-[40px]">สัญญาเช่าชุด</h1>
        <p className="mt-2 text-base text-secondary">
          {version ? `ฉบับ ${version} · ` : ''}การกดยืนยันการเช่าในหน้าชำระเงิน ถือว่าผู้เช่ายอมรับสัญญาฉบับนี้
        </p>

        <div className="mt-10 space-y-10">
          {CLAUSES.map((c) => (
            <section key={c.title}>
              <h2 className="text-xl font-bold">{c.title}</h2>
              <ul className="mt-3 list-disc space-y-2 pl-6 text-base leading-relaxed text-ink/85">
                {c.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </article>
    </CustomerLayout>
  )
}
