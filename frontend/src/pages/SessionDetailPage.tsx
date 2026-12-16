import { useCallback, useEffect, useState, type FormEvent } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  LogOut as ExitIcon,
  Receipt,
  XCircle,
  AlertCircle,
} from "lucide-react"
import { Card, CardHeader, KpiCard } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { StatusBadge } from "@/components/ui/Badge"
import { Textarea } from "@/components/ui/Input"
import { Modal } from "@/components/ui/Modal"
import { DigitalReceiptModal } from "@/components/ui/DigitalReceiptModal"
import { useAuth } from "@/context/AuthContext"
import { useLots } from "@/context/LotContext"
import { useToast } from "@/context/ToastContext"
import { sessionsService } from "@/services/sessions.service"
import { ApiClientError } from "@/services/api"
import {
  formatCurrency,
  formatDateTime,
  formatDuration,
  SESSION_STATUS_META,
  VEHICLE_TYPE_LABELS,
} from "@/lib/format"
import type { PhotoView, SessionView } from "@/types/api"

function PhotoCard({ title, photo }: { title: string; photo: PhotoView | null }) {
  return (
    <Card>
      <CardHeader title={title} />
      <div className="p-4">
        {!photo ? (
          <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
            <Camera className="mb-1.5 h-5 w-5 text-slate-400" />
            <span>No photo captured yet</span>
          </div>
        ) : "deleted" in photo ? (
          <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-500">
            <span>Photo purged per retention policy</span>
          </div>
        ) : (
          <div className="space-y-2">
            <img
              src={photo.url}
              alt={title}
              className="h-52 w-full rounded-xl border border-slate-200 object-cover bg-slate-100"
            />
            <p className="text-[11px] text-slate-500">
              Captured {formatDateTime(photo.capturedAt)} · {photo.width}×{photo.height}px ·{" "}
              {Math.round(photo.byteSize / 1024)} KB
            </p>
          </div>
        )}
      </div>
    </Card>
  )
}

