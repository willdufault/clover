import { useState } from 'react'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { formatDueDate, isOverdue } from '../dates'
import {
  getDueLabel,
  isCompleted,
  CHOOSABLE_PRIORITIES,
  DEFAULT_PRIORITY,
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
import { getAnchor, getPickerWidth, Picker, PickerRow, type PickerAnchor } from './Picker'
import { Menu } from './Menu'
import { buildDueItems } from './buildDueItems'
import { SortableRow } from './SortableRow'
import { StageButton } from './StageButton'
import { ignoreRowEvents } from './ignoreRowEvents'
import { useModalFocus } from '../useModalFocus'
import { Emoji } from './Emoji'

function DueDateField({ task, onUpdate }: { task: Task; onUpdate: (patch: TaskPatch) => void }) {
  const [anchor, setAnchor] = useState<PickerAnchor | null>(null)
  const dueText = task.due && formatDueDate(task.due)
  const isLate = !!task.due && isOverdue(task.due)

  return (
    <>
      <PickerRow
        label={dueText ? `Due date: ${dueText}${isLate ? ', overdue' : ''}` : 'Due date'}
        emoji="🗓️"
        emojiLabel={task.due ? getDueLabel(task.due) : undefined}
        isOpen={!!anchor}
        onClick={(event) => setAnchor(getAnchor(event))}
      >
        {dueText ? (
          <span className={isLate ? 'text-danger' : ''}>{dueText}</span>
        ) : (
          <span className="text-muted">Due date</span>
        )}
      </PickerRow>
      {anchor && (
        <Menu
          items={buildDueItems(task.due, onUpdate)}
          x={anchor.rect.left}
          y={anchor.rect.bottom + 4}
          anchorTop={anchor.rect.top - 4}
          width={getPickerWidth(anchor)}
          title="Set due date"
          shouldFocusFirst={anchor.isKeyboard}
          onClose={() => setAnchor(null)}
        />
      )}
    </>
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
    emoji: '📋',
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
        getRowStateClass(selectedStepIds.includes(step.id) || menuTargetIds.includes(step.id))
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
            clearedValue=""
            options={REPEAT_FREQUENCIES}
            getLabel={getRepeatLabel}
            shouldShowIcons={false}
            disabled={!task.due}
            onChange={(repeat) => onUpdateTask({ repeat: repeat || null })}
          >
            {getRepeatLabel(task.repeat).text}
          </Picker>
          <Picker
            name="Priority"
            value={task.priority}
            clearedValue={DEFAULT_PRIORITY}
            options={CHOOSABLE_PRIORITIES}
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
              {getListLabel(task.listId ?? '').text}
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
