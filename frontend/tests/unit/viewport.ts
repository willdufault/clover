export const stubViewport = (width: number, isCoarse = false) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('coarse') ? isCoarse : width >= Number(/\d+/.exec(query)?.[0]),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
