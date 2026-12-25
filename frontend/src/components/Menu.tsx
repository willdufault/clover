import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MENU_CLASS, MENU_ITEM_CLASS, ICON_BUTTON_CLASS } from '../styles'
import { clampToViewport, Popover, convertRemToPx } from './Popover'
import { Emoji } from './Emoji'
import { MenuOption } from './MenuOption'

const SUBMENU_WIDTH = 12.5

export type MenuItem = {
  key?: string
  label: string
  name?: string
  emoji?: string
  action?: () => void
  checked?: boolean
  isClearable?: boolean
  onPickDate?: (date: string) => void
  isDanger?: boolean
  isMuted?: boolean
  hasDivider?: boolean
  value?: string
  submenu?: MenuItem[]
}

function PickDateItem({ value, onPick }: { value?: string; onPick: (date: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <div className="relative">
      <button role="menuitem" onClick={() => inputRef.current?.showPicker()} className={MENU_ITEM_CLASS}>
        Pick a date…
      </button>
      <input
        ref={inputRef}
        type="date"
        defaultValue={value}
        tabIndex={-1}
        aria-label="Pick a date"
        onChange={(event) => event.target.value && onPick(event.target.value)}
        className="sr-only"
      />
    </div>
  )
}

function SubmenuRow({
  label,
  name,
  emoji,
  value,
  submenu,
  isTouch,
  open,
  onOpenChange,
  renderItem,
}: {
  label: string
  name?: string
  emoji?: string
  value?: string
  submenu: MenuItem[]
  isTouch: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  renderItem: (item: MenuItem) => React.ReactNode
}) {
  const [shouldOpenLeft, setShouldOpenLeft] = useState(false)
  const [topOffset, setTopOffset] = useState(0)
  const panelRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!open || !panelRef.current) return setTopOffset(0)
    const rect = panelRef.current.getBoundingClientRect()
    setTopOffset(clampToViewport(rect.top, rect.height, window.innerHeight) - rect.top)
  }, [open])

  const openPanel = (row: HTMLElement) => {
    setShouldOpenLeft(row.getBoundingClientRect().right + convertRemToPx(SUBMENU_WIDTH) + 18 > window.innerWidth)
    onOpenChange(true)
  }

  return (
    <div
      className="relative"
      onPointerEnter={(event) => !isTouch && event.pointerType === 'mouse' && openPanel(event.currentTarget)}
      onPointerLeave={(event) => !isTouch && event.pointerType === 'mouse' && onOpenChange(false)}
    >
      <button
        role="menuitem"
        aria-label={value ? `${label}: ${value}` : label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => (open ? onOpenChange(false) : openPanel(event.currentTarget))}
        className={MENU_ITEM_CLASS}
      >
        {emoji && <Emoji symbol={emoji} />}
        {name ? (
          <span className={'min-w-0 flex-1 truncate' + (value ? '' : ' text-muted')}>{value ?? name}</span>
        ) : (
          <>
            <span className="flex-1 whitespace-nowrap">{label}</span>
            {value && <span className="min-w-0 truncate text-sm text-muted">{value}</span>}
          </>
        )}
        <span aria-hidden className="text-muted">
          ›
        </span>
      </button>
      {open && (
        <div
          ref={panelRef}
          style={{ top: topOffset }}
          className={'absolute top-0 ' + (shouldOpenLeft ? 'right-full pr-2' : 'left-full pl-2')}
        >
          <div
            role="menu"
            style={{ width: convertRemToPx(SUBMENU_WIDTH) }}
            className={'max-h-96 overflow-y-auto ' + MENU_CLASS}
          >
            {submenu.map(renderItem)}
          </div>
        </div>
      )}
    </div>
  )
}

export function Menu({
  items,
  x,
  y,
  anchorTop,
  width,
  title,
  shouldFocusFirst,
  onClose,
}: {
  items: MenuItem[]
  x: number
  y: number
  anchorTop?: number
  width: number
  title?: string
  shouldFocusFirst?: boolean
  onClose: () => void
}) {
  const contentRef = useRef<HTMLDivElement>(null)
  const [openSubmenuLabel, setOpenSubmenuLabel] = useState<string | null>(null)
  const [sheet, setSheet] = useState<{ label: string; submenu: MenuItem[] } | null>(null)
  const [mainClass, setMainClass] = useState<string>()
  const isTouch = window.matchMedia('(pointer: coarse)').matches

  const prevSheetLabel = useRef<string | null>(null)
  useEffect(() => {
    const content = contentRef.current
    if (!content) return

    const panel = content.parentElement
    if (panel) panel.scrollTop = 0

    const rows = [...content.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    const previous = rows.find((row) => prevSheetLabel.current && row.ariaLabel?.startsWith(prevSheetLabel.current))
    if (previous) previous.focus()
    else if (prevSheetLabel.current === null && sheet) panel?.focus()

    prevSheetLabel.current = sheet?.label ?? null
  }, [sheet])

  const goBack = () => {
    setMainClass('fade-in')
    setSheet(null)
  }

  const renderItem = (item: MenuItem) => {
    const onPickDate = item.onPickDate
    if (onPickDate)
      return (
        <PickDateItem
          key={item.label}
          value={item.value}
          onPick={(date) => {
            onPickDate(date)
            onClose()
          }}
        />
      )

    const submenu = item.submenu
    if (submenu)
      return (
        <SubmenuRow
          key={item.label}
          label={item.label}
          name={item.name}
          emoji={item.emoji}
          value={item.value}
          submenu={submenu}
          isTouch={isTouch}
          open={!isTouch && openSubmenuLabel === item.label}
          onOpenChange={(open) =>
            isTouch ? setSheet({ label: item.label, submenu }) : setOpenSubmenuLabel(open ? item.label : null)
          }
          renderItem={renderItem}
        />
      )

    return (
      <MenuOption
        key={item.key ?? item.label}
        emoji={item.emoji}
        label={item.label}
        checked={item.checked}
        isClearable={item.isClearable}
        isDanger={item.isDanger}
        isMuted={item.isMuted}
        onClick={() => {
          item.action?.()
          onClose()
        }}
      />
    )
  }

  return (
    <Popover
      x={x}
      y={y}
      anchorTop={anchorTop}
      width={width}
      title={sheet ? undefined : title}
      shouldFocusFirst={shouldFocusFirst}
      onClose={onClose}
      onEscape={() => (sheet ? goBack() : onClose())}
    >
      <div ref={contentRef}>
        {sheet ? (
          <div key={sheet.label} className="fade-in">
            <div className="sticky -top-1 z-10 -mt-1 flex items-center gap-1 bg-surface pt-1 sheet:-top-4 sheet:-mt-4 sheet:pt-4">
              <button aria-label="Back" onClick={goBack} className={ICON_BUTTON_CLASS + ' size-11'}>
                <Emoji symbol="⬅️" />
              </button>
              <p className="text-lg leading-6 font-semibold">{sheet.label}</p>
            </div>
            {sheet.submenu.map(renderItem)}
          </div>
        ) : (
          <div className={mainClass}>
            {items.map((item) => (
              <Fragment key={item.key ?? item.label}>
                {item.hasDivider && <hr className="mx-3 my-1 border-line" />}
                {renderItem(item)}
              </Fragment>
            ))}
          </div>
        )}
      </div>
    </Popover>
  )
}
