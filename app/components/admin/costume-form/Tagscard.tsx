'use client'

import SectionCard from './Sectioncard'
import TagInput from './TagInput'
import type { ProductBasicInfo } from './types'

type Props = {
  value: ProductBasicInfo
  onChange: (value: ProductBasicInfo) => void
}

// แท็กช่วยค้นหา — ส่วนท้ายของฟอร์ม ข้ามได้ (ข้อมูลตัวตนของชุดย้ายไปอยู่ใน GeneralInfoCard แล้ว)
export default function TagsCard({ value, onChange }: Props) {
  return (
    <SectionCard title="แท็กช่วยค้นหา" subtitle="ธีมงานที่ชุดนี้เหมาะ ใช้ค้นหาในหน้าคลังชุดและหน้าลูกค้า">
      <TagInput
        label="แท็กธีมงาน"
        placeholder="พิมพ์ธีมแล้วกด Enter"
        tags={value.themeTags}
        onChange={(themeTags) => onChange({ ...value, themeTags })}
      />
    </SectionCard>
  )
}
