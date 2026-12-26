import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { SAFE_AREA_CLASS, ICON_BUTTON_CLASS, getSidebarRowClass, SIDEBAR_ROW_SIZE_CLASS } from '../styles'
import { getListLabel, isCompleted } from '../labels'
import { RowKind, type Task, type TaskList } from '../types'
import { ALL_LIST_ID, SMART_LIST_EMOJIS, SMART_LIST_NAMES, TODAY_LIST_ID, filterTasksInList } from '../smartLists'
import { logout } from '../api'
import { TaskCountBadge } from './TaskCountBadge'
import { Emoji } from './Emoji'
import { Logo } from './Logo'
import { AddInput } from './AddInput'
import limits from '../shared/limits.json'
import { SortableRow } from './SortableRow'
import { useModalFocus } from '../useModalFocus'
import type { OpenContextMenu } from './ContextMenu'

const countOpenTasks = (tasks: Task[], listId: string) =>
  filterTasksInList(tasks, listId).filter((task) => !isCompleted(task.stage)).length

export default function ListSidebar({
  lists,
  tasks,
  selectedListId,
  dragOverListId,
  menuTargetIds,
  isDrawerOpen,
  inert,
  onClose,
  onSelectList,
  onCreateList,
  onContextMenu,
}: {
  lists: TaskList[]
  tasks: Task[]
  selectedListId: string
  dragOverListId: string | null
  menuTargetIds: string[]
  isDrawerOpen: boolean
  inert: boolean
  onClose: () => void
  onSelectList: (id: string) => void
  onCreateList: (name: string) => void
  onContextMenu: OpenContextMenu
}) {
  const { setNodeRef: setTodayRef } = useDroppable({ id: TODAY_LIST_ID })
  const closeRef = useModalFocus<HTMLButtonElement>(isDrawerOpen)

  return (
    <>
      {isDrawerOpen && <div onClick={onClose} className="fixed inset-0 z-40 bg-scrim lg:hidden" />}
      <div
        inert={inert}
        role={isDrawerOpen ? 'dialog' : undefined}
        aria-modal={isDrawerOpen || undefined}
        aria-label="Lists"
        className={
          'fixed inset-y-0 left-0 z-40 w-full shrink-0 flex-col bg-sidebar sm:w-72 sm:border-r sm:border-line lg:static lg:flex lg:z-auto lg:w-60 lg:border-r-0 ' +
          SAFE_AREA_CLASS +
          (isDrawerOpen ? ' flex fade-in [--fade-in-from:-12px]' : ' hidden')
        }
      >
        <div className="flex min-h-11 items-center justify-between pt-4 pr-4 pb-5 pl-7 lg:min-h-0 lg:pt-7 lg:pb-7">
          <Logo />
          <button
            ref={closeRef}
            onClick={onClose}
            aria-label="Close lists"
            className={ICON_BUTTON_CLASS + ' size-11 lg:hidden'}
          >
            <Emoji symbol="✖️" />
          </button>
        </div>
        <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-x-clip overflow-y-auto px-4 pb-4 scrollbar-thin scrollbar-thumb-edge scrollbar-track-transparent">
          <button
            ref={setTodayRef}
            onClick={() => onSelectList(TODAY_LIST_ID)}
            className={
              getSidebarRowClass(selectedListId === TODAY_LIST_ID, dragOverListId === TODAY_LIST_ID) +
              ' -outline-offset-2'
            }
          >
            <span className="flex items-center gap-2.5">
              <Emoji symbol={SMART_LIST_EMOJIS[TODAY_LIST_ID]} size="small" />
              {SMART_LIST_NAMES[TODAY_LIST_ID]}
            </span>
            <TaskCountBadge
              count={countOpenTasks(tasks, TODAY_LIST_ID)}
              isSelected={selectedListId === TODAY_LIST_ID}
            />
          </button>
          <button
            onClick={() => onSelectList(ALL_LIST_ID)}
            className={getSidebarRowClass(selectedListId === ALL_LIST_ID, false) + ' -outline-offset-2'}
          >
            <span className="flex items-center gap-2.5">
              <Emoji symbol={SMART_LIST_EMOJIS[ALL_LIST_ID]} size="small" />
              {SMART_LIST_NAMES[ALL_LIST_ID]}
            </span>
            <TaskCountBadge count={countOpenTasks(tasks, ALL_LIST_ID)} isSelected={selectedListId === ALL_LIST_ID} />
          </button>
          <hr className="h-5 shrink-0 border-0" />
          <SortableContext items={lists} strategy={verticalListSortingStrategy}>
            {lists.map((list) => (
              <SortableRow
                key={list.id}
                id={list.id}
                kind={RowKind.List}
                tag="div"
                onClick={() => onSelectList(list.id)}
                onContextMenu={onContextMenu(RowKind.List, list.id)}
                className={getSidebarRowClass(
                  list.id === selectedListId,
                  list.id === dragOverListId,
                  menuTargetIds.includes(list.id),
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Emoji symbol={getListLabel(list.name).emoji} size="small" />
                  <span data-title className="line-clamp-1 min-w-0 break-words">
                    {getListLabel(list.name).text}
                  </span>
                </span>
                <TaskCountBadge count={countOpenTasks(tasks, list.id)} isSelected={list.id === selectedListId} />
              </SortableRow>
            ))}
          </SortableContext>

          <AddInput
            placeholder="Add a list"
            maxLength={limits.list_name_max}
            onAdd={onCreateList}
            emojiSize="small"
            className={
              SIDEBAR_ROW_SIZE_CLASS + 'focus-within:bg-highlight focus-within:ring-1 focus-within:ring-selected-ink'
            }
          />
        </nav>
        <div className="mx-7 flex flex-col border-t border-line pt-3 pb-4">
          <button
            onClick={() => void logout()}
            className="touch-hit flex h-11 cursor-pointer items-center gap-2.5 rounded-md text-md text-danger -mx-3 px-3 transition hover:bg-highlight"
          >
            <Emoji symbol="🚪" size="small" />
            Log out
          </button>
        </div>
      </div>
    </>
  )
}