export function SessionDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { user, permissions } = useAuth()
  const { refreshLots } = useLots()
  const toast = useToast()
  const navigate = useNavigate()

  const [session, setSession] = useState<SessionView | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [receiptOpen, setReceiptOpen] = useState(false)
  const [actionModal, setActionModal] = useState<"complete" | "cancel" | null>(null)
  const [reason, setReason] = useState("")
  const [submitting, setSubmitting] = useState(false)

  const loadSession = useCallback(async () => {
    if (!id) return
    setLoading(true)
    setError(null)
    try {
      const data = await sessionsService.getById(id)
      setSession(data)
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load session.")
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void Promise.resolve().then(() => loadSession())
  }, [loadSession])

  const handleConfirmAction = async (e: FormEvent) => {
    e.preventDefault()
    if (!session || !actionModal) return
    setSubmitting(true)
    try {
      const updated =
        actionModal === "complete"
          ? await sessionsService.completeManually(session.id, reason)
          : await sessionsService.cancel(session.id, reason)
      setSession(updated)
      setActionModal(null)
      setReason("")
      toast.success(
        actionModal === "complete" ? "Session completed" : "Session cancelled",
        `Slot ${updated.slot.slotNumber} is now available.`
      )
      await refreshLots()
    } catch (err) {
      toast.error(
        "Action failed",
        err instanceof ApiClientError ? err.message : undefined
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Loading session details...
      </div>
    )
  }

  if (error || !session) {
    return (
      <div className="space-y-4">
        <Link
          to="/sessions"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to sessions
        </Link>
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error || "Session not found."}</span>
        </div>
      </div>
    )
  }

  const meta = SESSION_STATUS_META[session.status]
  const currency = session.currency || user?.organization?.currency || "RWF"
  const canCompleteManually =
    permissions.canManualOverride &&
    (session.status === "EXIT_PENDING" ||
      session.status === "PAYMENT_FAILED" ||
      session.status === "DISPUTED")
  const canCancel =
    permissions.canManualOverride &&
    (session.status === "ACTIVE" || session.status === "DISPUTED")

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
            aria-label="Go back"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-mono text-xl font-bold tracking-tight text-slate-900">
                Session {session.ticketNumber}
              </h1>
              <StatusBadge label={meta.label} tone={meta.tone} />
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {session.vehicle.plateNumber} · {session.lot.name} · Slot {session.slot.slotNumber}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            icon={<Receipt className="h-4 w-4" />}
            onClick={() => setReceiptOpen(true)}
          >
            Digital ticket / receipt
          </Button>

          {session.status === "ACTIVE" && permissions.canOperateEntryExit && (
            <Link to={`/attendant/exit?sessionId=${session.id}`}>
              <Button icon={<ExitIcon className="h-4 w-4" />}>Process exit</Button>
            </Link>
          )}

          {canCompleteManually && (
            <Button
              icon={<CheckCircle2 className="h-4 w-4" />}
              onClick={() => {
                setReason("Cash payment confirmed at exit desk")
                setActionModal("complete")
              }}
            >
              Complete &amp; release slot
            </Button>
          )}

          {canCancel && (
            <Button
              variant="outline"
              className="text-red-600 border-red-200 hover:bg-red-50"
              icon={<XCircle className="h-4 w-4" />}
              onClick={() => {
                setReason("")
                setActionModal("cancel")
              }}
            >
              Cancel session
            </Button>
          )}
        </div>
      </div>

      {/* Top 3 KPI tiles (matches Figma detail_session_detail.png) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          label="Amount due"
          value={
            session.amountDue !== null
              ? formatCurrency(session.amountDue, currency)
              : "Calculated at exit"
          }
          hint={session.status === "COMPLETED" ? "Settled" : "Server-controlled pricing"}
          icon={<Receipt className="h-4 w-4" />}
          accentColor="teal"
        />
        <KpiCard
          label="Duration"
          value={formatDuration(session.durationMinutes ?? session.elapsedMinutes)}
          hint={session.exitTime ? "Total parked duration" : "Elapsed since entry"}
          icon={<Clock className="h-4 w-4" />}
          accentColor="amber"
        />
        <KpiCard
          label="Assigned slot"
          value={session.slot.slotNumber}
          hint={session.lot.name}
          icon={<CheckCircle2 className="h-4 w-4" />}
          accentColor="slate"
        />
      </div>

      {/* Details + Photos */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader title="Visit details" subtitle="Immutable operational record" />
          <dl className="divide-y divide-slate-100 px-5 text-xs">
            <div className="flex justify-between py-3">
              <dt className="text-slate-500">Plate number</dt>
              <dd className="font-semibold text-slate-900">{session.vehicle.plateNumber}</dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-500">Vehicle type</dt>
              <dd className="font-medium text-slate-900">
                {VEHICLE_TYPE_LABELS[session.vehicle.vehicleType]}
              </dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-500">Customer phone</dt>
              <dd className="font-medium text-slate-900">
                {session.vehicle.ownerPhone || "Not provided"}
              </dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-500">Driver name</dt>
              <dd className="font-medium text-slate-900">
                {session.vehicle.ownerName || "Not provided"}
              </dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-500">Entry timestamp</dt>
              <dd className="font-medium text-slate-900">{formatDateTime(session.entryTime)}</dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-500">Exit timestamp</dt>
              <dd className="font-medium text-slate-900">{formatDateTime(session.exitTime)}</dd>
            </div>
            {session.closeReason && (
              <div className="py-3">
                <dt className="text-slate-500">Closure / override note</dt>
                <dd className="mt-1 font-medium text-slate-900">{session.closeReason}</dd>
              </div>
            )}
          </dl>
        </Card>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:col-span-2">
          <PhotoCard title="Entry photo evidence" photo={session.entryPhoto} />
          <PhotoCard title="Exit photo evidence" photo={session.exitPhoto} />
        </div>
      </div>

      {/* Complete / Cancel Modal */}
      <Modal
        open={Boolean(actionModal)}
        onClose={() => setActionModal(null)}
        eyebrow="AUTHORIZED OVERRIDE"
        title={actionModal === "complete" ? "Complete session manually" : "Cancel parking session"}
        subtitle={
          actionModal === "complete"
            ? "Finalizes the session, records an audit event, and releases the slot."
            : "Aborts this session with an audit trail reason and releases the slot."
        }
      >
        <form onSubmit={handleConfirmAction} className="space-y-4">
          <Textarea
            label="Audit reason (required, 5–500 chars)"
            placeholder={
              actionModal === "complete"
                ? "e.g. Cash collected and verified by shift manager"
                : "e.g. Duplicate entry created in error"
            }
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            minLength={5}
            maxLength={500}
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setActionModal(null)}>
              Back
            </Button>
            <Button
              type="submit"
              variant={actionModal === "cancel" ? "danger" : "primary"}
              loading={submitting}
              disabled={reason.trim().length < 5}
            >
              {actionModal === "complete" ? "Confirm completion" : "Confirm cancellation"}
            </Button>
          </div>
        </form>
      </Modal>

      <DigitalReceiptModal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        session={session}
      />
    </div>
  )
}
