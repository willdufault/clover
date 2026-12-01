import type { Task } from '../../src/types'
import { makeSeedTask } from '../fakeBackend'

export const makeTask = (id: string, patch: Partial<Task> = {}): Task =>
  ({ ...makeSeedTask(id, id, null), steps: [], ...patch }) as Task
