import { MENU_ITEM_CLASS } from '../styles'
import { Emoji } from './Emoji'

export function MenuOption({
  emoji,
  label,
  checked,
  isClearable,
  isDanger,
  isMuted,
  onClick,
}: {
  emoji?: string
  label: string
  checked?: boolean
  isClearable?: boolean
  isDanger?: boolean
  isMuted?: boolean
  onClick: () => void
}) {
  const checkableRole = isClearable ? 'menuitemcheckbox' : 'menuitemradio'

  return (
    <button
      role={checked === undefined ? 'menuitem' : checkableRole}
      aria-checked={checked}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={MENU_ITEM_CLASS + (isDanger ? ' text-danger' : '') + (isMuted ? ' text-muted' : '')}
    >
      {emoji && <Emoji symbol={emoji} />}
      <span title={label} className="min-w-0 flex-1 truncate">
        {label}
      </span>
      {checked && <Emoji symbol={isClearable ? '✖️' : '✔️'} size="small" />}
    </button>
  )
}
