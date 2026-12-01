import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faEllipsis, faListCheck, faSun } from '@fortawesome/free-solid-svg-icons'
import { formatDueDate, isOverdue } from '../dates'
import { getDueLabel, isCompleted, getPriorityLabel, getRepeatLabel, describeRepeat } from '../labels'
import { ICON_BUTTON_CLASS, META_TEXT_CLASS, getDoneTextClass, getRowStateClass } from '../styles'
import { RowKind, type Task } from '../types'
import { CONTEXT_MENU_WIDTH, type OpenContextMenu } from './ContextMenu'
import { ignoreRowEvents } from './ignoreRowEvents'
import { convertRemToPx } from './Popover'
import { SortableRow } from './SortableRow'
import { StageButton } from './StageButton'

const renderMetaItems = (task: Task) => {
  const items = []

  if (task.isAddedToToday)
    items.push(
      <span key="today" title="In Today" className="flex items-center gap-icon">
        <FontAwesomeIcon icon={faSun} className="text-clover" />
        Today
      </span>,
    )

  if (task.due) {
    const dueLabel = getDueLabel(task.due)
    items.push(
      <span key="due" className={'flex items-center gap-icon' + (isOverdue(task.due) ? ' text-rosehip' : '')}>
        <span title={dueLabel.text} className="flex">
          <FontAwesomeIcon icon={dueLabel.icon} className={dueLabel.color} />
        </span>
        {formatDueDate(task.due)}
        {task.repeat && (
          <span title={describeRepeat(task.repeat)} className="flex">
            <FontAwesomeIcon icon={getRepeatLabel(task.repeat).icon} className="text-lichen" />
          </span>
        )}
      </span>,
    )
  }

  if (task.priority !== 'medium') {
    const priorityLabel = getPriorityLabel(task.priority)
    items.push(
      <span key="priority" title={`${priorityLabel.text} priority`} className="flex items-center gap-icon">
        <FontAwesomeIcon icon={priorityLabel.icon} className={priorityLabel.color} />
        {priorityLabel.text}
      </span>,
    )
  }

  if (task.steps.length > 0)
    items.push(
      <span key="steps" className="flex items-center gap-icon">
        <FontAwesomeIcon icon={faListCheck} className="text-lichen" />
        {task.steps.filter((step) => step.stage === 'done').length}/
        {task.steps.filter((step) => step.stage !== 'cancelled').length}
      </span>,
    )

  return items
}

const getActionsOpacity = (isMenuTarget: boolean, isSelected: boolean) => {
  if (isMenuTarget) return 'opacity-100'
  return isSelected ? 'opacity-40' : 'opacity-0'
}

export function TaskRow({
  task,
  isSelected,
  isMenuTarget,
  isDragged,
  onSelect,
  onToggleDone,
  onContextMenu,
}: {
  task: Task
  isSelected: boolean
  isMenuTarget: boolean
  isDragged: boolean
  onSelect: (event: React.MouseEvent) => void
  onToggleDone: () => void
  onContextMenu: OpenContextMenu
}) {
  const meta = renderMetaItems(task)

  return (
    <SortableRow
      id={task.id}
      kind={RowKind.Task}
      tag="li"
      onClick={onSelect}
      onContextMenu={onContextMenu(RowKind.Task, task.id)}
      isDragged={isDragged}
      isSelected={isSelected}
      className={
        'group relative flex cursor-pointer select-none items-start gap-icon rounded-lg py-2.5 pr-2 pl-2 transition motion-reduce:transition-none pointer-fine:pr-10 ' +
        getRowStateClass(isSelected, isMenuTarget)
      }
    >
      <StageButton stage={task.stage} onToggle={onToggleDone} className="text-lg" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className={'max-w-2xl text-base break-words ' + getDoneTextClass(isCompleted(task.stage))}>
          {task.title}
        </span>
        {meta.length > 0 && (
          <p className={'mt-0.5 flex flex-wrap items-center gap-x-3.5 gap-y-0.5 ' + META_TEXT_CLASS}>{meta}</p>
        )}
      </div>
      <button
        {...ignoreRowEvents}
        aria-label="Task actions"
        aria-haspopup="menu"
        onClick={(event) => {
          event.stopPropagation()
          const buttonRect = event.currentTarget.getBoundingClientRect()
          const rowRect = event.currentTarget.parentElement?.getBoundingClientRect() ?? buttonRect
          onContextMenu(
            RowKind.Task,
            task.id,
          )({
            clientX: buttonRect.right - convertRemToPx(CONTEXT_MENU_WIDTH),
            clientY: rowRect.bottom + 4,
            anchorTop: rowRect.top - 4,
          })
        }}
        className={
          ICON_BUTTON_CLASS +
          ' absolute top-2 right-1.5 size-8 text-lichen group-hover:opacity-100 focus-visible:opacity-100 group-focus-visible:opacity-100 pointer-coarse:hidden ' +
          getActionsOpacity(isMenuTarget, isSelected)
        }
      >
        <FontAwesomeIcon icon={faEllipsis} />
      </button>
    </SortableRow>
  )
}
