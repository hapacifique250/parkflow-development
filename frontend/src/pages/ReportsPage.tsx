import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react"
import { BarChart3, Download, Filter } from "lucide-react"
import { Card, CardHeader, KpiCard } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { EmptyState, PageHeader } from "@/components/ui/PageHeader"
import { useAuth } from "@/context/AuthContext"
import { useLots } from "@/context/LotContext"
import { useToast } from "@/context/ToastContext"
import { sessionsService } from "@/services/sessions.service"
import { ApiClientError } from "@/services/api"
import { downloadCsv, formatCurrency, VEHICLE_TYPE_LABELS } from "@/lib/format"
import type { SessionListView, VehicleType } from "@/types/api"

function toDateInput(d: Date): string {
  return d.toISOString().slice(0, 10)
}

export function ReportsPage() {
  const { user } = useAuth()
  const { lots } = useLots()
  const toast = useToast()

  const currency = user?.organization?.currency || "RWF"

  const [lotId, setLotId] = useState("")
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() - 6)
    return toDateInput(d)
  })
  const [toDate, setToDate] = useState(() => toDateInput(new Date()))
  const [sessions, setSessions] = useState<SessionListView[]>([])
  const [loading, setLoading] = useState(false)

  const loadReport = useCallback(async () => {
    setLoading(true)
    try {
      const res = await sessionsService.search({
        ...(lotId ? { lotId } : {}),
        from: new Date(`${fromDate}T00:00:00`).toISOString(),
        to: new Date(`${toDate}T23:59:59`).toISOString(),
        page: 1,
        pageSize: 100,
      })
      setSessions(res.sessions)
    } catch (err) {
      toast.error(
        "Failed to generate report",
        err instanceof ApiClientError ? err.message : undefined
      )
    } finally {
      setLoading(false)
    }
  }, [lotId, fromDate, toDate, toast])

  useEffect(() => {
    void Promise.resolve().then(() => loadReport())
  }, [loadReport])

  const summary = useMemo(() => {
    const completed = sessions.filter((s) => s.status === "COMPLETED")
    const totalRevenue = completed.reduce((sum, s) => sum + (s.amountDue ?? 0), 0)
    const avgDuration =
      completed.length > 0
        ? Math.round(
            completed.reduce((sum, s) => sum + (s.durationMinutes ?? 0), 0) / completed.length
          )
        : 0

    const selectedLots = lotId ? lots.filter((l) => l.id === lotId) : lots
    const totalSlots = selectedLots.reduce((sum, l) => sum + l.slotCounts.total, 0)
    const occupiedSlots = selectedLots.reduce((sum, l) => sum + l.slotCounts.occupied, 0)
    const occupancyRate = totalSlots > 0 ? Math.round((occupiedSlots / totalSlots) * 100) : 0

    // Group by calendar date for vertical bar chart
    const dailyMap = new Map<string, { label: string; revenue: number; count: number }>()
    for (const s of sessions) {
      const key = new Date(s.entryTime).toISOString().slice(0, 10)
      const label = new Date(s.entryTime).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      })
      const existing = dailyMap.get(key) ?? { label, revenue: 0, count: 0 }
      existing.count += 1
      if (s.status === "COMPLETED" && s.amountDue) {
        existing.revenue += s.amountDue
      }
      dailyMap.set(key, existing)
    }
    const dailyBars = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, val]) => val)

    // Breakdown by vehicle type
    const byType: Record<VehicleType, { count: number; revenue: number }> = {
      CAR: { count: 0, revenue: 0 },
      MOTORCYCLE: { count: 0, revenue: 0 },
      TRUCK: { count: 0, revenue: 0 },
      OTHER: { count: 0, revenue: 0 },
    }
    for (const s of sessions) {
      const bucket = byType[s.vehicle.vehicleType]
      bucket.count += 1
      if (s.status === "COMPLETED" && s.amountDue) {
        bucket.revenue += s.amountDue
      }
    }

    return {
      totalRevenue,
      completedCount: completed.length,
      avgDuration,
      occupancyRate,
      dailyBars,
      byType,
    }
  }, [sessions, lots, lotId])

  const maxBarValue = Math.max(
    1,
    ...summary.dailyBars.map((b) => (b.revenue > 0 ? b.revenue : b.count))
  )

  const handleApply = (e: FormEvent) => {
    e.preventDefault()
    void loadReport()
  }

  const handleExport = () => {
    if (sessions.length === 0) return
    downloadCsv(
      `parkflow-report-${fromDate}-to-${toDate}.csv`,
      [
        "Ticket Number",
        "Plate Number",
        "Vehicle Type",
        "Location",
        "Slot",
        "Entry Time",
        "Exit Time",
        "Duration Minutes",
        "Amount Due",
        "Currency",
        "Status",
      ],
      sessions.map((s) => [
        s.ticketNumber,
        s.vehicle.plateNumber,
        s.vehicle.vehicleType,
        s.lot.name,
        s.slot.slotNumber,
        s.entryTime,
        s.exitTime,
        s.durationMinutes ?? s.elapsedMinutes,
        s.amountDue ?? "",
        s.currency ?? currency,
        s.status,
      ])
    )
    toast.success("Report exported", `Downloaded ${sessions.length} session records.`)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="ANALYTICS & EXPORTS"
        title="Reports"
        subtitle="Operational metrics, completed session revenue, and CSV exports."
        actions={
          <Button
            icon={<Download className="h-4 w-4" />}
            disabled={sessions.length === 0}
            onClick={handleExport}
          >
            Export CSV
          </Button>
        }
      />

      {/* Filter Bar */}
      <Card className="p-4">
        <form onSubmit={handleApply} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <select
            aria-label="Parking location"
            value={lotId}
            onChange={(e) => setLotId(e.target.value)}
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-teal-500 focus:outline-none"
          >
            <option value="">All locations</option>
            {lots.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            aria-label="From date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-teal-500 focus:outline-none"
            required
          />
          <input
            type="date"
            aria-label="To date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-teal-500 focus:outline-none"
            required
          />
          <Button type="submit" loading={loading} icon={<Filter className="h-4 w-4" />}>
            Update report
          </Button>
        </form>
      </Card>

      {/* Top 3 KPI cards (matching Figma Reports screen) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          label="Completed session revenue"
          value={formatCurrency(summary.totalRevenue, currency)}
          hint={`${summary.completedCount} completed sessions in range`}
          accentColor="teal"
        />
        <KpiCard
          label="Current lot occupancy"
          value={`${summary.occupancyRate}%`}
          hint={`Avg stay: ${summary.avgDuration}m`}
          accentColor="teal"
        />
        <KpiCard
          label="Total sessions in range"
          value={sessions.length}
          hint={`${fromDate} to ${toDate}`}
          accentColor="slate"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Daily activity"
            subtitle="Completed revenue or session count by entry date"
          />
          <div className="p-5">
            {summary.dailyBars.length === 0 ? (
              <EmptyState
                icon={<BarChart3 className="h-6 w-6" />}
                title="No activity in selected period"
                description="Try expanding your date range or selecting All locations."
              />
            ) : (
              <div className="flex h-52 items-end gap-3 pt-4">
                {summary.dailyBars.map((bar, idx) => {
                  const metric = bar.revenue > 0 ? bar.revenue : bar.count
                  const heightPct = Math.max(8, Math.round((metric / maxBarValue) * 100))
                  return (
                    <div key={idx} className="flex flex-1 flex-col items-center gap-2 min-w-0">
                      <span className="text-[10px] font-semibold text-slate-600 truncate">
                        {bar.revenue > 0 ? formatCurrency(bar.revenue, currency) : `${bar.count}`}
                      </span>
                      <div className="flex h-36 w-full items-end justify-center">
                        <div
                          className="w-full max-w-10 rounded-t-lg bg-[#0D9488] transition-all hover:bg-[#0F766E]"
                          style={{ height: `${heightPct}%` }}
                          title={`${bar.label}: ${bar.count} session(s), ${formatCurrency(
                            bar.revenue,
                            currency
                          )}`}
                        />
                      </div>
                      <span className="text-[11px] font-medium text-slate-500 truncate">
                        {bar.label}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Vehicle type mix" subtitle="Breakdown across range" />
          <div className="divide-y divide-slate-100 px-5">
            {(["CAR", "MOTORCYCLE", "TRUCK", "OTHER"] as VehicleType[]).map((type) => {
              const row = summary.byType[type]
              return (
                <div key={type} className="flex items-center justify-between py-3.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{VEHICLE_TYPE_LABELS[type]}</p>
                    <p className="text-[11px] text-slate-500">{row.count} visit(s)</p>
                  </div>
                  <span className="font-semibold text-teal-700">
                    {formatCurrency(row.revenue, currency)}
                  </span>
                </div>
              )
            })}
          </div>
        </Card>
      </div>
    </div>
  )
}
