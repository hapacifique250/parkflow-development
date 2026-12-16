import { useCallback, useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import {
  Activity,
  ArrowRight,
  CarFront,
  CheckCircle2,
  Coins,
  MapPin,
  Plus,
  RefreshCw,
} from "lucide-react"
import { Card, CardHeader, KpiCard } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { StatusBadge } from "@/components/ui/Badge"
import { EmptyState } from "@/components/ui/PageHeader"
import { useAuth } from "@/context/AuthContext"
import { useLots } from "@/context/LotContext"
import { sessionsService } from "@/services/sessions.service"
import { formatCurrency } from "@/lib/format"
import type { SessionListView } from "@/types/api"

interface DailyPoint {
  label: string
  dateKey: string
  revenue: number
  sessions: number
}

export function OverviewPage() {
  const { user, permissions } = useAuth()
  const { lots, refreshLots, isLoading: lotsLoading } = useLots()

  const [activeTotal, setActiveTotal] = useState(0)
  const [recentSessions, setRecentSessions] = useState<SessionListView[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const currency = user?.organization?.currency || "RWF"

  const userRole = user?.role

  const loadDashboard = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      await refreshLots()
      if (userRole === "SUPER_ADMIN") {
        setActiveTotal(0)
        setRecentSessions([])
        return
      }

      const sevenDaysAgo = new Date()
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6)
      sevenDaysAgo.setHours(0, 0, 0, 0)

      const [activeRes, searchRes] = await Promise.all([
        sessionsService.listActive({ page: 1, pageSize: 1 }),
        sessionsService.search({
          from: sevenDaysAgo.toISOString(),
          to: new Date().toISOString(),
          page: 1,
          pageSize: 100,
        }),
      ])

      setActiveTotal(activeRes.pagination.total)
      setRecentSessions(searchRes.sessions)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard metrics.")
    } finally {
      setLoading(false)
    }
  }, [refreshLots, userRole])

  useEffect(() => {
    void Promise.resolve().then(() => loadDashboard())
  }, [loadDashboard])

  const capacity = useMemo(() => {
    return lots.reduce(
      (acc, lot) => {
        acc.total += lot.slotCounts.total
        acc.available += lot.slotCounts.available
        acc.occupied += lot.slotCounts.occupied
        acc.outOfService += lot.slotCounts.outOfService
        return acc
      },
      { total: 0, available: 0, occupied: 0, outOfService: 0 }
    )
  }, [lots])

  const occupancyPct =
    capacity.total > 0 ? Math.round((capacity.occupied / capacity.total) * 100) : 0

  const completedRevenue7d = useMemo(
    () =>
      recentSessions
        .filter((s) => s.status === "COMPLETED" && typeof s.amountDue === "number")
        .reduce((sum, s) => sum + (s.amountDue ?? 0), 0),
    [recentSessions]
  )

  const exitPendingCount = useMemo(
    () =>
      recentSessions.filter(
        (s) =>
          s.status === "EXIT_PENDING" ||
          s.status === "PAYMENT_PENDING" ||
          s.status === "PAYMENT_FAILED"
      ).length,
    [recentSessions]
  )

  const dailySeries = useMemo<DailyPoint[]>(() => {
    const days: DailyPoint[] = []
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date()
      d.setDate(d.getDate() - offset)
      const dateKey = d.toISOString().slice(0, 10)
      days.push({
        label: d.toLocaleDateString(undefined, { weekday: "short" }),
        dateKey,
        revenue: 0,
        sessions: 0,
      })
    }
    const byKey = new Map(days.map((d) => [d.dateKey, d]))
    for (const session of recentSessions) {
      const key = new Date(session.entryTime).toISOString().slice(0, 10)
      const point = byKey.get(key)
      if (point) {
        point.sessions += 1
        if (session.status === "COMPLETED" && session.amountDue) {
          point.revenue += session.amountDue
        }
      }
    }
    return days
  }, [recentSessions])

  const chartGeometry = useMemo(() => {
    const width = 560
    const height = 160
    const padX = 18
    const padY = 18
    const maxVal = Math.max(1, ...dailySeries.map((d) => d.revenue || d.sessions))
    const useRevenue = dailySeries.some((d) => d.revenue > 0)

    const points = dailySeries.map((d, idx) => {
      const val = useRevenue ? d.revenue : d.sessions
      const x =
        dailySeries.length > 1
          ? padX + (idx / (dailySeries.length - 1)) * (width - padX * 2)
          : width / 2
      const y = height - padY - (val / maxVal) * (height - padY * 2)
      return { x, y, val, label: d.label }
    })

    const linePath = points
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ")
    const areaPath =
      points.length > 0
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(height - padY).toFixed(
            1
          )} L ${points[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`
        : ""

    return { width, height, points, linePath, areaPath, useRevenue }
  }, [dailySeries])

  const donutRadius = 42
  const donutCircumference = 2 * Math.PI * donutRadius
  const donutDashOffset = donutCircumference * (1 - occupancyPct / 100)

  const headerMeta =
    user?.role === "SUPER_ADMIN"
      ? {
          eyebrow: "PLATFORM",
          title: "Platform overview",
          subtitle: "Cross-organization parking infrastructure summary.",
        }
      : user?.role === "MANAGER"
        ? {
            eyebrow: "OPERATIONS",
            title: "Operations overview",
            subtitle: "Live occupancy, active vehicles, and 7-day lot activity.",
          }
        : {
            eyebrow: "OWNER OVERVIEW",
            title: "Parking overview",
            subtitle: "Real-time slot capacity, completed session revenue, and lot performance.",
          }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-600">
            {headerMeta.eyebrow}
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            {headerMeta.title}
          </h1>
          <p className="mt-1 text-sm text-slate-500">{headerMeta.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            icon={<RefreshCw className={loading || lotsLoading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />}
            onClick={() => void loadDashboard()}
          >
            Refresh
          </Button>
          {permissions.canOperateEntryExit && (
            <Link to="/attendant/entry">
              <Button icon={<Plus className="h-4 w-4" />}>Vehicle Entry</Button>
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Completed revenue (7d)"
          value={
            user?.role === "SUPER_ADMIN"
              ? "—"
              : formatCurrency(completedRevenue7d, currency)
          }
          hint={
            user?.role === "SUPER_ADMIN"
              ? "Tenant-scoped on org accounts"
              : `${recentSessions.filter((s) => s.status === "COMPLETED").length} completed sessions`
          }
          icon={<Coins className="h-4 w-4" />}
          accentColor="teal"
        />
        <KpiCard
          label="Occupancy"
          value={`${occupancyPct}%`}
          hint={`${capacity.occupied} / ${capacity.total} slots occupied`}
          icon={<Activity className="h-4 w-4" />}
          accentColor="teal"
        />
        <KpiCard
          label="Active sessions"
          value={user?.role === "SUPER_ADMIN" ? "—" : activeTotal}
          hint={
            exitPendingCount > 0
              ? `${exitPendingCount} awaiting settlement`
              : "Live open visits"
          }
          icon={<CarFront className="h-4 w-4" />}
          accentColor={exitPendingCount > 0 ? "amber" : "teal"}
        />
        <KpiCard
          label="Available slots"
          value={capacity.available}
          hint={
            capacity.outOfService > 0
              ? `${capacity.outOfService} out of service`
              : "Ready for entry"
          }
          icon={<CheckCircle2 className="h-4 w-4" />}
          accentColor="teal"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title={chartGeometry.useRevenue ? "Revenue trend (7 days)" : "Session volume (7 days)"}
            subtitle={
              user?.role === "SUPER_ADMIN"
                ? "Session telemetry requires organization context"
                : `${recentSessions.length} sessions recorded in the past 7 days`
            }
            action={
              <Link
                to="/reports"
                className="text-xs font-medium text-teal-600 hover:text-teal-700 inline-flex items-center gap-1"
              >
                Full reports <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <div className="p-5">
            {user?.role === "SUPER_ADMIN" ? (
              <p className="py-10 text-center text-xs text-slate-500">
                Sign in with an organization account to inspect lot-level session trends.
              </p>
            ) : (
              <div>
                <svg
                  viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
                  className="h-44 w-full overflow-visible"
                  role="img"
                  aria-label="7-day activity chart"
                >
                  <defs>
                    <linearGradient id="parkflowArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0D9488" stopOpacity="0.24" />
                      <stop offset="100%" stopColor="#0D9488" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>
                  {[0.25, 0.5, 0.75].map((ratio) => (
                    <line
                      key={ratio}
                      x1="18"
                      x2={chartGeometry.width - 18}
                      y1={18 + ratio * (chartGeometry.height - 36)}
                      y2={18 + ratio * (chartGeometry.height - 36)}
                      stroke="#E2E8F0"
                      strokeDasharray="3 3"
                    />
                  ))}
                  {chartGeometry.areaPath && (
                    <path d={chartGeometry.areaPath} fill="url(#parkflowArea)" />
                  )}
                  {chartGeometry.linePath && (
                    <path
                      d={chartGeometry.linePath}
                      fill="none"
                      stroke="#0D9488"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {chartGeometry.points.map((p, idx) => (
                    <g key={idx}>
                      <circle cx={p.x} cy={p.y} r="4" fill="#FFFFFF" stroke="#0D9488" strokeWidth="2.5" />
                      <text
                        x={p.x}
                        y={chartGeometry.height - 2}
                        textAnchor="middle"
                        className="fill-slate-400 text-[10px]"
                      >
                        {p.label}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
            )}
          </div>
        </Card>

        {/* Capacity Breakdown Donut */}
        <Card>
          <CardHeader title="Capacity breakdown" subtitle="Across accessible locations" />
          <div className="p-5 flex flex-col justify-between gap-5">
            <div className="flex items-center gap-5">
              <div className="relative h-28 w-28 shrink-0">
                <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
                  <circle
                    cx="50"
                    cy="50"
                    r={donutRadius}
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth="10"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r={donutRadius}
                    fill="none"
                    stroke="#0D9488"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={donutCircumference}
                    strokeDashoffset={donutDashOffset}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xl font-bold text-slate-900">{occupancyPct}%</span>
                  <span className="text-[10px] text-slate-500">occupied</span>
                </div>
              </div>

              <div className="flex-1 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-600">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    Occupied
                  </span>
                  <span className="font-semibold text-slate-900">{capacity.occupied}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-600">
                    <span className="h-2 w-2 rounded-full bg-teal-500" />
                    Available
                  </span>
                  <span className="font-semibold text-slate-900">{capacity.available}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-600">
                    <span className="h-2 w-2 rounded-full bg-slate-400" />
                    Out of service
                  </span>
                  <span className="font-semibold text-slate-900">{capacity.outOfService}</span>
                </div>
              </div>
            </div>

            <Link
              to="/locations"
              className="inline-flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-teal-700 hover:bg-teal-50/50 transition-colors"
            >
              <span>Inspect slot grid</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>
      </div>

      {/* Location Performance Table */}
      <Card>
        <CardHeader
          title="Location performance"
          subtitle="Real-time slot occupancy across your parking facilities"
          action={
            <Link to="/locations">
              <Button variant="outline" size="sm">
                Manage locations
              </Button>
            </Link>
          }
        />

        {lots.length === 0 && !lotsLoading ? (
          <div className="p-6">
            <EmptyState
              icon={<MapPin className="h-6 w-6" />}
              title="No parking locations yet"
              description={
                permissions.canManageLots
                  ? "Create your first parking location and generate slots to begin vehicle check-ins."
                  : "No parking lots are currently assigned to your account."
              }
              action={
                permissions.canManageLots ? (
                  <Link to="/locations">
                    <Button icon={<Plus className="h-4 w-4" />}>Add parking location</Button>
                  </Link>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">Location</th>
                  <th className="px-5 py-3">Occupied</th>
                  <th className="px-5 py-3">Available</th>
                  <th className="px-5 py-3">Utilization</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lots.map((lot) => {
                  const pct =
                    lot.slotCounts.total > 0
                      ? Math.round((lot.slotCounts.occupied / lot.slotCounts.total) * 100)
                      : 0
                  return (
                    <tr key={lot.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <Link
                          to="/locations"
                          className="font-semibold text-slate-900 hover:text-teal-700"
                        >
                          {lot.name}
                        </Link>
                        {lot.address && (
                          <p className="text-[11px] text-slate-500">{lot.address}</p>
                        )}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-slate-700">
                        {lot.slotCounts.occupied} / {lot.slotCounts.total}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-teal-700">
                        {lot.slotCounts.available}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-[#0D9488]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-medium text-slate-700">{pct}%</span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge
                          label={lot.status === "ACTIVE" ? "Active" : "Inactive"}
                          tone={lot.status === "ACTIVE" ? "teal" : "slate"}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
