import { useState } from 'react'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { formatDueDate, isOverdue } from '../dates'
import {
  getDueLabel,
  isCompleted,
  PRIORITIES,
  getPriorityLabel,
  REPEAT_FREQUENCIES,
  getRepeatLabel,
  STAGES,
  getStageLabel,
  type Label,
} from '../labels'
import {
  getDoneTextClass,
  PROPERTY_ROW_CLASS,
  RENAME_CLASS,
  SAFE_AREA_CLASS,
  STATIC_ROW_CLASS,
  ICON_BUTTON_CLASS,
  REMOVE_BUTTON_CLASS,
  TITLE_RENAME_CLASS,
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
import { Emoji } from './Emoji'

const describeDue = (due: string | null) => {
  if (!due) return { text: 'Due date', color: 'text-muted' }
  return { text: formatDueDate(due), color: isOverdue(due) ? 'text-danger' : 'text-ink' }
}

function DueDateField({ task, onUpdate }: { task: Task; onUpdate: (patch: TaskPatch) => void }) {
  const [draft, setDraft] = useState<string | null>(null)

  const due = draft ?? task.due
  const dueDisplay = describeDue(due)

  return (
    <div
      className={
        PROPERTY_ROW_CLASS + ' group relative has-focus-visible:outline-2 has-focus-visible:outline-selected-ink'
      }
    >
      <Emoji symbol="🗓️" size="large" label={due ? getDueLabel(due) : undefined} />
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
        className="absolute inset-0 cursor-pointer text-base opacity-0"
      />
      {task.due && (
        <button onClick={() => onUpdate({ due: null })} aria-label="Clear due date" className={REMOVE_BUTTON_CLASS}>
          <Emoji symbol="✖️" size="small" />
        </button>
      )}
    </div>
  )
}

function TodayField({ task, onUpdate }: { task: Task; onUpdate: (patch: TaskPatch) => void }) {
  if (!task.isAddedToToday)
    return (
      <button onClick={() => onUpdate({ isAddedToToday: true })} className={PROPERTY_ROW_CLASS}>
        <Emoji symbol="☀️" size="large" />
        <span className="text-muted">Add to Today</span>
      </button>
    )

  return (
    <div className={STATIC_ROW_CLASS + ' group'}>
      <Emoji symbol="☀️" size="large" />
      <span className="flex-1">Added to Today</span>
      <button
        onClick={() => onUpdate({ isAddedToToday: false })}
        aria-label="Remove from Today"
        className={REMOVE_BUTTON_CLASS}
      >
        <Emoji symbol="✖️" size="small" />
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
    emoji: '🟰',
    text: lists.find((list) => list.id === id)?.name ?? 'No list',
  })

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
        'group flex min-h-11 select-none items-center gap-3 rounded-md px-2 py-2 text-md ' +
        (selectedStepIds.includes(step.id) || menuTargetIds.includes(step.id)
          ? getRowStateClass(true, false)
          : 'hover:bg-highlight')
      }
    >
      <StageButton stage={step.stage} onToggle={() => onToggleStep(step)} />
      <EditableText
        tag="span"
        text={step.title}
        maxLength={limits.title_max}
        onCommit={(title) => onRenameStep(step.id, title)}
        className={'min-w-0 flex-1 break-words ' + getDoneTextClass(isCompleted(step.stage))}
        inputClassName={RENAME_CLASS + ' min-w-0 flex-1 px-1 text-base pointer-fine:text-md'}
      />
      <button
        {...ignoreRowEvents}
        onClick={() => onDeleteStep(step.id)}
        aria-label={`Delete step: ${step.title}`}
        className={REMOVE_BUTTON_CLASS}
      >
        <Emoji symbol="🗑️" size="small" />
      </button>
    </SortableRow>
  )

  return (
    <>
      <div onClick={onClose} className="fixed inset-0 z-30 hidden bg-scrim sm:block xl:hidden" />
      <aside
        role={isModal ? 'dialog' : undefined}
        aria-modal={isModal || undefined}
        aria-label={task.title}
        className={
          'fade-in fixed inset-0 z-30 flex shrink-0 flex-col bg-surface sm:left-auto sm:w-100 sm:border-l sm:border-line xl:static xl:z-auto xl:w-90 ' +
          SAFE_AREA_CLASS
        }
      >
        <div className="flex select-none items-start justify-between gap-3 px-6 pt-5 pb-5 xl:px-7 xl:pt-9">
          <div className="min-w-0 flex-1 pt-2">
            <EditableText
              key={task.id}
              tag="h2"
              text={task.title}
              maxLength={limits.title_max}
              onCommit={(title) => onUpdateTask({ title })}
              className="-mx-1.5 w-fit max-w-full rounded-md px-1.5 text-xl font-semibold tracking-tight break-words transition hover:bg-highlight"
              inputClassName={TITLE_RENAME_CLASS + ' text-xl'}
            />
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            aria-label="Close panel"
            className={ICON_BUTTON_CLASS + ' -mr-3 size-11'}
          >
            <Emoji symbol="✖️" />
          </button>
        </div>

        <div className="min-h-0 min-w-0 flex-1 overflow-x-clip overflow-y-auto px-4 pb-5 scrollbar-thin scrollbar-thumb-edge scrollbar-track-transparent xl:px-5">
          <SortableContext items={task.steps} strategy={verticalListSortingStrategy}>
            <ul className="flex w-full flex-col gap-0.5">{task.steps.map(renderStepRow)}</ul>
          </SortableContext>
          <AddInput
            placeholder="Add a step"
            maxLength={limits.title_max}
            onAdd={onAddStep}
            className="h-11 gap-3 px-2 text-md focus-within:bg-highlight focus-within:ring-1 focus-within:ring-selected-ink"
          />
          <hr className="mx-2 mt-5 mb-4 border-line" />
          <Picker
            name="Stage"
            value={task.stage}
            options={STAGES}
            getLabel={getStageLabel}
            onChange={(stage) => onUpdateTask({ stage })}
          >
            {getStageLabel(task.stage).text}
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
            {task.repeat ? getRepeatLabel(task.repeat).text : <span className="text-muted">Repeat</span>}
          </Picker>
          <Picker
            name="Priority"
            value={task.priority}
            options={PRIORITIES}
            getLabel={getPriorityLabel}
            onChange={(priority) => onUpdateTask({ priority })}
          >
            {getPriorityLabel(task.priority).text}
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
              <span className="min-w-0 truncate">{getListLabel(task.listId ?? '').text}</span>
            </Picker>
          )}
        </div>

        <div className="mx-6 flex flex-col border-t border-line pt-3 pb-4 xl:mx-7">
          <button
            onClick={onDeleteTask}
            className="flex h-11 cursor-pointer items-center gap-3 rounded-md text-md text-danger -mx-2 px-2 transition hover:bg-highlight"
          >
            <Emoji symbol="🗑️" size="large" />
            Delete task
          </button>
        </div>
      </aside>
    </>
  )
}
