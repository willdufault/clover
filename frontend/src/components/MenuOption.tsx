import { MENU_ITEM_CLASS } from '../styles'
import { Emoji } from './Emoji'

export function MenuOption({
  emoji,
  label,
  checked,
  isMarked = checked,
  isDanger,
  onClick,
}: {
  emoji?: string
  label: string
  checked?: boolean
  isMarked?: boolean
  isDanger?: boolean
  onClick: () => void
}) {
  return (
    <button
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked}
      onClick={onClick}
      className={MENU_ITEM_CLASS + (isDanger ? ' text-danger!' : '')}
    >
      {emoji && <Emoji symbol={emoji} />}
      <span title={label} className="min-w-0 flex-1 truncate">
        {label}
      </span>
      {isMarked && <Emoji symbol="✔️" size="small" />}
    </button>
  )
}
