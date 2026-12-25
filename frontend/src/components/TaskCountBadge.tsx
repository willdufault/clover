export function TaskCountBadge({ count, isSelected }: { count: number; isSelected: boolean }) {
  const colorClass = isSelected ? 'text-selected-ink' : 'text-muted'

  return count > 0 ? <span className={'shrink-0 text-sm font-normal tabular-nums ' + colorClass}>{count}</span> : null
}
