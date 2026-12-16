import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { CarFront, Plus, RefreshCw, Camera, Clock } from "lucide-react"
import { Card, CardHeader, KpiCard } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { StatusBadge } from "@/components/ui/Badge"
import { EmptyState, PageHeader } from "@/components/ui/PageHeader"
import { useAuth } from "@/context/AuthContext"
import { useLots } from "@/context/LotContext"
import { useToast } from "@/context/ToastContext"
import { sessionsService } from "@/services/sessions.service"
import { ApiClientError } from "@/services/api"
import {
  formatDateTime,
  formatDuration,
  SESSION_STATUS_META,
  VEHICLE_TYPE_LABELS,
} from "@/lib/format"
import type { PaginationMeta, SessionListView } from "@/types/api"

export function ActiveSessionsPage() {
  const { permissions } = useAuth()
  const { lots, selectedLotId, setSelectedLotId } = useLots()
  const toast = useToast()

  const [lotFilter, setLotFilter] = useState<string>(selectedLotId || "")
  const [sessions, setSessions] = useState<SessionListView[]>([])
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
    hasNext: false,
    hasPrev: false,
  })
  const [loading, setLoading] = useState(false)

  const loadActive = useCallback(
    async (page = 1) => {
      setLoading(true)
      try {
        const res = await sessionsService.listActive({
          ...(lotFilter ? { lotId: lotFilter } : {}),
          page,
          pageSize: 20,
        })
        setSessions(res.sessions)
        setPagination(res.pagination)
      } catch (err) {
        toast.error(
          "Failed to load active sessions",
          err instanceof ApiClientError ? err.message : undefined
        )
      } finally {
        setLoading(false)
      }
    },
    [lotFilter, toast]
  )

  useEffect(() => {
    void Promise.resolve().then(() => loadActive(1))
  }, [loadActive])

  const longStays = sessions.filter((s) => s.elapsedMinutes >= 240).length
  const pendingSettlement = sessions.filter((s) => s.status !== "ACTIVE").length

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="LIVE OPERATIONS"
        title="Active sessions"
        subtitle="Currently open parking visits occupying physical slots."
        actions={
          <>
            <select
              aria-label="Filter by parking location"
              value={lotFilter}
              onChange={(e) => {
                setLotFilter(e.target.value)
                if (e.target.value) setSelectedLotId(e.target.value)
              }}
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 focus:border-teal-500 focus:outline-none"
            >
              <option value="">All accessible locations</option>
              {lots.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              icon={<RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />}
              onClick={() => void loadActive(pagination.page)}
            >
              Refresh
            </Button>
            {permissions.canOperateEntryExit && (
              <Link to="/attendant/entry">
                <Button icon={<Plus className="h-4 w-4" />}>New vehicle entry</Button>
              </Link>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          label="Open sessions"
          value={pagination.total}
          hint="Occupying slots right now"
          icon={<CarFront className="h-4 w-4" />}
          accentColor="teal"
        />
        <KpiCard
          label="4+ hours parked (page)"
          value={longStays}
          hint="Extended stay monitoring"
          icon={<Clock className="h-4 w-4" />}
          accentColor="amber"
        />
        <KpiCard
          label="Exit / Payment pending"
          value={pendingSettlement}
          hint="Awaiting final settlement"
          icon={<CarFront className="h-4 w-4" />}
          accentColor={pendingSettlement > 0 ? "amber" : "slate"}
        />
      </div>

      <Card>
        <CardHeader
          title="Vehicle sessions"
          subtitle={`Showing ${sessions.length} of ${pagination.total} open sessions`}
        />

        {sessions.length === 0 && !loading ? (
          <div className="p-6">
            <EmptyState
              icon={<CarFront className="h-6 w-6" />}
              title="No active parking sessions"
              description="All monitored slots are currently clear of open visits."
              action={
                permissions.canOperateEntryExit ? (
                  <Link to="/attendant/entry">
                    <Button icon={<Plus className="h-4 w-4" />}>Register vehicle entry</Button>
                  </Link>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-5 py-3">Ticket / Plate</th>
                    <th className="px-5 py-3">Vehicle</th>
                    <th className="px-5 py-3">Location &amp; Slot</th>
                    <th className="px-5 py-3">Entry time</th>
                    <th className="px-5 py-3">Elapsed</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sessions.map((s) => {
                    const meta = SESSION_STATUS_META[s.status]
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3.5">
                          <Link
                            to={`/sessions/${s.id}`}
                            className="font-semibold text-slate-900 hover:text-teal-700"
                          >
                            {s.vehicle.plateNumber}
                          </Link>
                          <p className="font-mono text-[11px] text-slate-500">{s.ticketNumber}</p>
                        </td>
                        <td className="px-5 py-3.5 text-slate-700">
                          <span>{VEHICLE_TYPE_LABELS[s.vehicle.vehicleType]}</span>
                          {s.hasEntryPhoto && (
                            <span className="ml-1.5 inline-flex items-center text-teal-600" title="Entry photo recorded">
                              <Camera className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-slate-700">
                          <span className="font-medium text-slate-900">{s.slot.slotNumber}</span>
                          <span className="block text-[11px] text-slate-500">{s.lot.name}</span>
                        </td>
                        <td className="px-5 py-3.5 text-slate-600">
                          {formatDateTime(s.entryTime)}
                        </td>
                        <td className="px-5 py-3.5 font-semibold text-slate-900">
                          {formatDuration(s.elapsedMinutes)}
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge label={meta.label} tone={meta.tone} />
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <Link to={`/sessions/${s.id}`}>
                            <Button variant="outline" size="sm">
                              Inspect
                            </Button>
                          </Link>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {pagination.totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
                <span>
                  Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!pagination.hasPrev || loading}
                    onClick={() => void loadActive(pagination.page - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!pagination.hasNext || loading}
                    onClick={() => void loadActive(pagination.page + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  )
}
