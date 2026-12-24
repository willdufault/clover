export const STATIC_ROW_CLASS = 'flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left text-md text-ink'

export const PROPERTY_ROW_CLASS =
  STATIC_ROW_CLASS + ' cursor-pointer transition hover:bg-highlight aria-expanded:bg-highlight'

export const RENAME_CLASS =
  'field-sizing-content rounded-md border border-selected-ink bg-surface text-ink outline-none'

export const TITLE_RENAME_CLASS = 'max-w-full min-w-8 pr-8 font-semibold ' + RENAME_CLASS

export const DISABLED_CLASS = ' disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent'

export const MENU_CLASS = 'rounded-md border border-edge bg-surface p-1 text-md'

export const SHEET_TITLE_CLASS = 'truncate px-3 pb-2 text-[1.0625rem] leading-6 font-semibold text-ink'

export const MENU_ITEM_CLASS =
  'flex min-h-11 w-full cursor-pointer items-center gap-2.5 break-words rounded-md px-3 py-2 text-left text-ink -outline-offset-2 hover:bg-highlight aria-expanded:bg-highlight'

export const getDoneTextClass = (isDone: boolean) => (isDone ? 'text-muted line-through' : 'text-ink')

export const getRowStateClass = (isSelected: boolean, isMenuTarget: boolean) => {
  if (isSelected || isMenuTarget) return 'bg-highlight'
  return 'pointer-fine:hover:bg-highlight'
}

export const SIDEBAR_ROW_SIZE_CLASS = 'h-11.5 shrink-0 gap-2.5 rounded-md px-3 text-md pointer-fine:lg:h-10 '

export const getSidebarRowClass = (isSelected: boolean, isDragOver: boolean, isMenuTarget = false) => {
  const base = 'flex cursor-pointer select-none items-center justify-between text-ink ' + SIDEBAR_ROW_SIZE_CLASS

  if (isDragOver) return base + 'bg-selected outline-2 outline-selected-ink'
  if (isSelected) return base + 'bg-selected font-semibold'
  return base + (isMenuTarget ? 'bg-highlight' : 'pointer-fine:hover:bg-highlight')
}

export const ICON_BUTTON_CLASS =
  'touch-hit flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md leading-none transition hover:bg-selected'

export const REMOVE_BUTTON_CLASS =
  ICON_BUTTON_CLASS +
  ' relative pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-visible:opacity-100'

export const SAFE_AREA_CLASS =
  'pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]'
