import { Fragment } from 'react'
import { formatDueDate, isOverdue } from '../dates'
import { getDueLabel, isCompleted, getPriorityLabel, getRepeatLabel, describeRepeat } from '../labels'
import { ICON_BUTTON_CLASS, getDoneTextClass, getRowStateClass } from '../styles'
import { RowKind, type Task } from '../types'
import { CONTEXT_MENU_WIDTH, type OpenContextMenu } from './ContextMenu'
import { ignoreRowEvents } from './ignoreRowEvents'
import { convertRemToPx } from './Popover'
import { SortableRow } from './SortableRow'
import { StageButton } from './StageButton'
import { Emoji } from './Emoji'

const renderMetaItems = (task: Task) => {
  const items = []

  if (task.steps.length > 0)
    items.push(
      <span key="steps" className="text-[0.8125rem] tabular-nums">
        {task.steps.filter((step) => step.stage === 'done').length}/
        {task.steps.filter((step) => step.stage !== 'cancelled').length}
      </span>,
    )

  if (task.isAddedToToday) items.push(<Emoji key="today" symbol="☀️" size="small" label="In Today" />)

  if (task.priority !== 'medium') {
    const priorityLabel = getPriorityLabel(task.priority)
    items.push(
      <Emoji key="priority" symbol={priorityLabel.emoji} size="small" label={`${priorityLabel.text} priority`} />,
    )
  }

  if (task.due) {
    const dueText = getDueLabel(task.due)
    items.push(
      <span key="due" title={dueText} className="flex items-center gap-1.5">
        <Emoji
          symbol={task.repeat ? getRepeatLabel(task.repeat).emoji : '🗓️'}
          size="small"
          label={task.repeat ? describeRepeat(task.repeat) : dueText}
        />
        <span className={isOverdue(task.due) ? 'text-danger' : ''}>{formatDueDate(task.due)}</span>
      </span>,
    )
  }

  return items
}

const getActionsOpacity = (isMenuTarget: boolean) => (isMenuTarget ? 'opacity-100' : 'opacity-0')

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
        'group relative flex min-h-12 cursor-pointer select-none items-start gap-3 rounded-md p-3 transition motion-reduce:transition-none sm:items-center pointer-fine:pr-11 ' +
        getRowStateClass(isSelected, isMenuTarget)
      }
    >
      <StageButton stage={task.stage} onToggle={onToggleDone} />
      <div className="flex min-w-0 flex-1 flex-col gap-[0.4375rem] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4 sm:gap-y-1.5">
        <span
          className={'min-w-0 text-base leading-[1.375rem] break-words ' + getDoneTextClass(isCompleted(task.stage))}
        >
          {task.title}
        </span>
        {meta.length > 0 && (
          <p className="flex flex-wrap items-center gap-2 text-sm leading-6 text-muted sm:ml-auto">
            {meta.map((item, index) => (
              <Fragment key={item.key}>
                {index > 0 && (
                  <span aria-hidden className="text-[0.8125rem]">
                    •
                  </span>
                )}
                {item}
              </Fragment>
            ))}
          </p>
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
          ' absolute top-2 right-1.5 size-8 group-hover:opacity-100 focus-visible:opacity-100 group-focus-visible:opacity-100 pointer-coarse:hidden ' +
          getActionsOpacity(isMenuTarget)
        }
      >
        <Emoji symbol="⚙️" />
      </button>
    </SortableRow>
  )
}
