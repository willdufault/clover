import * as fc from 'fast-check'
import { formatDueDate, isOverdue, getNextMonday, getRelativeDayLabel, getToday, getTomorrow } from '../../src/dates'

const now = new Date('2026-11-08T17:00:00')

test('today and tomorrow', () => {
  expect(getToday(now)).toBe('2026-11-08')
  expect(getTomorrow(now)).toBe('2026-11-09')
})

test('getNextMonday is strictly after today', () => {
  expect(getNextMonday(now)).toBe('2026-11-09')
  expect(getNextMonday(new Date('2026-11-09T17:00:00'))).toBe('2026-11-16')
  expect(getNextMonday(new Date('2026-11-11T17:00:00'))).toBe('2026-11-16')
})

test('formatDueDate', () => {
  expect(formatDueDate('2026-11-08', now)).toBe('Today')
  expect(formatDueDate('2026-11-15', now)).toBe('Sun Nov 15')
})

test('isOverdue', () => {
  expect(isOverdue('2026-11-07', now)).toBe(true)
  expect(isOverdue('2026-11-08', now)).toBe(false)
})

test('getRelativeDayLabel', () => {
  expect(getRelativeDayLabel('2026-11-07', now)).toBe('Yesterday')
  expect(getRelativeDayLabel('2026-11-08', now)).toBe('Today')
  expect(getRelativeDayLabel('2026-11-09', now)).toBe('Tomorrow')
  expect(getRelativeDayLabel('2026-11-06', now)).toBeUndefined()
  expect(getRelativeDayLabel('2026-11-10', now)).toBeUndefined()
})

const parseUtcMilliseconds = (date: string) => Date.parse(`${date}T00:00:00Z`)
const formatIsoDate = (time: number) => new Date(time).toISOString().slice(0, 10)
const countDaysBetween = (from: string, to: string) =>
  (parseUtcMilliseconds(to) - parseUtcMilliseconds(from)) / 86_400_000
const labels: Record<number, string> = { [-1]: 'Yesterday', 0: 'Today', 1: 'Tomorrow' }

const range = { min: new Date('1970-01-01T00:00:00Z'), max: new Date('2100-12-31T23:59:59Z'), noInvalidDate: true }
const nowArbitrary = fc.date(range)
const dateArbitrary = fc.oneof(
  fc.date(range).map((date) => formatIsoDate(date.getTime())),
  fc.constantFrom('2000-02-29', '2024-02-29', '2100-02-28', '2100-03-01', '1999-12-31', '2000-01-01', '2026-01-31'),
)

test('today matches YYYY-MM-DD', () => {
  fc.assert(
    fc.property(nowArbitrary, (instant) => {
      expect(getToday(instant)).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }),
  )
})

test('tomorrow is one day after today', () => {
  fc.assert(
    fc.property(nowArbitrary, (instant) => {
      expect(countDaysBetween(getToday(instant), getTomorrow(instant))).toBe(1)
    }),
  )
})

test('getNextMonday is a Monday within 1 to 7 days after today', () => {
  fc.assert(
    fc.property(nowArbitrary, (instant) => {
      const monday = getNextMonday(instant)
      const days = countDaysBetween(getToday(instant), monday)

      expect(new Date(parseUtcMilliseconds(monday)).getUTCDay()).toBe(1)
      expect(days).toBeGreaterThanOrEqual(1)
      expect(days).toBeLessThanOrEqual(7)
    }),
  )
})

test('formatDueDate labels exactly yesterday, today and tomorrow', () => {
  fc.assert(
    fc.property(dateArbitrary, fc.integer({ min: -3, max: 3 }), nowArbitrary, (date, offset, instant) => {
      const todayDate = getToday(instant)
      for (const due of [date, formatIsoDate(parseUtcMilliseconds(todayDate) + offset * 86_400_000)]) {
        const result = formatDueDate(due, instant)
        expect(Object.values(labels).find((label) => label === result)).toBe(labels[countDaysBetween(todayDate, due)])
      }
    }),
  )
})

test('isOverdue iff due is before today', () => {
  fc.assert(
    fc.property(dateArbitrary, nowArbitrary, (due, instant) => {
      expect(isOverdue(due, instant)).toBe(countDaysBetween(getToday(instant), due) < 0)
    }),
  )
})
