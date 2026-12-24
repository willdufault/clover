const parseUtcDate = (date: string) => new Date(`${date}T00:00:00Z`)

export const addDays = (date: string, days: number) => {
  const result = parseUtcDate(date)
  result.setUTCDate(result.getUTCDate() + days)
  return result.toISOString().slice(0, 10)
}

export const getToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA').format(now)

export const getTomorrow = (now = new Date()) => addDays(getToday(now), 1)

export const getNextMonday = (now = new Date()) => {
  const todayDate = getToday(now)
  const weekday = parseUtcDate(todayDate).getUTCDay()
  return addDays(todayDate, (8 - weekday) % 7 || 7)
}

export const isOverdue = (due: string, now = new Date()) => due < getToday(now)

export const getRelativeDayLabel = (due: string, now = new Date()) => {
  const todayDate = getToday(now)

  if (due === addDays(todayDate, -1)) return 'Yesterday'
  if (due === todayDate) return 'Today'
  if (due === addDays(todayDate, 1)) return 'Tomorrow'
}

export const formatDueDate = (due: string, now = new Date()) => {
  const relativeLabel = getRelativeDayLabel(due, now)
  if (relativeLabel) return relativeLabel

  const todayDate = getToday(now)
  const isWithinWeek = due > todayDate && due <= addDays(todayDate, 7)
  const isWithinYear = due > addDays(todayDate, -365) && due < addDays(todayDate, 365)

  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    ...(!isWithinWeek && { month: 'short', day: 'numeric' }),
    ...(!isWithinYear && { year: 'numeric' }),
  })
    .format(parseUtcDate(due))
    .replaceAll(',', '')
}
