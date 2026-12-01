import { useState } from 'react'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faSun as faSunRegular, faTrashCan } from '@fortawesome/free-regular-svg-icons'
import { faChevronDown, faListUl, faSun, faXmark } from '@fortawesome/free-solid-svg-icons'
import { formatDueDate, isOverdue } from '../dates'
import {
  getDueLabel,
  isCompleted,
  PRIORITIES,
  getPriorityLabel,
  REPEAT_FREQUENCIES,
  getRepeatLabel,
  describeRepeat,
  STAGES,
  getStageLabel,
  type Label,
} from '../labels'
import {
  getDoneTextClass,
  PROPERTY_ROW_CLASS,
  ICON_SLOT_CLASS,
  RENAME_CLASS,
  SAFE_AREA_CLASS,
  STATIC_ROW_CLASS,
  ICON_BUTTON_CLASS,
  TITLE_RENAME_CLASS,
  TRAILING_ICON_CLASS,
  getRowStateClass,
} from '../styles'
import { RowKind, type Step, type Task, type TaskList, type TaskPatch } from '../types'
import { AddInput } from './AddInput'
import type { OpenContextMenu } from './ContextMenu'
import limits from '../shared/limits.json'
import { EditableText } from './EditableText'
import { Picker } from './Picker'
import { SortableRow } from './SortableRow'
import { StageButton } from './StageButton'
import { ignoreRowEvents } from './ignoreRowEvents'
import { useModalFocus } from '../useModalFocus'
import { IconSlot } from './IconSlot'

const REMOVE_BUTTON_CLASS = ICON_BUTTON_CLASS + ' relative ' + TRAILING_ICON_CLASS

const Chevron = () => (
  <span className={'ml-auto flex shrink-0 items-center justify-center ' + TRAILING_ICON_CLASS}>
    <FontAwesomeIcon icon={faChevronDown} />
  </span>
)

const describeDue = (due: string | null) => {
  if (!due) return { text: 'No due date', color: 'text-moss/80' }
  if (isOverdue(due)) return { text: `${formatDueDate(due)}, overdue`, color: 'text-rosehip' }
  return { text: formatDueDate(due), color: 'text-moss' }
}

function DueDateField({ task, onUpdate }: { task: Task; onUpdate: (patch: TaskPatch) => void }) {
  const [draft, setDraft] = useState<string | null>(null)

  const due = draft ?? task.due
  const dueLabel = getDueLabel(due)
  const dueDisplay = describeDue(due)

  return (
    <div className={PROPERTY_ROW_CLASS + ' relative has-focus-visible:outline-2 has-focus-visible:outline-clover'}>
      <span title={due ? dueLabel.text : undefined} className={ICON_SLOT_CLASS + ' ' + dueLabel.color}>
        <FontAwesomeIcon icon={dueLabel.icon} />
      </span>
      <span className={'flex-1 ' + dueDisplay.color}>{dueDisplay.text}</span>
      <input
        type="date"
        aria-label="Due date"
        key={task.id + (task.due ?? '')}
        defaultValue={task.due ?? ''}
        onChange={(event) => setDraft(event.target.validity.badInput ? null : event.target.value)}
        onBlur={(event) => {
          const { value } = event.target
          const isPartial = event.target.validity.badInput
          event.target.value = task.due ?? ''
          setDraft(null)
          if (!isPartial && value !== (task.due ?? '')) onUpdate({ due: value || null })
        }}
        onClick={(event) => event.currentTarget.showPicker()}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
      {task.due && (
        <button onClick={() => onUpdate({ due: null })} aria-label="Clear due date" className={REMOVE_BUTTON_CLASS}>
          <FontAwesomeIcon icon={faXmark} />
        </button>
      )}
    </div>
  )
}

function TodayField({ task, onUpdate }: { task: Task; onUpdate: (patch: TaskPatch) => void }) {
  if (!task.isAddedToToday)
    return (
      <button onClick={() => onUpdate({ isAddedToToday: true })} className={PROPERTY_ROW_CLASS}>
        <IconSlot icon={faSunRegular} color="text-lichen" />
        Add to Today
      </button>
    )

  return (
    <div className={STATIC_ROW_CLASS}>
      <IconSlot icon={faSun} color="text-clover" />
      <span className="flex-1">Added to Today</span>
      <button
        onClick={() => onUpdate({ isAddedToToday: false })}
        aria-label="Remove from Today"
        className={REMOVE_BUTTON_CLASS}
      >
        <FontAwesomeIcon icon={faXmark} />
      </button>
    </div>
  )
}

