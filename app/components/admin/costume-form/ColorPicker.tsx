'use client'

import { CheckIcon } from '@phosphor-icons/react'
import { COLOR_OPTIONS } from '@/utils/customer/filterOptions'

// กดเลือกสีจากชุดสีเดียวกับตัวกรองหน้าลูกค้า — ไม่ต้องพิมพ์ และไม่มีสีสะกดผิดจนกรองไม่เจอ
export default function ColorPicker({ selected, onChange }: { selected: string[]; onChange: (keys: string[]) => void }) {
  function toggle(key: string) {
    onChange(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key])
  }

  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-gray-700">
        สีของตัวชุด <span className="font-normal text-gray-400">(สีจริงของชุด ใช้ให้ลูกค้ากรองตามสี · เลือกได้หลายสี)</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {COLOR_OPTIONS.map((c) => {
          const active = selected.includes(c.key)
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => toggle(c.key)}
              aria-pressed={active}
              className={`flex items-center gap-1.5 rounded-full border py-1 pl-1 pr-3 text-sm transition ${
                active
                  ? 'border-[#E5457F] bg-[#FCE7EF] font-semibold text-[#C92D67]'
                  : 'border-gray-200 bg-white text-gray-600 hover:border-gray-400'
              }`}
            >
              <span
                className="flex h-5 w-5 items-center justify-center rounded-full border border-black/15"
                style={{ backgroundColor: c.hex }}
              >
                {active && <CheckIcon size={12} weight="bold" className="text-white drop-shadow-[0_0_1px_rgba(0,0,0,0.9)]" />}
              </span>
              {c.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
