import { useCallback, useEffect, useState, type FormEvent } from "react"
import { Link } from "react-router-dom"
import { Download, History, Search } from "lucide-react"
import { Card, CardHeader } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { StatusBadge } from "@/components/ui/Badge"
import { EmptyState, PageHeader } from "@/components/ui/PageHeader"
import { useAuth } from "@/context/AuthContext"
import { useLots } from "@/context/LotContext"
import { useToast } from "@/context/ToastContext"
import { sessionsService } from "@/services/sessions.service"
import { ApiClientError } from "@/services/api"
import {
  downloadCsv,
  formatCurrency,
  formatDateTime,
  formatDuration,
  SESSION_STATUS_META,
} from "@/lib/format"
import type { PaginationMeta, SessionListView, SessionStatus } from "@/types/api"

export function HistoryPage() {
  const { user } = useAuth()
  const { lots } = useLots()
  const toast = useToast()

  const currency = user?.organization?.currency || "RWF"

  const [plate, setPlate] = useState("")
  const [ticket, setTicket] = useState("")
  const [phone, setPhone] = useState("")
  const [lotId, setLotId] = useState("")
  const [status, setStatus] = useState<"" | SessionStatus>("")
  const [fromDate, setFromDate] = useState("")
  const [toDate, setToDate] = useState("")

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

  const runSearch = useCallback(
    async (page = 1) => {
      setLoading(true)
      try {
        const res = await sessionsService.search({
          ...(plate.trim() ? { plate: plate.trim() } : {}),
          ...(ticket.trim() ? { ticket: ticket.trim() } : {}),
          ...(phone.trim() ? { phone: phone.trim() } : {}),
          ...(lotId ? { lotId } : {}),
          ...(status ? { status } : {}),
          ...(fromDate ? { from: new Date(`${fromDate}T00:00:00`).toISOString() } : {}),
          ...(toDate ? { to: new Date(`${toDate}T23:59:59`).toISOString() } : {}),
          page,
          pageSize: 20,
        })
        setSessions(res.sessions)
        setPagination(res.pagination)
      } catch (err) {
        toast.error(
          "Search failed",
          err instanceof ApiClientError ? err.message : undefined
        )
      } finally {
        setLoading(false)
      }
    },
    [plate, ticket, phone, lotId, status, fromDate, toDate, toast]
  )

  useEffect(() => {
    void Promise.resolve().then(() => runSearch(1))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    void runSearch(1)
  }

  const handleExport = () => {
    if (sessions.length === 0) return
    downloadCsv(
      `parkflow-history-page-${pagination.page}.csv`,
      [
        "Ticket Number",
        "Plate Number",
        "Vehicle Type",
        "Location",
        "Slot",
        "Entry Time",
        "Exit Time",
        "Duration (min)",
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
    toast.success("CSV exported", `Exported ${sessions.length} session row(s).`)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="OPERATIONAL ARCHIVE"
        title="Parking history"
        subtitle="Search completed, cancelled, and historical parking visits."
        actions={
          <Button
            variant="outline"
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
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            type="text"
            placeholder="Plate number (e.g. RAD 123 A)"
            value={plate}
            onChange={(e) => setPlate(e.target.value)}
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none"
          />
          <input
            type="text"
            placeholder="Ticket (e.g. PKG-...)"
            value={ticket}
            onChange={(e) => setTicket(e.target.value)}
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none"
          />
          <input
            type="text"
            placeholder="Customer phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none"
          />
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value as "" | SessionStatus)}
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-teal-500 focus:outline-none"
          >
            <option value="">All statuses</option>
            <option value="COMPLETED">Completed</option>
            <option value="ACTIVE">Active</option>
            <option value="EXIT_PENDING">Exit Pending</option>
            <option value="PAYMENT_PENDING">Payment Pending</option>
            <option value="PAYMENT_FAILED">Payment Failed</option>
            <option value="DISPUTED">Disputed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>

          <select
            aria-label="Filter by lot"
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
          />
          <input
            type="date"
            aria-label="To date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-teal-500 focus:outline-none"
          />

          <Button type="submit" loading={loading} icon={<Search className="h-4 w-4" />}>
            Search history
          </Button>
        </form>
      </Card>

      <Card>
        <CardHeader
          title="Recorded sessions"
          subtitle={`${pagination.total} total matching record(s)`}
        />
        {sessions.length === 0 && !loading ? (
          <div className="p-6">
            <EmptyState
              icon={<History className="h-6 w-6" />}
              title="No sessions match your filters"
              description="Adjust your date range, plate, ticket, or status filter and try again."
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-5 py-3">Ticket</th>
                    <th className="px-5 py-3">Plate</th>
                    <th className="px-5 py-3">Location / Slot</th>
                    <th className="px-5 py-3">Entry</th>
                    <th className="px-5 py-3">Duration</th>
                    <th className="px-5 py-3">Amount</th>
                    <th className="px-5 py-3">Status</th>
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
                            className="font-mono font-semibold text-teal-700 hover:underline"
                          >
                            {s.ticketNumber}
                          </Link>
                        </td>
                        <td className="px-5 py-3.5 font-semibold text-slate-900">
                          {s.vehicle.plateNumber}
                        </td>
                        <td className="px-5 py-3.5 text-slate-600">
                          {s.lot.name} · {s.slot.slotNumber}
                        </td>
                        <td className="px-5 py-3.5 text-slate-600">
                          {formatDateTime(s.entryTime)}
                        </td>
                        <td className="px-5 py-3.5 text-slate-700">
                          {formatDuration(s.durationMinutes ?? s.elapsedMinutes)}
                        </td>
                        <td className="px-5 py-3.5 font-semibold text-slate-900">
                          {s.amountDue !== null
                            ? formatCurrency(s.amountDue, s.currency || currency)
                            : "—"}
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge label={meta.label} tone={meta.tone} />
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
                    onClick={() => void runSearch(pagination.page - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!pagination.hasNext || loading}
                    onClick={() => void runSearch(pagination.page + 1)}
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
