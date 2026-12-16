import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { useAuth } from "@/context/AuthContext"
import { lotsService } from "@/services/lots.service"
import type { LotWithCounts } from "@/types/api"

const SELECTED_LOT_STORAGE_KEY = "parkflow.selected_lot_id"

interface LotContextValue {
  lots: LotWithCounts[]
  selectedLotId: string
  selectedLot: LotWithCounts | null
  isLoading: boolean
  error: string | null
  setSelectedLotId: (lotId: string) => void
  refreshLots: () => Promise<LotWithCounts[]>
}

const LotContext = createContext<LotContextValue | null>(null)

export function LotProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, user } = useAuth()
  const [lots, setLots] = useState<LotWithCounts[]>([])
  const [selectedLotId, setSelectedLotIdState] = useState<string>(
    () => localStorage.getItem(SELECTED_LOT_STORAGE_KEY) || ""
  )
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const setSelectedLotId = useCallback((lotId: string) => {
    setSelectedLotIdState(lotId)
    if (lotId) {
      localStorage.setItem(SELECTED_LOT_STORAGE_KEY, lotId)
    } else {
      localStorage.removeItem(SELECTED_LOT_STORAGE_KEY)
    }
  }, [])

  const refreshLots = useCallback(async (): Promise<LotWithCounts[]> => {
    if (!isAuthenticated) {
      setLots([])
      return []
    }
    setIsLoading(true)
    setError(null)
    try {
      const list = await lotsService.listLots()
      setLots(list)
      setSelectedLotIdState((prev) => {
        if (prev && list.some((l) => l.id === prev)) return prev
        const firstActive = list.find((l) => l.status === "ACTIVE")?.id || list[0]?.id || ""
        if (firstActive) {
          localStorage.setItem(SELECTED_LOT_STORAGE_KEY, firstActive)
        } else {
          localStorage.removeItem(SELECTED_LOT_STORAGE_KEY)
        }
        return firstActive
      })
      return list
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load parking lots."
      setError(msg)
      return []
    } finally {
      setIsLoading(false)
    }
  }, [isAuthenticated])

  useEffect(() => {
    const timer = Promise.resolve().then(() => {
      if (isAuthenticated && user) {
        void refreshLots()
      } else {
        setLots([])
        setSelectedLotIdState("")
        setError(null)
      }
    })
    return () => {
      void timer
    }
  }, [isAuthenticated, user, refreshLots])

  const selectedLot = useMemo(
    () => lots.find((l) => l.id === selectedLotId) || lots[0] || null,
    [lots, selectedLotId]
  )

  const value = useMemo<LotContextValue>(
    () => ({
      lots,
      selectedLotId: selectedLot?.id || "",
      selectedLot,
      isLoading,
      error,
      setSelectedLotId,
      refreshLots,
    }),
    [lots, selectedLot, isLoading, error, setSelectedLotId, refreshLots]
  )

  return <LotContext.Provider value={value}>{children}</LotContext.Provider>
}

export function useLots(): LotContextValue {
  const ctx = useContext(LotContext)
  if (!ctx) throw new Error("useLots must be used within LotProvider")
  return ctx
}
