import { Printer, Receipt } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Modal } from "@/components/ui/Modal"
import { formatCurrency, formatDateTime } from "@/lib/format"
import type { PaymentReceiptView } from "@/types/api"

export function PaymentReceiptModal({
  open,
  receipt,
  onClose,
}: {
  open: boolean
  receipt: PaymentReceiptView | null
  onClose: () => void
}) {
  if (!receipt) return null

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="OFFICIAL PAYMENT RECEIPT"
      title={receipt.receiptNumber}
      subtitle="Payment confirmation issued by ParkFlow"
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Amount paid
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {formatCurrency(receipt.amount, receipt.currency)}
              </p>
            </div>
            <Receipt className="h-5 w-5 text-teal-700" />
          </div>
          <dl className="mt-4 space-y-2 border-t border-slate-200 pt-3 text-xs">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Payment method</dt>
              <dd className="font-semibold text-slate-900">MTN Mobile Money</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Payer</dt>
              <dd className="font-medium text-slate-900">{receipt.maskedPhone}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Transaction reference</dt>
              <dd className="break-all text-right font-mono font-medium text-slate-900">
                {receipt.transactionReference}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Issued</dt>
              <dd className="text-right font-medium text-slate-900">
                {formatDateTime(receipt.issuedAt)}
              </dd>
            </div>
          </dl>
        </div>
        <div className="no-print flex justify-end gap-2">
          <Button
            variant="outline"
            icon={<Printer className="h-4 w-4" />}
            onClick={() => window.print()}
          >
            Print receipt
          </Button>
          <Button onClick={onClose}>Done</Button>
        </div>
      </div>
    </Modal>
  )
}
