export const stubPointer = (isCoarse = false) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('coarse') && isCoarse }))
