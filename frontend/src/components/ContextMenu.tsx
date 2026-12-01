import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faSun as faSunRegular, faTrashCan } from '@fortawesome/free-regular-svg-icons'
import { faArrowLeft, faChevronRight, faListUl, faSun } from '@fortawesome/free-solid-svg-icons'
import { formatDueDate, getNextMonday, getToday, getTomorrow } from '../dates'
import {
  getDueLabel,
  PRIORITIES,
  getPriorityLabel,
  REPEAT_FREQUENCIES,
  getRepeatLabel,
  STAGES,
  getStageLabel,
} from '../labels'
import { DISABLED_CLASS, MENU_CLASS, MENU_ITEM_CLASS, ICON_BUTTON_CLASS } from '../styles'
import { RowKind, type TaskList, type TaskPatch } from '../types'
import { clampToViewport, Popover, convertRemToPx } from './Popover'
import { IconSlot } from './IconSlot'
import { MenuOption, type MenuIcon } from './MenuOption'

export const CONTEXT_MENU_WIDTH = 16

type MenuItem = {
  key?: string
  label: string
  icon?: MenuIcon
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
  icon,
  value,
  submenu,
  disabled,
  isTouch,
  open,
  onOpenChange,
  renderItem,
}: {
  label: string
  icon?: MenuIcon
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
    setShouldOpenLeft(row.getBoundingClientRect().right + convertRemToPx(CONTEXT_MENU_WIDTH) + 18 > window.innerWidth)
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
        {icon && <IconSlot icon={icon.icon} color={icon.color} />}
        <span className="flex-1 whitespace-nowrap">{label}</span>
        {value}
        <FontAwesomeIcon icon={faChevronRight} className="text-xs text-lichen" />
      </button>
      {open && (
        <div
          ref={panelRef}
          style={{ top: topOffset }}
          className={'absolute top-0 ' + (shouldOpenLeft ? 'right-full pr-2' : 'left-full pl-2')}
        >
          <div
            role="menu"
            style={{ width: convertRemToPx(CONTEXT_MENU_WIDTH) }}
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
          icon: { icon: faListUl, color: 'text-lichen' },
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
  icon: getStageLabel(current ?? 'open'),
  submenu: STAGES.map((stage) => ({
    label: getStageLabel(stage).text,
    icon: getStageLabel(stage),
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
          icon: { icon: faSun, color: 'text-clover' },
          action: () => onUpdateTasks({ isAddedToToday: false }),
        }
      : {
          label: 'Add to Today',
          icon: { icon: faSunRegular, color: 'text-lichen' },
          action: () => onUpdateTasks({ isAddedToToday: true }),
        },
    {
      label: 'Set due date',
      icon: getDueLabel(menu.due ?? null),
      value: menu.due && <span className="truncate text-sm text-moss/80">{formatDueDate(menu.due)}</span>,
      submenu: buildDueItems(menu, onUpdateTasks),
    },
    {
      label: 'Set repeat',
      icon: getRepeatLabel(menu.repeat ?? null),
      disabled: !menu.hasAllDue,
      submenu: REPEAT_FREQUENCIES.map((repeat) => ({
        label: getRepeatLabel(repeat).text,
        checked: repeat === (menu.repeat ?? ''),
        action: () => onUpdateTasks({ repeat: repeat || null }),
      })),
    },
    {
      label: 'Set priority',
      icon: getPriorityLabel(menu.priority ?? 'medium'),
      submenu: PRIORITIES.map((priority) => ({
        label: getPriorityLabel(priority).text,
        icon: getPriorityLabel(priority),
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
          icon={item.icon}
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
        icon={item.icon}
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
            <div className="sticky -top-1 z-10 mx-2 mb-1 flex items-center border-b border-fieldstone bg-parchment py-1 sheet:top-0">
              <button aria-label="Back" onClick={goBack} className={ICON_BUTTON_CLASS + ' -ml-1 text-lichen'}>
                <FontAwesomeIcon icon={faArrowLeft} />
              </button>
              <p className="ml-[calc(var(--spacing-icon)-0.25rem)] font-serif text-lg font-medium text-moss">
                {sheet.label}
              </p>
            </div>
            {sheet.submenu.map(renderItem)}
          </div>
        ) : (
          <div className={mainClass}>
            {kindItems.map(renderItem)}
            {kindItems.length > 0 && <hr className="mx-2 my-1 border-fieldstone" />}
            <MenuOption
              icon={{ icon: faTrashCan }}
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
