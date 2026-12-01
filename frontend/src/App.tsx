import { useEffect, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  getClientRect,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
  type Over,
} from '@dnd-kit/core'
import { getEventCoordinates } from '@dnd-kit/utilities'
import { requestApi } from './api'
import { getToday } from './dates'
import { applyDrop, filterIdsToMove, buildMovePatches, buildOrderPatches } from './drop'
import { hasModifier, getNextSelection } from './selection'
import { sortByOrder, getNextOrder, sortTasks, type SortField } from './sort'
import { RowKind, type Changes, type RemovedIds, type Step, type Task, type TaskList, type TaskPatch } from './types'
import { ALL_LIST_ID, SMART_LIST_NAMES, findNeighborListId, TODAY_LIST_ID, filterTasksInList } from './smartLists'
import ContextMenu, { type ContextMenuState, type OpenContextMenu } from './components/ContextMenu'
import TaskDetailPane from './components/TaskDetailPane'
import ListSidebar from './components/ListSidebar'
import TaskPane from './components/TaskPane'
import { DropAfterContext } from './components/SortableRow'
import { ICON_BUTTON_CLASS, SAFE_AREA_CLASS, getRowStateClass } from './styles'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faXmark } from '@fortawesome/free-solid-svg-icons'
import { useOverlays } from './useOverlays'

type DragInfo = { kind: RowKind; clone: React.ReactNode }

const lastRects = new WeakMap<HTMLElement, ReturnType<typeof getClientRect>>()
const measureDraggable = (node: HTMLElement) => {
  if (node.offsetParent) lastRects.set(node, getClientRect(node))
  return lastRects.get(node) ?? getClientRect(node)
}

const isDropAfter = ({ activatorEvent, delta, over }: DragMoveEvent) => {
  const start = getEventCoordinates(activatorEvent)
  return !!over && !!start && start.y + delta.y > over.rect.top + over.rect.height / 2
}

const getClickModifiers = (event: React.MouseEvent) => ({
  isToggle: event.ctrlKey || event.metaKey,
  isRange: event.shiftKey,
})

const findSoleTask = (tasks: Task[], ids: string[]) =>
  ids.length === 1 ? tasks.find((task) => task.id === ids[0]) : undefined

const useStepSelection = (task: Task | undefined) => {
  const taskId = task?.id
  const [selection, setSelection] = useState({ taskId, ids: [] as string[] })
  if (selection.taskId !== taskId) setSelection({ taskId, ids: [] })

  const steps = task?.steps ?? []
  const ids = selection.ids.filter((id) => steps.some((step) => step.id === id))
  const select = (next: string[]) => setSelection({ taskId, ids: next })

  return [steps, ids, select] as const
}

const getSharedValue = <T,>(values: T[]) => (values.every((value) => value === values[0]) ? values[0] : undefined)

const DragStack = ({ isStacked, children }: { isStacked: boolean; children: React.ReactNode }) => (
  <div className="relative h-full opacity-80">
    {isStacked && (
      <div
        className={'absolute inset-0 translate-x-2 translate-y-2 rounded-lg shadow-md ' + getRowStateClass(true, false)}
      />
    )}
    <div className="relative h-full">{children}</div>
  </div>
)

const isReorderable = (list: TaskList | undefined, sort: SortField | null) => !!list && !sort

const getToggledStage = (stage: string) => (stage === 'done' ? 'open' : 'done')

const upsertById = <T extends { id: string }>(items: T[], changed: T[]) => [
  ...items.map((item) => changed.find((other) => other.id === item.id) ?? item),
  ...changed.filter((item) => !items.some((other) => other.id === item.id)),
]

const mergeTaskChanges = (tasks: Task[], changes: Changes) =>
  sortByOrder(
    upsertById(
      tasks,
      changes.tasks.map((task) => ({ ...task, steps: tasks.find((other) => other.id === task.id)?.steps ?? [] })),
    ),
  ).map((task) => ({
    ...task,
    steps: sortByOrder(
      upsertById(
        task.steps,
        changes.steps.filter((step) => step.taskId === task.id),
      ),
    ),
  }))

const omitRemovedTasks = (tasks: Task[], removed: RemovedIds) =>
  tasks
    .filter((task) => !removed.tasks.includes(task.id))
    .map((task) => ({ ...task, steps: task.steps.filter((step) => !removed.steps.includes(step.id)) }))

