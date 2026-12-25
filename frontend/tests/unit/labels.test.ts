import { getListLabel } from '../../src/labels'

test.each([
  ['Groceries', '📋', 'Groceries'],
  ['📚 Books', '📚', 'Books'],
  ['📚Books', '📚', 'Books'],
  ['👩‍🚀 Space', '👩‍🚀', 'Space'],
  ['👍🏽 Approved', '👍🏽', 'Approved'],
  ['🇵🇹 Lisbon', '🇵🇹', 'Lisbon'],
  ['❤️ Love', '❤️', 'Love'],
  ['1️⃣ First', '1️⃣', 'First'],
  ['2024 goals', '📋', '2024 goals'],
  ['📚', '📋', '📚'],
  ['', '📋', ''],
])('getListLabel splits %j', (name, emoji, text) => {
  expect(getListLabel(name)).toEqual({ emoji, text })
})
