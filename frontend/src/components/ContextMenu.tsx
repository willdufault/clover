import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { formatDueDate, getNextMonday, getToday, getTomorrow } from '../dates'
import { PRIORITIES, getPriorityLabel, REPEAT_FREQUENCIES, getRepeatLabel, STAGES, getStageLabel } from '../labels'
import { DISABLED_CLASS, MENU_CLASS, MENU_ITEM_CLASS, ICON_BUTTON_CLASS } from '../styles'
import { RowKind, type TaskList, type TaskPatch } from '../types'
import { clampToViewport, Popover, convertRemToPx } from './Popover'
import { Emoji } from './Emoji'
import { MenuOption } from './MenuOption'

export const CONTEXT_MENU_WIDTH = 16

const SUBMENU_WIDTH = 12.5

type MenuItem = {
  key?: string
  label: string
  emoji?: string
  action?: () => void
  checked?: boolean
  isDatePicker?: boolean
  disabled?: boolean
  value?: React.ReactNode
  submenu?: MenuItem[]
}

function PickDateItem({ onPick }: { onPick: (date: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <div className="relative">
      <button role="menuitem" onClick={() => inputRef.current?.showPicker()} className={MENU_ITEM_CLASS}>
        Pick a date…
      </button>
      <input
        ref={inputRef}
        type="date"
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
  emoji,
  value,
  submenu,
  disabled,
  isTouch,
  open,
  onOpenChange,
  renderItem,
}: {
  label: string
  emoji?: string
  value?: React.ReactNode
  disabled?: boolean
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
      onPointerEnter={(event) =>
        !disabled && !isTouch && event.pointerType === 'mouse' && openPanel(event.currentTarget)
      }
      onPointerLeave={(event) => !isTouch && event.pointerType === 'mouse' && onOpenChange(false)}
    >
      <button
        role="menuitem"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={(event) => (open ? onOpenChange(false) : openPanel(event.currentTarget))}
        className={MENU_ITEM_CLASS + DISABLED_CLASS}
      >
        {emoji && <Emoji symbol={emoji} />}
        <span className="flex-1 whitespace-nowrap">{label}</span>
        {value}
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

const buildMoveItems = (lists: TaskList[], onUpdate: (patch: TaskPatch) => void): MenuItem[] =>
  lists.length
    ? [
        {
          label: 'Move to list',
          emoji: '🟰',
          submenu: lists.map((list) => ({
            key: list.id,
            label: list.name,
            action: () => onUpdate({ listId: list.id }),
          })),
        },
      ]
    : []

const buildDueItems = (menu: ContextMenuState, onUpdate: (patch: TaskPatch) => void): MenuItem[] => {
  const presets: [string, string][] = [
    ['Today', getToday()],
    ['Tomorrow', getTomorrow()],
    ['Next week', getNextMonday()],
  ]

  const custom = menu.due && !presets.some(([, due]) => due === menu.due) ? [menu.due] : []
  return [
    ...presets.map(([label, due]) => ({ label, checked: due === menu.due, action: () => onUpdate({ due }) })),
    ...custom.map((due) => ({ label: formatDueDate(due), checked: true })),
    { label: 'Pick a date…', isDatePicker: true },
    ...(menu.hasAnyDue ? [{ label: 'Remove due date', action: () => onUpdate({ due: null }) }] : []),
  ]
}

export type ContextMenuState = {
  x: number
  y: number
  anchorTop?: number
  kind: RowKind
  ids: string[]
  title?: string
  moveTargets: TaskList[]
  hasAnyDue: boolean
  hasAllDue: boolean
  isAllInToday: boolean
  stage?: string
  priority?: string
  due?: string | null
  repeat?: string | null
}

export type MenuAnchor = { clientX: number; clientY: number; anchorTop?: number }

export type OpenContextMenu = (kind: RowKind, id: string) => (event: MenuAnchor) => void

const buildStageItem = (current: string | undefined, onSet: (stage: string) => void): MenuItem => ({
  label: 'Set stage',
  emoji: getStageLabel(current ?? 'open').emoji,
  submenu: STAGES.map((stage) => ({
    label: getStageLabel(stage).text,
    emoji: getStageLabel(stage).emoji,
    checked: stage === current,
    action: () => onSet(stage),
  })),
})

export default function ContextMenu({
  menu,
  onClose,
  onDelete,
  onUpdateTasks,
  onSetStepsStage,
}: {
  menu: ContextMenuState
  onClose: () => void
  onDelete: () => void
  onUpdateTasks: (patch: TaskPatch) => void
  onSetStepsStage: (stage: string) => void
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

    const items = [...content.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    const previous = items.find((item) => prevSheetLabel.current && item.ariaLabel === prevSheetLabel.current)
    if (previous) previous.focus()
    else if (prevSheetLabel.current === null && sheet) panel?.focus()

    prevSheetLabel.current = sheet?.label ?? null
  }, [sheet])

  const goBack = () => {
    setMainClass('fade-in')
    setSheet(null)
  }

  const taskItems: MenuItem[] = [
    buildStageItem(menu.stage, (stage) => onUpdateTasks({ stage })),
    menu.isAllInToday
      ? {
          label: 'Remove from Today',
          emoji: '☀️',
          action: () => onUpdateTasks({ isAddedToToday: false }),
        }
      : {
          label: 'Add to Today',
          emoji: '☀️',
          action: () => onUpdateTasks({ isAddedToToday: true }),
        },
    {
      label: 'Set due date',
      emoji: '🗓️',
      value: menu.due && <span className="truncate text-[0.8125rem] text-muted">{formatDueDate(menu.due)}</span>,
      submenu: buildDueItems(menu, onUpdateTasks),
    },
    {
      label: 'Set repeat',
      emoji: getRepeatLabel(menu.repeat ?? null).emoji,
      disabled: !menu.hasAllDue,
      submenu: REPEAT_FREQUENCIES.map((repeat) => ({
        label: getRepeatLabel(repeat).text,
        checked: repeat === (menu.repeat ?? ''),
        action: () => onUpdateTasks({ repeat: repeat || null }),
      })),
    },
    {
      label: 'Set priority',
      emoji: getPriorityLabel(menu.priority ?? 'medium').emoji,
      submenu: PRIORITIES.map((priority) => ({
        label: getPriorityLabel(priority).text,
        emoji: getPriorityLabel(priority).emoji,
        checked: priority === menu.priority,
        action: () => onUpdateTasks({ priority }),
      })),
    },
    ...buildMoveItems(menu.moveTargets, onUpdateTasks),
  ]

  const stepItems: MenuItem[] = [buildStageItem(menu.stage, onSetStepsStage)]

  const kindItems = { [RowKind.List]: [], [RowKind.Task]: taskItems, [RowKind.Step]: stepItems }[menu.kind]

  const renderItem = (item: MenuItem) => {
    if (item.isDatePicker)
      return (
        <PickDateItem
          key={item.label}
          onPick={(due) => {
            onUpdateTasks({ due })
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
          emoji={item.emoji}
          value={item.value}
          submenu={submenu}
          disabled={item.disabled}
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
        onClick={() => {
          item.action?.()
          onClose()
        }}
      />
    )
  }

  return (
    <Popover
      x={menu.x}
      y={menu.y}
      anchorTop={menu.anchorTop}
      width={convertRemToPx(CONTEXT_MENU_WIDTH)}
      title={sheet ? undefined : menu.title}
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
              <p className="text-[1.0625rem] leading-6 font-semibold">{sheet.label}</p>
            </div>
            {sheet.submenu.map(renderItem)}
          </div>
        ) : (
          <div className={mainClass}>
            {kindItems.map(renderItem)}
            {kindItems.length > 0 && <hr className="mx-3 my-1 border-line" />}
            <MenuOption
              emoji="🗑️"
              label="Delete"
              isDanger
              onClick={() => {
                onDelete()
                onClose()
              }}
            />
          </div>
        )}
      </div>
    </Popover>
  )
}
