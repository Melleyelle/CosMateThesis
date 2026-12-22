'use client'

import { useState, type InputHTMLAttributes } from 'react'
import { EyeIcon, EyeSlashIcon } from '@phosphor-icons/react'

interface AuthFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string
  label: string
}

export default function AuthField({ id, label, className, type, ...inputProps }: AuthFieldProps) {
  const isPassword = type === 'password'
  const [showPassword, setShowPassword] = useState(false)

  return (
    <div className="space-y-3">
      <label htmlFor={id} className="block text-base font-medium text-[#263544]">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={isPassword && showPassword ? 'text' : type}
          {...inputProps}
          className={`w-full rounded-xl border border-ink bg-surface px-5 py-3 text-base text-ink outline-none transition-[box-shadow,border-color] placeholder:text-muted hover:shadow-[inset_0_0_0_0.5px_var(--color-ink)] focus:border-brand-strong focus:shadow-none focus:ring-[3px] focus:ring-brand/25 ${
            isPassword ? 'pr-14' : ''
          } ${className ?? ''}`}
        />
        {/* ช่องรหัสผ่าน: ปุ่มตาสลับเปิด/ปิดดูรหัสผ่าน */}
        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((s) => !s)}
            aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
            aria-pressed={showPassword}
            className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-muted transition-colors hover:bg-sunken hover:text-ink focus-visible:text-ink focus-visible:outline-2 focus-visible:outline-focus"
          >
            {showPassword ? <EyeSlashIcon size={22} /> : <EyeIcon size={22} />}
          </button>
        )}
      </div>
    </div>
  )
}
