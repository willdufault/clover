import { getNextSelection } from '../../src/selection'

const order = ['a', 'b', 'c', 'd']
const plain = { isToggle: false, isRange: false }

describe('getNextSelection', () => {
  test('plain click selects only the clicked id', () => {
    expect(getNextSelection(['a', 'b'], order, 'b', plain)).toEqual(['b'])
  })

  test('ctrl-click appends or removes', () => {
    const toggleModifiers = { isToggle: true, isRange: false }
    expect(getNextSelection(['a'], order, 'c', toggleModifiers)).toEqual(['a', 'c'])
    expect(getNextSelection(['a', 'c'], order, 'a', toggleModifiers)).toEqual(['c'])
  })

  test('shift-click appends the range from the last item, skipping duplicates', () => {
    const shift = { isToggle: false, isRange: true }
    expect(getNextSelection(['b'], order, 'd', shift)).toEqual(['b', 'c', 'd'])
    expect(getNextSelection(['d', 'b'], order, 'a', shift)).toEqual(['d', 'b', 'a'])
    expect(getNextSelection(['a', 'c'], order, 'a', shift)).toEqual(['a', 'c', 'b'])
  })

  test('shift-click without a last item acts as a plain click', () => {
    expect(getNextSelection([], order, 'c', { isToggle: false, isRange: true })).toEqual(['c'])
  })
})
