export const hasModifier = (event: React.MouseEvent) => event.ctrlKey || event.metaKey || event.shiftKey

export const getNextSelection = (
  selected: string[],
  visibleIds: string[],
  clickedId: string,
  { isToggle, isRange }: { isToggle: boolean; isRange: boolean },
): string[] => {
  if (isToggle)
    return selected.includes(clickedId) ? selected.filter((id) => id !== clickedId) : [...selected, clickedId]

  const from = visibleIds.indexOf(selected.at(-1) ?? '')
  const to = visibleIds.indexOf(clickedId)
  if (!isRange || from < 0 || to < 0) return [clickedId]

  const range = from <= to ? visibleIds.slice(from, to + 1) : visibleIds.slice(to, from + 1).toReversed()
  return [...selected, ...range.filter((id) => !selected.includes(id))]
}
