import { useCallback, useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import {
  LogIn,
  LogOut as ExitIcon,
  QrCode,
  CarFront,
  MapPin,
  ChevronRight,
  RefreshCw,
} from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Card } from "@/components/ui/Card"
import { QrScannerModal } from "@/components/ui/QrScannerModal"
import { useAuth } from "@/context/AuthContext"
import { useLots } from "@/context/LotContext"
import { sessionsService } from "@/services/sessions.service"
import { getGreeting } from "@/lib/format"

export function AttendantDeskPage() {
  const { user, permissions } = useAuth()
  const { lots, selectedLot, selectedLotId, setSelectedLotId, refreshLots } = useLots()
  const navigate = useNavigate()

  const [activeCount, setActiveCount] = useState(0)
  const [exitPendingCount, setExitPendingCount] = useState(0)
  const [loading, setLoading] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)

  const loadCounts = useCallback(async () => {
    setLoading(true)
    try {
      await refreshLots()
      const [activeRes, pendingRes] = await Promise.all([
        sessionsService.listActive({
          ...(selectedLotId ? { lotId: selectedLotId } : {}),
          page: 1,
          pageSize: 1,
        }),
        sessionsService.search({
          ...(selectedLotId ? { lotId: selectedLotId } : {}),
          status: "EXIT_PENDING",
          page: 1,
          pageSize: 1,
        }),
      ])
      setActiveCount(activeRes.pagination.total)
      setExitPendingCount(pendingRes.pagination.total)
    } catch {
      // handled gracefully via lot counts
    } finally {
      setLoading(false)
    }
  }, [refreshLots, selectedLotId])

  useEffect(() => {
    void Promise.resolve().then(() => loadCounts())
  }, [loadCounts])

  const occupied = selectedLot?.slotCounts.occupied ?? 0
  const total = selectedLot?.slotCounts.total ?? 0
  const available = selectedLot?.slotCounts.available ?? 0

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Greeting & Lot Selector */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-600">
            SHIFT OPERATIONS
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            {getGreeting()}, {user?.name.split(" ")[0]}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Select a quick action below to register an arrival or process an exit.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          icon={<RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />}
          onClick={() => void loadCounts()}
        >
          Sync
        </Button>
      </div>

      {lots.length > 1 && (
        <select
          aria-label="Active parking lot"
          value={selectedLotId}
          onChange={(e) => setSelectedLotId(e.target.value)}
          className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-800 shadow-xs focus:border-teal-500 focus:outline-none"
        >
          {lots.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} — {l.slotCounts.available} available
            </option>
          ))}
        </select>
      )}

      {/* Dark Navy Hero Telemetry Card (matches Figma mobile attendant home) */}
      <div className="rounded-2xl bg-[#0F2135] p-5 text-white shadow-md">
        <div className="flex items-center justify-between text-xs text-slate-300">
          <span className="font-medium truncate">{selectedLot?.name || "No lot assigned"}</span>
          <span className="rounded-full bg-teal-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-teal-300">
            {available} slots free
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4">
          <div>
            <p className="text-[11px] text-slate-400">Active vehicles</p>
            <p className="mt-1 text-3xl font-bold tracking-tight">{activeCount}</p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Bay occupancy</p>
            <p className="mt-1 text-3xl font-bold tracking-tight">
              {occupied} <span className="text-base font-normal text-slate-400">/ {total}</span>
            </p>
          </div>
        </div>

        {exitPendingCount > 0 && (
          <Link
            to="/payments"
            className="mt-4 flex items-center justify-between rounded-xl bg-[#172D45] px-3.5 py-2.5 text-xs text-amber-300 hover:bg-[#1D3856]"
          >
            <span>{exitPendingCount} session(s) pending exit settlement</span>
            <ChevronRight className="h-4 w-4" />
          </Link>
        )}
      </div>

      {/* Primary Action Cards */}
      <div className="space-y-3">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          PRIMARY WORKFLOWS
        </p>

        {permissions.canOperateEntryExit && (
          <Link
            to="/attendant/entry"
            className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-all hover:border-teal-400 hover:shadow-sm"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                <LogIn className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">Register vehicle entry</p>
                <p className="text-xs text-slate-500">
                  Capture plate, assign available slot, and take entry photo
                </p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-slate-400 shrink-0" />
          </Link>
        )}

        {permissions.canOperateEntryExit && (
          <Link
            to="/attendant/exit"
            className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-all hover:border-teal-400 hover:shadow-sm"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <ExitIcon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">Vehicle exit &amp; checkout</p>
                <p className="text-xs text-slate-500">
                  Lookup ticket or plate, take exit photo, and calculate fee
                </p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-slate-400 shrink-0" />
          </Link>
        )}

        {permissions.canOperateEntryExit && (
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="flex w-full items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-xs transition-all hover:border-teal-400 hover:shadow-sm cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <QrCode className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">Scan ticket QR</p>
                <p className="text-xs text-slate-500">
                  Quickly locate an active session for exit processing
                </p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-slate-400 shrink-0" />
          </button>
        )}
      </div>

      {/* Quick Lookups */}
      <div className="grid grid-cols-2 gap-3">
        <Card className="p-0 overflow-hidden">
          <Link
            to="/sessions"
            className="flex items-center gap-3 p-4 hover:bg-slate-50 transition-colors"
          >
            <CarFront className="h-5 w-5 text-teal-600 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-slate-900">Active sessions</p>
              <p className="text-[11px] text-slate-500">{activeCount} parked now</p>
            </div>
          </Link>
        </Card>
        <Card className="p-0 overflow-hidden">
          <Link
            to="/locations"
            className="flex items-center gap-3 p-4 hover:bg-slate-50 transition-colors"
          >
            <MapPin className="h-5 w-5 text-teal-600 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-slate-900">Slot grid</p>
              <p className="text-[11px] text-slate-500">{available} available</p>
            </div>
          </Link>
        </Card>
      </div>

      <QrScannerModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        onDetected={(ticket) => {
          navigate(`/attendant/exit?q=${encodeURIComponent(ticket)}`)
        }}
      />
    </div>
  )
}
