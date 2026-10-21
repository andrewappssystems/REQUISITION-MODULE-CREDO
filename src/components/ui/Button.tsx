import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?:    'sm' | 'md' | 'lg'
  children: ReactNode
}

const VARIANTS = {
  primary:   'bg-navy-600 text-white hover:bg-navy-700 border-transparent',
  secondary: 'bg-white text-navy-700 border-navy-200 hover:bg-navy-50',
  ghost:     'bg-transparent text-gray-600 border-transparent hover:bg-gray-100',
  danger:    'bg-red-600 text-white hover:bg-red-700 border-transparent',
}
const SIZES = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2 text-sm',
  lg: 'px-6 py-3 text-base',
}

export function Button({
  variant = 'primary', size = 'md',
  className, children, disabled, ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      disabled={disabled}
      className={cn(
        'inline-flex items-center justify-center gap-2 font-medium rounded-lg border',
        'transition-colors focus:outline-none focus:ring-2 focus:ring-navy-500 focus:ring-offset-1',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        VARIANTS[variant], SIZES[size], className
      )}
    >
      {children}
    </button>
  )
}
