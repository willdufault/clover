import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { faCalendar, faCalendarXmark, faCircle } from '@fortawesome/free-regular-svg-icons'
import {
  faArrowsRotate,
  faChevronDown,
  faChevronUp,
  faCircleCheck,
  faCircleHalfStroke,
  faCircleXmark,
  faClock,
  faMinus,
} from '@fortawesome/free-solid-svg-icons'
import { isOverdue } from './dates'
import enums from './shared/enums.json'

export type Label = { icon: IconDefinition; color: string; text: string }

const STAGE_LABELS: Record<string, Label> = {
  open: { icon: faCircle, color: 'text-lichen', text: 'Open' },
  inProgress: { icon: faCircleHalfStroke, color: 'text-clover', text: 'In progress' },
  waiting: { icon: faClock, color: 'text-clover', text: 'Waiting' },
  done: { icon: faCircleCheck, color: 'text-clover', text: 'Done' },
  cancelled: { icon: faCircleXmark, color: 'text-lichen', text: 'Cancelled' },
}

export const STAGES = enums.stages

export const isCompleted = (stage: string) => stage === 'done' || stage === 'cancelled'

export const getStageLabel = (stage: string) =>
  STAGE_LABELS[stage] ?? { icon: faCircle, color: 'text-lichen', text: stage }

const PRIORITY_LABELS: Record<string, Label> = {
  high: { icon: faChevronUp, color: 'text-rosehip', text: 'High' },
  medium: { icon: faMinus, color: 'text-lichen', text: 'Medium' },
  low: { icon: faChevronDown, color: 'text-cornflower', text: 'Low' },
}

export const PRIORITIES = enums.priorities

export const getPriorityLabel = (priority: string) =>
  PRIORITY_LABELS[priority] ?? { icon: faMinus, color: 'text-lichen', text: priority }

const REPEAT_TEXT: Record<string, string> = { '': 'Never', daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' }

export const REPEAT_FREQUENCIES = ['', ...enums.repeat_frequencies]

export const getRepeatLabel = (repeat: string | null): Label => ({
  icon: faArrowsRotate,
  color: 'text-lichen',
  text: REPEAT_TEXT[repeat ?? ''] ?? '',
})

export const describeRepeat = (repeat: string | null) =>
  repeat ? `Repeats ${getRepeatLabel(repeat).text.toLowerCase()}` : 'Does not repeat'

export const getDueLabel = (due: string | null): Label =>
  due && isOverdue(due)
    ? { icon: faCalendarXmark, color: 'text-rosehip', text: 'Overdue' }
    : { icon: faCalendar, color: 'text-lichen', text: 'Due' }
