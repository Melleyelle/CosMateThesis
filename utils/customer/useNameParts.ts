'use client'

import { useState } from 'react'
import { splitName, tidyName } from '@/utils/customer/account'

/** ช่องชื่อ + นามสกุลที่ผูกกับชื่อเต็มช่องเดียว · เก็บค่าที่พิมพ์ไว้เองจึงพิมพ์ช่องว่างท้ายคำได้ไม่สะดุด */
export function useNameParts(value: string, onChange: (full: string) => void) {
  const [parts, setParts] = useState(() => splitName(value))
  // ค่าเปลี่ยนจากข้างนอก (เช่น โหลดที่อยู่ที่บันทึกไว้ หรือเปิดแก้ที่อยู่อื่น) → แยกใหม่
  if (tidyName(`${parts.first} ${parts.last}`) !== tidyName(value)) setParts(splitName(value))

  const update = (next: typeof parts) => {
    setParts(next)
    onChange(tidyName(`${next.first} ${next.last}`))
  }
  return {
    first: parts.first,
    last: parts.last,
    setFirst: (first: string) => update({ ...parts, first }),
    setLast: (last: string) => update({ ...parts, last }),
  }
}
