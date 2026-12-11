import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

type NoticeTone = 'info' | 'warning' | 'error'

const tones: Record<NoticeTone, string> = {
  info: 'border-slate-200 bg-slate-50 text-slate-700',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  error: 'border-red-200 bg-red-50 text-red-900',
}

export function Notice({
  tone = 'info',
  children,
}: {
  tone?: NoticeTone
  children: ReactNode
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'rounded-xl border p-4 text-sm leading-relaxed',
        tones[tone],
      )}
    >
      {children}
    </div>
  )
}
