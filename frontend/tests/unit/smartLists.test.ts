import type { Task } from '../../src/types'
import { ALL_LIST_ID, TODAY_LIST_ID, findNeighborListId, filterTasksInList } from '../../src/smartLists'
import { makeTask } from './makeTask'

test('Today view shows only tasks added to Today, whatever their due date', () => {
  const tasks: Task[] = [
    makeTask('flag', { isAddedToToday: true }),
    makeTask('due', { due: '2000-01-01' }),
    makeTask('plain'),
  ]
  expect(filterTasksInList(tasks, TODAY_LIST_ID).map((task) => task.id)).toEqual(['flag'])
})

test('deleting lists selects the nearest surviving list before them, else the first, else All', () => {
  const lists = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id, order: 0 }))
  expect(findNeighborListId(lists, ['c'])).toBe('b')
  expect(findNeighborListId(lists, ['b', 'c'])).toBe('a')
  expect(findNeighborListId(lists, ['a', 'b'])).toBe('c')
  expect(findNeighborListId(lists, ['a', 'b', 'c', 'd'])).toBe(ALL_LIST_ID)
})