export default function App() {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 10 } }),
  )

  const [lists, setLists] = useState<TaskList[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedListId, setSelectedListId] = useState(ALL_LIST_ID)
  const [rawSelectedTaskIds, setSelectedTaskIds] = useState<string[]>([])
  const [sort, setSort] = useState<SortField | null>(null)
  const [activeDrag, setActiveDrag] = useState<(DragInfo & { isTouch: boolean }) | null>(null)
  const [dragIds, setDragIds] = useState<string[]>([])
  const [dragOverListId, setDragOverListId] = useState<string | null>(null)
  const [isDroppingAfter, setIsDroppingAfter] = useState(false)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)

  const visibleTasks = sortTasks(filterTasksInList(tasks, selectedListId), sort)
  const selectedList = lists.find((list) => list.id === selectedListId)
  const listName = SMART_LIST_NAMES[selectedListId] ?? selectedList?.name
  const selectedTaskIds = rawSelectedTaskIds.filter((id) => visibleTasks.some((task) => task.id === id))
  const detailTask = findSoleTask(visibleTasks, selectedTaskIds)
  const [detailSteps, selectedStepIds, setSelectedStepIds] = useStepSelection(detailTask)
  const { isDrawerOpen, setIsDrawerOpen, isDetailModal, isMainInert } = useOverlays(!!detailTask)

  const selectList = (id: string) => {
    setSelectedListId(id)
    setSort(null)
    setSelectedTaskIds([])
    setIsDrawerOpen(false)
  }

  const selectTask = (id: string, event: React.MouseEvent) =>
    setSelectedTaskIds(
      getNextSelection(
        selectedTaskIds,
        visibleTasks.map((task) => task.id),
        id,
        getClickModifiers(event),
      ),
    )

  const selectStep = (id: string, event: React.MouseEvent) => {
    const ids = detailSteps.map((step) => step.id)
    setSelectedStepIds(hasModifier(event) ? getNextSelection(selectedStepIds, ids, id, getClickModifiers(event)) : [])
  }

  const runReportingErrors = (action: () => Promise<unknown>) => {
    action().catch((e) => setError((e as Error).message))
  }

  const applyChanges = (changes: Changes) => {
    setLists((prev) => sortByOrder(upsertById(prev, changes.lists)))
    setTasks((prev) => mergeTaskChanges(prev, changes))
  }

  const applyRemoved = (removed: RemovedIds) => {
    setLists((prev) => prev.filter((list) => !removed.lists.includes(list.id)))
    setTasks((prev) => omitRemovedTasks(prev, removed))
  }

  const write = async (method: string, path: string, body: object) => {
    const changes = await requestApi<Changes>(method, path, body)
    applyChanges(changes)
    return changes
  }

  const remove = async (path: string, ids: string[]) =>
    applyRemoved(await requestApi<RemovedIds>('DELETE', path, { ids }))

  useEffect(() => {
    requestApi<Changes>('GET', '/data')
      .then((snapshot) => {
        const sortedLists = sortByOrder(snapshot.lists)
        setLists(sortedLists)
        setTasks(mergeTaskChanges([], snapshot))
        setSelectedListId(sortedLists[0]?.id ?? ALL_LIST_ID)
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setIsLoading(false))
  }, [])

  const hasStepSelection = selectedStepIds.length > 0
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if ((event.target as HTMLElement).closest('input, textarea, select')) return
      if (isDrawerOpen) return setIsDrawerOpen(false)
      if (hasStepSelection) return setSelectedStepIds([])
      setSelectedTaskIds([])
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isDrawerOpen, setIsDrawerOpen, hasStepSelection, setSelectedStepIds])

  const patchSteps = (patches: Partial<Step>[]) => write('PATCH', '/steps', patches)

  const patchTasks = (patches: (TaskPatch & { id: string })[]) => write('PATCH', `/tasks?today=${getToday()}`, patches)

  const patchLists = (patches: Partial<TaskList>[]) => write('PATCH', '/lists', patches)

  const addTask = (title: string) =>
    runReportingErrors(() =>
      write('POST', '/tasks', {
        title,
        listId: selectedList?.id ?? null,
        addedToToday: selectedListId === TODAY_LIST_ID,
        order: getNextOrder(tasks),
      }),
    )

  const addStep = (title: string) =>
    runReportingErrors(() =>
      write('POST', '/steps', { taskId: detailTask?.id, title, order: getNextOrder(detailSteps) }),
    )

  const deleteTasks = (ids: string[]) =>
    runReportingErrors(async () => {
      await remove('/tasks', ids)
      setSelectedTaskIds([])
    })

  const updateTasks = (ids: string[], patch: TaskPatch) =>
    runReportingErrors(() => patchTasks(ids.map((id) => ({ id, ...patch }))))

  const updateTask = (id: string, patch: TaskPatch) => updateTasks([id], patch)

  const toggleTaskDone = ({ id, stage }: Task) => updateTask(id, { stage: getToggledStage(stage) })

  const setStepsStage = (ids: string[], stage: string) =>
    runReportingErrors(() => patchSteps(ids.map((id) => ({ id, stage }))))

  const toggleStepDone = ({ id, stage }: Step) => setStepsStage([id], getToggledStage(stage))

  const deleteSteps = (ids: string[]) => runReportingErrors(() => remove('/steps', ids))

  const selections = {
    [RowKind.List]: [] as string[],
    [RowKind.Task]: selectedTaskIds,
    [RowKind.Step]: selectedStepIds,
  }
  const getActionIds = (kind: RowKind, id: string) => (selections[kind].includes(id) ? selections[kind] : [id])

  const openContextMenu: OpenContextMenu = (kind, id) => (event) => {
    const ids = getActionIds(kind, id)
    const menuTasks = tasks.filter((task) => ids.includes(task.id))
    const menuSteps = detailSteps.filter((step) => ids.includes(step.id))
    const names = {
      [RowKind.List]: lists.find((list) => list.id === id)?.name,
      [RowKind.Task]: menuTasks[0]?.title,
      [RowKind.Step]: menuSteps[0]?.title,
    }

    setContextMenu({
      x: event.clientX,
      y: event.clientY,
      anchorTop: event.anchorTop,
      kind,
      ids,
      title: ids.length > 1 ? `${ids.length} ${kind}s` : names[kind],
      moveTargets: lists.filter((list) => !menuTasks.every((task) => task.listId === list.id)),
      hasAnyDue: menuTasks.some((task) => task.due),
      hasAllDue: menuTasks.every((task) => task.due),
      isAllInToday: menuTasks.every((task) => task.addedToToday),
      stage: getSharedValue((kind === RowKind.Step ? menuSteps : menuTasks).map((item) => item.stage)),
      priority: getSharedValue(menuTasks.map((task) => task.priority)),
      due: getSharedValue(menuTasks.map((task) => task.due)),
      repeat: getSharedValue(menuTasks.map((task) => task.repeat)),
    })
  }

  const deleteMenuTargets = ({ kind, ids }: ContextMenuState) =>
    ({ [RowKind.List]: deleteLists, [RowKind.Task]: deleteTasks, [RowKind.Step]: deleteSteps })[kind](ids)

  const menuTargetIds = contextMenu?.ids ?? []

  const renameList = (id: string, name: string) => runReportingErrors(() => patchLists([{ id, name }]))

  const renameStep = (id: string, title: string) => runReportingErrors(() => patchSteps([{ id, title }]))

  const addList = (name: string) =>
    runReportingErrors(async () => {
      const [newList] = (await write('POST', '/lists', { name, order: getNextOrder(lists) })).lists
      if (newList) selectList(newList.id)
    })

  const deleteLists = (ids: string[]) =>
    runReportingErrors(async () => {
      const neighborId = findNeighborListId(lists, ids)
      await remove('/lists', ids)
      setSelectedListId((current) => (ids.includes(current) ? neighborId : current))
    })

  const getDropListId = (over: Over | null) => {
    if (!over || activeDrag?.kind !== RowKind.Task || activeDrag.isTouch) return null

    const id = String(over.id)
    return id === TODAY_LIST_ID || lists.some((list) => list.id === id) ? id : null
  }

  const resetDragState = () => {
    setActiveDrag(null)
    setDragIds([])
    setDragOverListId(null)
  }

  const updateDropTarget = (event: DragMoveEvent) => {
    setDragOverListId(getDropListId(event.over))
    setIsDroppingAfter(isDropAfter(event))
  }

  const handleDragStart = ({ active, activatorEvent }: DragStartEvent) => {
    const drag = active.data.current as DragInfo
    const isTouch = activatorEvent.type === 'touchstart'

    setActiveDrag({ ...drag, isTouch })
    setDragIds(isTouch || drag.kind === RowKind.Step ? [String(active.id)] : getActionIds(drag.kind, String(active.id)))
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    resetDragState()
    if (!over) return

    const targetListId = getDropListId(over)
    if (targetListId) {
      setSelectedTaskIds([])
      const ids = filterIdsToMove(tasks, dragIds, targetListId)
      if (ids.length === 0) return

      if (targetListId === TODAY_LIST_ID) return updateTasks(ids, { addedToToday: true })
      return runReportingErrors(() => patchTasks(buildMovePatches(tasks, ids, targetListId)))
    }

    const drop = applyDrop(
      { lists, tasks },
      {
        selectedListId,
        detailTask,
        activeId: String(active.id),
        dragIds,
        overId: String(over.id),
        isAfter: isDropAfter(event),
      },
    )
    if (!drop) return

    const patches = buildOrderPatches(drop.items)
    if (patches.length === 0) return

    const patchers = { [RowKind.List]: patchLists, [RowKind.Task]: patchTasks, [RowKind.Step]: patchSteps }
    runReportingErrors(() => patchers[drop.kind](patches))
  }

  if (isLoading) return <p className="p-8 font-sans text-moss/80">Loading…</p>

  return (
    <DndContext
      collisionDetection={pointerWithin}
      measuring={{ draggable: { measure: measureDraggable } }}
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragMove={updateDropTarget}
      onDragOver={updateDropTarget}
      onDragEnd={handleDragEnd}
      onDragCancel={resetDragState}
    >
      <DropAfterContext value={isDroppingAfter}>
        <div className={'flex h-dvh overflow-hidden flex-col font-sans ' + SAFE_AREA_CLASS}>
          {error && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 bg-rosehip/10 px-4 py-2 text-base text-moss"
            >
              <span className="min-w-0 break-words">{error}</span>
              <button
                onClick={() => setError(null)}
                aria-label="Dismiss error"
                className={ICON_BUTTON_CLASS + ' text-rosehip'}
              >
                <FontAwesomeIcon icon={faXmark} />
              </button>
            </div>
          )}
          <div className="flex min-h-0 w-full flex-1">
            <ListSidebar
              lists={lists}
              tasks={tasks}
              selectedListId={selectedListId}
              dragOverListId={dragOverListId}
              menuTargetIds={menuTargetIds}
              isDrawerOpen={isDrawerOpen}
              onClose={() => setIsDrawerOpen(false)}
              onSelectList={selectList}
              onCreateList={addList}
              onContextMenu={openContextMenu}
              inert={isDetailModal}
            />
            <TaskPane
              selectedListId={selectedListId}
              listName={listName}
              isRenamable={!!selectedList}
              isReorderable={isReorderable(selectedList, sort)}
              onRenameList={renameList}
              onDeleteList={(id) => deleteLists([id])}
              tasks={visibleTasks}
              onAddTask={addTask}
              onSort={setSort}
              sort={sort}
              selectedIds={selectedTaskIds}
              menuTargetIds={menuTargetIds}
              dragIds={dragIds}
              onSelectTask={selectTask}
              onClearSelection={() => setSelectedTaskIds([])}
              onToggleDone={toggleTaskDone}
              onContextMenu={openContextMenu}
              onOpenLists={() => setIsDrawerOpen(true)}
              inert={isMainInert}
              isWide={!detailTask}
            />
            {detailTask && (
              <TaskDetailPane
                task={detailTask}
                onClose={() => setSelectedTaskIds([])}
                onDeleteTask={() => deleteTasks([detailTask.id])}
                onAddStep={addStep}
                onToggleStep={toggleStepDone}
                onDeleteStep={(id) => deleteSteps([id])}
                onUpdateTask={(patch) => updateTask(detailTask.id, patch)}
                lists={lists}
                onRenameStep={renameStep}
                selectedStepIds={selectedStepIds}
                menuTargetIds={menuTargetIds}
                onSelectStep={selectStep}
                onContextMenu={openContextMenu}
                isModal={isDetailModal}
              />
            )}
          </div>
        </div>
      </DropAfterContext>
      <DragOverlay>
        <DragStack isStacked={dragIds.length > 1}>{activeDrag?.clone}</DragStack>
      </DragOverlay>

      {contextMenu && (
        <ContextMenu
          menu={contextMenu}
          onClose={() => setContextMenu(null)}
          onDelete={() => deleteMenuTargets(contextMenu)}
          onUpdateTasks={(patch) => updateTasks(contextMenu.ids, patch)}
          onSetStepsStage={(stage) => setStepsStage(contextMenu.ids, stage)}
        />
      )}
    </DndContext>
  )
}
