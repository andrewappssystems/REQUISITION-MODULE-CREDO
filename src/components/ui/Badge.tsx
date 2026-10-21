import { STATUS_CLASSES, PRIORITY_CLASSES } from '@/lib/utils'

export function StatusBadge({ status }: { status: string }) {
  const cls = STATUS_CLASSES[status] ?? 'bg-gray-100 text-gray-600 border-gray-200'
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
      {status}
    </span>
  )
}

export function PriorityBadge({ priority }: { priority: string }) {
  return (
    <span className={`text-sm ${PRIORITY_CLASSES[priority] ?? ''}`}>
      {priority}
    </span>
  )
}
