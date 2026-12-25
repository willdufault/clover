import { isOverdue } from './dates'
import enums from './shared/enums.json'

export type Label = { emoji: string; text: string }

export const getListLabel = (name: string): Label => {
  const [first] = new Intl.Segmenter().segment(name)
  const emoji = first?.segment ?? ''
  const text = name.slice(emoji.length).trim()

  return /\p{Emoji_Presentation}|\uFE0F/u.test(emoji) && text ? { emoji, text } : { emoji: '📋', text: name }
}

const STAGE_LABELS: Record<string, Label> = {
  open: { emoji: '⬜️', text: 'Open' },
  inProgress: { emoji: '⚡️', text: 'In progress' },
  waiting: { emoji: '⏳', text: 'Waiting' },
  done: { emoji: '✅', text: 'Done' },
  cancelled: { emoji: '❌', text: 'Cancelled' },
}

export const STAGES = enums.stages

export const isCompleted = (stage: string) => stage === 'done' || stage === 'cancelled'

export const getStageLabel = (stage: string) => STAGE_LABELS[stage] ?? { emoji: '⬜️', text: stage }

const PRIORITY_LABELS: Record<string, Label> = {
  high: { emoji: '⏫', text: 'High' },
  low: { emoji: '🔽', text: 'Low' },
}

export const PRIORITIES = enums.priorities

export const getPriorityLabel = (priority: string | null) =>
  PRIORITY_LABELS[priority ?? ''] ?? { emoji: '🔼', text: priority ?? '' }

const REPEAT_TEXT: Record<string, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' }

export const REPEAT_FREQUENCIES = enums.repeat_frequencies

export const getRepeatLabel = (repeat: string | null): Label => ({
  emoji: '🔁',
  text: REPEAT_TEXT[repeat ?? ''] ?? '',
})

export const getDueLabel = (due: string) => (isOverdue(due) ? 'Overdue' : 'Due')
