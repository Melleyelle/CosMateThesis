import { CheckIcon } from '@phosphor-icons/react'

// แถบขั้นตอนแนวนอน (v4): ขั้นก่อนหน้า = วงดำ ✓, ขั้นปัจจุบัน = พื้น selected ขอบดำ, ขั้นถัดไป = เทา
// current = -1 คือยังไม่เริ่มขั้นไหนเลย
export default function StepProgress({
  steps,
  current,
  className = '',
}: {
  steps: string[]
  current: number
  className?: string
}) {
  return (
    <ol className={`flex overflow-x-auto rounded-2xl border-2 border-ink bg-white p-4 ${className}`}>
      {steps.map((label, i) => {
        const done = i < current
        const active = i === current
        return (
          <li
            key={label}
            aria-current={active ? 'step' : undefined}
            className="flex min-w-[88px] flex-1 flex-col items-center text-center"
          >
            <div className="flex w-full items-center">
              <span className={`h-0.5 flex-1 ${i === 0 ? 'invisible' : done || active ? 'bg-ink' : 'bg-line'}`} />
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-full border-2 text-sm font-bold ${
                  done
                    ? 'border-ink bg-ink text-white'
                    : active
                      ? 'border-ink bg-selected text-on-selected'
                      : 'border-line bg-surface text-muted'
                }`}
              >
                {done ? <CheckIcon size={14} weight="bold" /> : i + 1}
              </span>
              <span
                className={`h-0.5 flex-1 ${i === steps.length - 1 ? 'invisible' : done ? 'bg-ink' : 'bg-line'}`}
              />
            </div>
            <span className={`mt-1.5 text-sm ${active ? 'font-bold text-ink' : 'text-muted'}`}>
              {label}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
