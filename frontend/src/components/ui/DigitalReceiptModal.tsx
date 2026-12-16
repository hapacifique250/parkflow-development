import { QRCodeSVG } from "qrcode.react"
import { Printer, CheckCircle2, Clock } from "lucide-react"
import { Modal } from "@/components/ui/Modal"
import { Button } from "@/components/ui/Button"
import { StatusBadge } from "@/components/ui/Badge"
import {
  formatCurrency,
  formatDateTime,
  formatDuration,
  SESSION_STATUS_META,
} from "@/lib/format"
import type { SessionView } from "@/types/api"

export function DigitalReceiptModal({
  open,
  onClose,
  session,
  qrPayload,
}: {
  open: boolean
  onClose: () => void
  session: SessionView | null
  qrPayload?: string
}) {
  if (!session) return null

  const statusMeta = SESSION_STATUS_META[session.status]
  const qrValue = qrPayload || session.ticketNumber
  const currency = session.currency || "RWF"

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="DIGITAL TICKET & RECEIPT"
      title={session.status === "COMPLETED" ? "Digital receipt" : "Digital parking ticket"}
      subtitle={`Ticket ${session.ticketNumber}`}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {session.status === "COMPLETED" ? "Settled Amount" : "Amount Due"}
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {session.amountDue !== null
                  ? formatCurrency(session.amountDue, currency)
                  : "Accruing"}
              </p>
            </div>
            <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
          </div>

          <div className="mt-4 space-y-2 border-t border-slate-200 pt-3 text-xs">
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Ticket number</span>
              <span className="font-mono font-semibold text-slate-900">{session.ticketNumber}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Plate number</span>
              <span className="font-semibold text-slate-900">{session.vehicle.plateNumber}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Location &amp; slot</span>
              <span className="font-medium text-slate-900">
                {session.lot.name} · {session.slot.slotNumber}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Entry time</span>
              <span className="font-medium text-slate-900">{formatDateTime(session.entryTime)}</span>
            </div>
            {session.exitTime && (
              <div className="flex justify-between gap-4">
                <span className="text-slate-500">Exit time</span>
                <span className="font-medium text-slate-900">{formatDateTime(session.exitTime)}</span>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Duration</span>
              <span className="font-medium text-slate-900">
                {formatDuration(session.durationMinutes ?? session.elapsedMinutes)}
              </span>
            </div>
            {session.closeReason && (
              <div className="flex justify-between gap-4">
                <span className="text-slate-500">Settlement note</span>
                <span className="text-right font-medium text-slate-900">{session.closeReason}</span>
              </div>
            )}
          </div>

          {/* QR Code */}
          <div className="mt-4 flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-3">
            <div className="shrink-0 rounded-lg border border-slate-100 p-1.5 bg-white">
              <QRCodeSVG value={qrValue} size={76} level="M" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900">Quick Exit QR</p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Present this QR or ticket number at exit for instant session lookup.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600">
          {session.status === "COMPLETED" ? (
            <>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600" />
              <span>Session completed and parking slot released.</span>
            </>
          ) : (
            <>
              <Clock className="h-4 w-4 shrink-0 text-amber-600" />
              <span>Slot remains occupied until session is completed.</span>
            </>
          )}
        </div>

        <div className="no-print flex items-center justify-end gap-2">
          <Button variant="outline" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
            Print receipt
          </Button>
          <Button onClick={onClose}>Done</Button>
        </div>
      </div>
    </Modal>
  )
}
