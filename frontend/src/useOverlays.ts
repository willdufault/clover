import { useCallback, useState, useSyncExternalStore } from 'react'

const useMediaQuery = (query: string) => {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mediaQuery = window.matchMedia(query)
      mediaQuery.addEventListener('change', onChange)
      return () => mediaQuery.removeEventListener('change', onChange)
    },
    [query],
  )

  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

export const useOverlays = (hasDetail: boolean) => {
  const [isDrawerRequested, setIsDrawerRequested] = useState(false)
  const isNarrow = !useMediaQuery('(min-width: 1024px)')
  const isXlUp = useMediaQuery('(min-width: 1280px)')

  const isDrawerOpen = isDrawerRequested && isNarrow
  const isDetailModal = hasDetail && !isXlUp

  return {
    isDrawerOpen,
    setIsDrawerOpen: setIsDrawerRequested,
    isDetailModal,
    isMainInert: isDrawerOpen || isDetailModal,
  }
}
