import { useRef, useState } from 'react'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { TITLE_RENAME_CLASS, ICON_BUTTON_CLASS } from '../styles'
import type { SortField } from '../sort'
import type { Task } from '../types'
import { SMART_LIST_EMOJIS } from '../smartLists'
import { getListLabel } from '../labels'
import { AddInput } from './AddInput'
import limits from '../shared/limits.json'
import { EditableText } from './EditableText'
import type { OpenContextMenu } from './ContextMenu'
import { TaskRow } from './TaskRow'
import { ListMenu } from './ListMenu'
import { Emoji } from './Emoji'
import { Logo } from './Logo'

function TitleEmoji({ listId, listName = '' }: { listId: string; listName?: string }) {
  const listEmoji = listName && getListLabel(listName).emoji
  const emoji = SMART_LIST_EMOJIS[listId] ?? (listName.startsWith(listEmoji) ? '' : listEmoji)

  return (
    emoji && (
      <span aria-hidden className="mr-2.5 text-2xl">
        {emoji}
      </span>
    )
  )
}

const MAIN_CLASS =
  'min-w-0 flex-1 overflow-x-clip overflow-y-auto scrollbar-gutter-stable px-3 pt-3 max-sm:scroll-pb-24 sm:p-5 lg:px-8 lg:py-10'

function Progress({
  tasks,
  selectedCount,
  onClearSelection,
}: {
  tasks: Task[]
  selectedCount: number
  onClearSelection: () => void
}) {
  const doneCount = tasks.filter((task) => task.stage === 'done').length
  const countedTotal = tasks.filter((task) => task.stage !== 'cancelled').length

  return (
    <>
      <span className="text-sm text-muted tabular-nums">
        {doneCount} of {countedTotal} done
      </span>
      {selectedCount > 1 && (
        <span className="flex items-center gap-1 self-center rounded-md bg-highlight pl-2 text-sm">
          {selectedCount} selected
          <button onClick={onClearSelection} aria-label="Clear selection" className={ICON_BUTTON_CLASS}>
            <Emoji symbol="✖️" size="small" />
          </button>
        </span>
      )}
    </>
  )
}

export default function TaskPane({
  selectedListId,
  listName,
  isRenamable,
  isReorderable,
  tasks,
  selectedIds,
  menuTargetIds,
  dragIds,
  sort,
  onAddTask,
  onSort,
  onSelectTask,
  onClearSelection,
  onToggleDone,
  onContextMenu,
  onRenameList,
  onDeleteList,
  onOpenLists,
  inert,
  isWide,
}: {
  selectedListId: string
  listName: string | undefined
  isRenamable: boolean
  isReorderable: boolean
  tasks: Task[]
  selectedIds: string[]
  menuTargetIds: string[]
  dragIds: string[]
  sort: SortField | null
  onAddTask: (text: string) => void
  onSort: (criteria: SortField | null) => void
  onSelectTask: (id: string, event: React.MouseEvent) => void
  onClearSelection: () => void
  onToggleDone: (task: Task) => void
  onContextMenu: OpenContextMenu
  onRenameList: (id: string, text: string) => void
  onDeleteList: (id: string) => void
  onOpenLists: () => void
  inert: boolean
  isWide: boolean
}) {
  const [renameRequest, setRenameRequest] = useState(0)
  const mainRef = useRef<HTMLElement>(null)
  const columnClass = 'mx-auto w-full ' + (isWide ? 'max-w-240' : 'max-w-190')

  return (
    <main ref={mainRef} inert={inert} className={MAIN_CLASS}>
      <div className={'flex min-h-full flex-col gap-3 sm:gap-5 ' + columnClass}>
        <div className="flex items-center gap-1 lg:hidden">
          <button onClick={onOpenLists} aria-label="Open lists" className={ICON_BUTTON_CLASS + ' size-11'}>
            <Emoji symbol="🟰" />
          </button>
          <Logo />
        </div>

        <div className="flex items-center justify-between gap-3 pl-3">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3.5 gap-y-1">
            <div className="flex min-w-0 items-baseline">
              <TitleEmoji listId={selectedListId} listName={listName} />
              <EditableText
                key={selectedListId}
                editRequest={renameRequest}
                tag="h1"
                text={listName ?? ''}
                maxLength={limits.list_name_max}
                isEditable={isRenamable}
                onCommit={(name) => onRenameList(selectedListId, name)}
                className={
                  '-mx-1.5 min-w-0 truncate rounded-md px-1.5 text-3xl font-semibold tracking-tight' +
                  (isRenamable ? ' transition hover:bg-highlight' : '')
                }
                inputClassName={TITLE_RENAME_CLASS + ' text-3xl'}
              />
            </div>
            {tasks.length > 0 && (
              <Progress tasks={tasks} selectedCount={selectedIds.length} onClearSelection={onClearSelection} />
            )}
          </div>

          <div className="flex min-h-11 shrink-0">
            <ListMenu
              listName={listName}
              sort={sort}
              isSortable={tasks.length > 0}
              isRenamable={isRenamable}
              onSort={onSort}
              onRename={() => setRenameRequest((count) => count + 1)}
              onDelete={() => onDeleteList(selectedListId)}
            />
          </div>
        </div>

        <div className="max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:order-last max-sm:mt-auto max-sm:bg-surface max-sm:pb-4">
          <hr className="mx-3 mb-3 border-line sm:hidden" />
          <AddInput
            placeholder="Add a task"
            maxLength={limits.title_max}
            onAdd={(text) => {
              onAddTask(text)
              if (mainRef.current) mainRef.current.scrollTop = 0
            }}
            className="h-12 gap-3 border border-line bg-surface px-2.75 text-base focus-within:border-selected-ink max-sm:h-11 max-sm:not-focus-within:border-transparent"
          />
        </div>

        <SortableContext items={tasks} strategy={verticalListSortingStrategy} disabled={{ droppable: !isReorderable }}>
          {tasks.length > 0 && (
            <ul className="flex flex-col gap-0.5">
              {tasks.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  isSelected={selectedIds.includes(task.id)}
                  isMenuTarget={menuTargetIds.includes(task.id)}
                  isDragged={dragIds.includes(task.id)}
                  onSelect={(event) => onSelectTask(task.id, event)}
                  onToggleDone={() => onToggleDone(task)}
                  onContextMenu={onContextMenu}
                />
              ))}
            </ul>
          )}
        </SortableContext>

        {tasks.length === 0 && <p className="p-3 text-base text-muted">No tasks yet.</p>}
      </div>
    </main>
  )
}