export default function TaskDetailPane({
  task,
  onClose,
  onDeleteTask,
  onAddStep,
  onToggleStep,
  onDeleteStep,
  onUpdateTask,
  onRenameStep,
  lists,
  isModal,
  selectedStepIds,
  menuTargetIds,
  onSelectStep,
  onContextMenu,
}: {
  task: Task
  onClose: () => void
  onDeleteTask: () => void
  onAddStep: (text: string) => void
  onToggleStep: (step: Step) => void
  onDeleteStep: (id: string) => void
  onUpdateTask: (patch: TaskPatch) => void
  onRenameStep: (id: string, text: string) => void
  lists: TaskList[]
  isModal: boolean
  selectedStepIds: string[]
  menuTargetIds: string[]
  onSelectStep: (id: string, event: React.MouseEvent) => void
  onContextMenu: OpenContextMenu
}) {
  const closeRef = useModalFocus<HTMLButtonElement>(isModal)

  const getListLabel = (id: string): Label => ({
    icon: faListUl,
    color: 'text-lichen',
    text: lists.find((list) => list.id === id)?.name ?? 'No list',
  })

  const stageLabel = getStageLabel(task.stage)
  const priorityLabel = getPriorityLabel(task.priority)
  const listLabel = getListLabel(task.listId ?? '')
  const repeatLabel = getRepeatLabel(task.repeat)

  const renderStepRow = (step: Step) => (
    <SortableRow
      key={step.id}
      id={step.id}
      kind={RowKind.Step}
      tag="li"
      onClick={(event) => onSelectStep(step.id, event)}
      onContextMenu={onContextMenu(RowKind.Step, step.id)}
      isSelected={selectedStepIds.includes(step.id)}
      className={
        'group flex select-none items-start gap-icon rounded-lg px-2 py-2 text-base ' +
        (selectedStepIds.includes(step.id) || menuTargetIds.includes(step.id)
          ? getRowStateClass(true, false)
          : 'hover:bg-moss/5')
      }
    >
      <StageButton stage={step.stage} onToggle={() => onToggleStep(step)} />
      <EditableText
        tag="span"
        text={step.title}
        maxLength={limits.title_max}
        onCommit={(title) => onRenameStep(step.id, title)}
        className={'min-w-0 flex-1 break-words ' + getDoneTextClass(isCompleted(step.stage))}
        inputClassName={RENAME_CLASS + ' min-w-0 flex-1 px-1 text-base'}
      />
      <button
        {...ignoreRowEvents}
        onClick={() => onDeleteStep(step.id)}
        aria-label={`Delete step: ${step.title}`}
        className={`${ICON_BUTTON_CLASS} ${TRAILING_ICON_CLASS} hover:text-rosehip! pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-visible:opacity-100`}
      >
        <FontAwesomeIcon icon={faTrashCan} />
      </button>
    </SortableRow>
  )

  return (
    <>
      <div onClick={onClose} className="fixed inset-0 z-30 hidden bg-moss/20 sm:block xl:hidden" />
      <aside
        role={isModal ? 'dialog' : undefined}
        aria-modal={isModal || undefined}
        aria-label={task.title}
        className={
          'fade-in fixed inset-0 z-30 flex shrink-0 flex-col bg-parchment sm:left-auto sm:w-100 sm:border-l sm:border-fieldstone sm:shadow-md xl:static xl:z-auto xl:shadow-none ' +
          SAFE_AREA_CLASS
        }
      >
        <div className="flex select-none items-start gap-3 px-4 pt-5 pb-3 sm:px-6 lg:pt-9">
          <div className="min-w-0 flex-1">
            <EditableText
              key={task.id}
              tag="h2"
              text={task.title}
              maxLength={limits.title_max}
              onCommit={(title) => onUpdateTask({ title })}
              className="-mx-1.5 w-fit max-w-full rounded-md px-1.5 font-serif text-2xl font-medium break-words text-moss transition hover:bg-moss/5"
              inputClassName={TITLE_RENAME_CLASS + ' text-2xl'}
            />
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            aria-label="Close panel"
            className={ICON_BUTTON_CLASS + ' -mr-1.5 size-8 text-lg text-lichen'}
          >
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>

        <div className="min-w-0 flex-1 overflow-x-clip overflow-y-auto [scrollbar-gutter:stable] px-2 pb-16 sm:px-4">
          <SortableContext items={task.steps} strategy={verticalListSortingStrategy}>
            <ul className="flex w-full flex-col gap-0.5">{task.steps.map(renderStepRow)}</ul>
          </SortableContext>
          <AddInput placeholder="Add a step" maxLength={limits.title_max} onAdd={onAddStep} />
          <hr className="mx-2 my-3 border-fieldstone" />
          <Picker
            name="Stage"
            value={task.stage}
            options={STAGES}
            getLabel={getStageLabel}
            onChange={(stage) => onUpdateTask({ stage })}
          >
            <IconSlot {...stageLabel} />
            {stageLabel.text}
            <Chevron />
          </Picker>
          <TodayField task={task} onUpdate={onUpdateTask} />
          <DueDateField task={task} onUpdate={onUpdateTask} />
          <Picker
            name="Repeat"
            value={task.repeat ?? ''}
            options={REPEAT_FREQUENCIES}
            getLabel={getRepeatLabel}
            shouldShowIcons={false}
            disabled={!task.due}
            onChange={(repeat) => onUpdateTask({ repeat: repeat || null })}
          >
            <IconSlot {...repeatLabel} />
            {describeRepeat(task.repeat)}
            <Chevron />
          </Picker>
          <Picker
            name="Priority"
            value={task.priority}
            options={PRIORITIES}
            getLabel={getPriorityLabel}
            onChange={(priority) => onUpdateTask({ priority })}
          >
            <IconSlot {...priorityLabel} />
            {priorityLabel.text} priority
            <Chevron />
          </Picker>
          {lists.length > 0 && (
            <Picker
              name="List"
              title="Move to list"
              value={task.listId ?? ''}
              options={lists.map((list) => list.id)}
              getLabel={getListLabel}
              shouldShowIcons={false}
              onChange={(listId) => onUpdateTask({ listId })}
            >
              <IconSlot {...listLabel} />
              <span className="min-w-0 truncate">{listLabel.text}</span>
              <Chevron />
            </Picker>
          )}
          <button
            onClick={onDeleteTask}
            className="mt-6 flex h-11 cursor-pointer items-center gap-icon rounded-lg px-2 text-base text-rosehip transition hover:bg-rosehip/5 pointer-fine:h-10"
          >
            <IconSlot icon={faTrashCan} />
            Delete task
          </button>
        </div>
      </aside>
    </>
  )
}
