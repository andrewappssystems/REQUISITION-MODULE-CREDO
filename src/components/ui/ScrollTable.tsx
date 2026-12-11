import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

type StickyColumnCount = 0 | 1 | 2

type ScrollTableProps = {
  children: ReactNode
  offset?: string
  stickyColumns?: StickyColumnCount
  className?: string
}

export function ScrollTable({
  children,
  offset = '16rem',
  stickyColumns = 0,
  className,
}: ScrollTableProps) {
  const containerRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (stickyColumns < 2) return

    const container = containerRef.current
    const table = container?.querySelector('table')
    const firstHeader = table?.querySelector('thead tr:first-child > th:first-child')
    if (!container || !table || !firstHeader) return

    const updateColumnOffset = () => {
      container.style.setProperty(
        '--scroll-table-first-column-width',
        `${firstHeader.getBoundingClientRect().width}px`,
      )
    }

    updateColumnOffset()
    window.addEventListener('resize', updateColumnOffset)

    if (typeof ResizeObserver === 'undefined') {
      return () => window.removeEventListener('resize', updateColumnOffset)
    }

    const observer = new ResizeObserver(updateColumnOffset)
    observer.observe(table)
    observer.observe(firstHeader)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', updateColumnOffset)
    }
  }, [stickyColumns])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const handleWheel = (event: WheelEvent) => {
      if (!event.shiftKey || !event.deltaY || container.scrollWidth <= container.clientWidth) return
      event.preventDefault()
      container.scrollLeft += event.deltaY
    }

    container.addEventListener('wheel', handleWheel, { passive: false })
    return () => container.removeEventListener('wheel', handleWheel)
  }, [])

  return (
    <div
      ref={containerRef}
      className={cn('table-sticky relative w-full overflow-auto overscroll-contain', className)}
      data-sticky-columns={stickyColumns}
      style={{
        maxHeight: `calc(100dvh - ${offset})`,
        touchAction: 'pan-x pan-y',
        WebkitOverflowScrolling: 'touch',
      }}
    >
      {children}
    </div>
  )
}
