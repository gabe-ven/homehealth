import { createContext, useContext, useState, type ReactNode } from 'react'

interface Search { query: string; setQuery: (q: string) => void }
const SearchContext = createContext<Search | null>(null)

/** The top bar search box filters whichever list the current page shows. */
export function SearchProvider({ children }: { children: ReactNode }) {
  const [query, setQuery] = useState('')
  return <SearchContext.Provider value={{ query, setQuery }}>{children}</SearchContext.Provider>
}

export function useSearch(): Search {
  const s = useContext(SearchContext)
  if (!s) throw new Error('useSearch must be used inside <SearchProvider>')
  return s
}

/** Case-insensitive match of every word in the query against any of the fields. */
export function matches(query: string, ...fields: string[]): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const hay = fields.join(' ').toLowerCase()
  return words.every((w) => hay.includes(w))
}
