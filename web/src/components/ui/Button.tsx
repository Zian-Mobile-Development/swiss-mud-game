import type { ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export type MudButtonVariant =
  | 'neutral'
  | 'danger'
  | 'exit'
  | 'submit'
  | 'amberOutline'

const VARIANT_CLASS: Record<MudButtonVariant, string> = {
  neutral:
    'rounded border border-zinc-600/80 bg-zinc-900/80 px-2 py-1 text-xs text-zinc-300 transition hover:border-amber-700/60 hover:text-amber-100',
  danger:
    'rounded border border-rose-900/70 bg-rose-950/50 px-2 py-1 text-xs text-rose-100/95 transition hover:border-rose-600/60 hover:bg-rose-950/80 disabled:opacity-45',
  exit:
    'rounded border border-emerald-800/80 bg-emerald-950/60 px-3 py-1.5 text-left text-sm text-emerald-100 transition hover:border-emerald-500/60 hover:bg-emerald-900/40',
  submit:
    'rounded border border-emerald-800 bg-emerald-950 px-4 py-2 text-sm text-emerald-100 hover:bg-emerald-900 disabled:opacity-50',
  amberOutline:
    'rounded border border-amber-700 px-4 py-2 text-sm text-amber-100 transition hover:border-amber-600',
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: MudButtonVariant
}

/**
 * MUD POC 统一按钮样式；默认 `type="button"`（表单内提交请设 `type="submit"`）。
 */
export function Button({
  variant = 'neutral',
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(VARIANT_CLASS[variant], className)}
      {...props}
    />
  )
}
