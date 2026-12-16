import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react"
import { Link } from "react-router-dom"
import {
  CreditCard,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Receipt,
  RefreshCw,
  Info,
  Smartphone,
} from "lucide-react"
import { Card, CardHeader, KpiCard } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { StatusBadge } from "@/components/ui/Badge"
import { Input, Select, Textarea } from "@/components/ui/Input"
import { Modal } from "@/components/ui/Modal"
import { EmptyState, PageHeader } from "@/components/ui/PageHeader"
import { DigitalReceiptModal } from "@/components/ui/DigitalReceiptModal"
import { PaymentReceiptModal } from "@/components/payments/PaymentReceiptModal"
import { useAuth } from "@/context/AuthContext"
import { useLots } from "@/context/LotContext"
import { useToast } from "@/context/ToastContext"
import { sessionsService } from "@/services/sessions.service"
import { paymentsService } from "@/services/payments.service"
import { ApiClientError } from "@/services/api"
import {
  formatCurrency,
  formatDateTime,
  formatDuration,
  SESSION_STATUS_META,
} from "@/lib/format"
import type {
  PaymentReceiptView,
  PaymentStatus,
  PaymentView,
  SessionListView,
  SessionStatus,
  SessionView,
} from "@/types/api"

type SettlementFilter = "ALL" | "PENDING" | "COMPLETED" | "FAILED"

export function PaymentsPage() {
  const { user, permissions } = useAuth()
  const { lots, refreshLots } = useLots()
  const toast = useToast()

  const currency = user?.organization?.currency || "RWF"

  const [lotId, setLotId] = useState("")
  const [filter, setFilter] = useState<SettlementFilter>("ALL")
  const [sessions, setSessions] = useState<SessionListView[]>([])
  const [loading, setLoading] = useState(false)

  const [paymentStatusFilter, setPaymentStatusFilter] = useState<PaymentStatus | "">("")
  const [paymentPage, setPaymentPage] = useState(1)
  const [payments, setPayments] = useState<PaymentView[]>([])
  const [paymentPagination, setPaymentPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0,
    hasNext: false,
    hasPrev: false,
  })
  const [loadingPayments, setLoadingPayments] = useState(false)
  const [paymentLoadError, setPaymentLoadError] = useState<string | null>(null)
  const [selectedPayment, setSelectedPayment] = useState<PaymentView | null>(null)
  const [loadingPaymentDetail, setLoadingPaymentDetail] = useState(false)
  const [paymentReceipt, setPaymentReceipt] = useState<PaymentReceiptView | null>(null)
  const [checkingPaymentId, setCheckingPaymentId] = useState<string | null>(null)

  // Manual settlement modal
  const [settlingTarget, setSettlingTarget] = useState<SessionListView | null>(null)
  const [reason, setReason] = useState("Cash payment collected and verified")
  const [submitting, setSubmitting] = useState(false)
  const [payingTarget, setPayingTarget] = useState<SessionListView | null>(null)
  const [paymentPhone, setPaymentPhone] = useState("")
  const [payerMessage, setPayerMessage] = useState("")
  const [startingPayment, setStartingPayment] = useState(false)
  const [initiationError, setInitiationError] = useState<string | null>(null)

  // Receipt modal
  const [receiptSession, setReceiptSession] = useState<SessionView | null>(null)
  const [loadingReceipt, setLoadingReceipt] = useState(false)

  const loadSettlements = useCallback(async () => {
    setLoading(true)
    try {
      const statusParam: SessionStatus | undefined =
        filter === "COMPLETED"
          ? "COMPLETED"
          : filter === "PENDING"
            ? "EXIT_PENDING"
            : filter === "FAILED"
              ? "PAYMENT_FAILED"
              : undefined

      const res = await sessionsService.search({
        ...(lotId ? { lotId } : {}),
        ...(statusParam ? { status: statusParam } : {}),
        page: 1,
        pageSize: 50,
      })

      const relevant = res.sessions.filter((s) =>
        filter === "ALL"
          ? s.status === "COMPLETED" ||
            s.status === "EXIT_PENDING" ||
            s.status === "PAYMENT_PENDING" ||
            s.status === "PAYMENT_FAILED" ||
            s.status === "DISPUTED"
          : true
      )
      setSessions(relevant)
    } catch (err) {
      toast.error(
        "Failed to load settlement records",
        err instanceof ApiClientError ? err.message : undefined
      )
    } finally {
      setLoading(false)
    }
  }, [lotId, filter, toast])

  useEffect(() => {
    void Promise.resolve().then(() => loadSettlements())
  }, [loadSettlements])

  const loadPayments = useCallback(async () => {
    setLoadingPayments(true)
    setPaymentLoadError(null)
    try {
      const result = await paymentsService.listMine({
        page: paymentPage,
        pageSize: 10,
        ...(paymentStatusFilter ? { status: paymentStatusFilter } : {}),
      })
      setPayments(result.payments)
      setPaymentPagination(result.pagination)
    } catch (err) {
      setPaymentLoadError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load payment transactions."
      )
    } finally {
      setLoadingPayments(false)
    }
  }, [paymentPage, paymentStatusFilter])

  useEffect(() => {
    void Promise.resolve().then(() => loadPayments())
  }, [loadPayments])

  const openPaymentDetails = async (paymentId: string) => {
    setLoadingPaymentDetail(true)
    try {
      setSelectedPayment(await paymentsService.getById(paymentId))
    } catch (err) {
      toast.error(
        "Unable to load payment details",
        err instanceof ApiClientError ? err.message : undefined
      )
    } finally {
      setLoadingPaymentDetail(false)
    }
  }

  const verifyPayment = async (paymentId: string) => {
    setCheckingPaymentId(paymentId)
    try {
      const result = await paymentsService.checkStatus(paymentId)
      setPayments((current) =>
        current.map((payment) =>
          payment.id === result.payment.id ? result.payment : payment
        )
      )
      setSelectedPayment((current) =>
        current?.id === result.payment.id ? result.payment : current
      )
      if (result.payment.status === "SUCCESSFUL") {
        setSelectedPayment(null)
        toast.success("Payment confirmed", "The backend verified payment with MTN MoMo.")
        if (result.receipt) {
          setPaymentReceipt(result.receipt)
        } else {
          try {
            setPaymentReceipt(await paymentsService.getReceipt(paymentId))
          } catch (err) {
            toast.error(
              "Payment confirmed; receipt unavailable",
              err instanceof ApiClientError ? err.message : undefined
            )
          }
        }
      } else if (result.payment.status === "FAILED") {
        toast.error(
          "Payment failed",
          result.payment.failureReason || "MTN MoMo did not confirm the payment."
        )
      } else {
        toast.info("Payment still pending", "The customer must approve the prompt on their handset.")
      }
      await Promise.all([loadPayments(), loadSettlements(), refreshLots()])
    } catch (err) {
      toast.error(
        "Unable to verify payment",
        err instanceof ApiClientError ? err.message : undefined
      )
    } finally {
      setCheckingPaymentId(null)
    }
  }

  const stats = useMemo(() => {
    let completedAmount = 0
    let pendingAmount = 0
    let exceptionCount = 0
    for (const s of sessions) {
      if (s.status === "COMPLETED") {
        completedAmount += s.amountDue ?? 0
      } else if (s.status === "EXIT_PENDING" || s.status === "PAYMENT_PENDING") {
        pendingAmount += s.amountDue ?? 0
      } else if (s.status === "PAYMENT_FAILED" || s.status === "DISPUTED") {
        exceptionCount += 1
      }
    }
    return { completedAmount, pendingAmount, exceptionCount }
  }, [sessions])

  const openReceipt = async (sessionId: string) => {
    setLoadingReceipt(true)
    try {
      const full = await sessionsService.getById(sessionId)
      setReceiptSession(full)
    } catch (err) {
      toast.error(
        "Unable to load receipt",
        err instanceof ApiClientError ? err.message : undefined
      )
    } finally {
      setLoadingReceipt(false)
    }
  }

  const handleManualSettle = async (e: FormEvent) => {
    e.preventDefault()
    if (!settlingTarget) return
    setSubmitting(true)
    try {
      const updated = await sessionsService.completeManually(settlingTarget.id, reason)
      toast.success("Settlement recorded", `Slot ${updated.slot.slotNumber} released.`)
      setSettlingTarget(null)
      setReceiptSession(updated)
      await Promise.all([loadSettlements(), refreshLots()])
    } catch (err) {
      toast.error(
        "Settlement failed",
        err instanceof ApiClientError ? err.message : undefined
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleInitiatePayment = async (e: FormEvent) => {
    e.preventDefault()
    if (!payingTarget) return
    if (!paymentPhone.trim()) {
      setInitiationError("Enter the customer's MTN Mobile Money phone number.")
      return
    }

    setStartingPayment(true)
    setInitiationError(null)
    try {
      const payment = await paymentsService.initiate({
        parkingSessionId: payingTarget.id,
        phoneNumber: paymentPhone,
        payerMessage,
      })
      toast.info(
        "Payment request sent",
        `Approve ${formatCurrency(payment.amount, payment.currency)} on ${payment.maskedPhone}.`
      )
      setPayingTarget(null)
      setPaymentPhone("")
      setPayerMessage("")
      await Promise.all([loadPayments(), loadSettlements(), refreshLots()])
    } catch (err) {
      setInitiationError(
        err instanceof ApiClientError
          ? err.message
          : "Could not initiate MTN Mobile Money payment."
      )
    } finally {
      setStartingPayment(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="FINANCIAL SETTLEMENTS"
        title="Payments & settlements"
        subtitle="Track calculated exit charges, complete authorized settlements, and issue receipts."
        actions={
          <>
            <select
              aria-label="Filter by location"
              value={lotId}
              onChange={(e) => setLotId(e.target.value)}
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 focus:border-teal-500 focus:outline-none"
            >
              <option value="">All locations</option>
              {lots.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              icon={<RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />}
              onClick={() => void loadSettlements()}
            >
              Refresh
            </Button>
          </>
        }
      />

      <Card>
        <CardHeader
          title="MTN Mobile Money transactions"
          subtitle="Authenticated payment history for transactions you initiated"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label="Filter payment transactions by status"
                value={paymentStatusFilter}
                onChange={(event) => {
                  setPaymentPage(1)
                  setPaymentStatusFilter(event.target.value as PaymentStatus | "")
                }}
                className="h-9 min-w-36 text-xs"
              >
                <option value="">All statuses</option>
                <option value="PENDING">Pending</option>
                <option value="SUCCESSFUL">Successful</option>
                <option value="FAILED">Failed</option>
                <option value="CANCELLED">Cancelled</option>
                <option value="EXPIRED">Expired</option>
              </Select>
              <Button
                variant="outline"
                size="sm"
                icon={
                  <RefreshCw
                    className={loadingPayments ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
                  />
                }
                onClick={() => void loadPayments()}
              >
                Refresh
              </Button>
            </div>
          }
        />
        <div className="flex items-start gap-2 border-b border-slate-100 px-5 py-3 text-[11px] text-slate-600">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
          <p>
            MTN Mobile Money is the provider currently enabled by the backend. Payment state changes only after backend verification; pending transactions can be checked here.
          </p>
        </div>

        {paymentLoadError && (
          <div className="mx-5 mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{paymentLoadError}</span>
          </div>
        )}

        {loadingPayments && payments.length === 0 ? (
          <div className="flex min-h-32 items-center justify-center">
            <RefreshCw className="h-5 w-5 animate-spin text-teal-600" />
          </div>
        ) : payments.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Smartphone className="h-6 w-6" />}
              title="No payment transactions found"
              description="MTN Mobile Money requests initiated by your account will appear here."
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-5 py-3">Transaction</th>
                    <th className="px-5 py-3">Method / payer</th>
                    <th className="px-5 py-3">Amount</th>
                    <th className="px-5 py-3">Initiated</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((payment) => (
                    <tr key={payment.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <button
                          type="button"
                          onClick={() => void openPaymentDetails(payment.id)}
                          className="font-mono font-semibold text-teal-700 hover:underline"
                        >
                          {payment.id.slice(0, 8)}…
                        </button>
                        <Link
                          to={`/sessions/${payment.parkingSessionId}`}
                          className="mt-1 block text-[11px] text-slate-500 hover:text-teal-700 hover:underline"
                        >
                          View parking session
                        </Link>
                      </td>
                      <td className="px-5 py-3.5 text-slate-700">
                        <span className="font-medium">MTN Mobile Money</span>
                        <p className="mt-0.5 text-[11px] text-slate-500">{payment.maskedPhone}</p>
                      </td>
                      <td className="px-5 py-3.5 font-semibold text-slate-900">
                        {formatCurrency(payment.amount, payment.currency)}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {formatDateTime(payment.initiatedAt)}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge
                          label={payment.status.replace("_", " ")}
                          tone={
                            payment.status === "SUCCESSFUL"
                              ? "teal"
                              : payment.status === "PENDING"
                                ? "amber"
                                : payment.status === "FAILED"
                                  ? "red"
                                  : "slate"
                          }
                        />
                      </td>
                      <td className="space-x-1.5 whitespace-nowrap px-5 py-3.5 text-right">
                        {payment.status === "PENDING" && (
                          <Button
                            size="sm"
                            variant="outline"
                            loading={checkingPaymentId === payment.id}
                            onClick={() => void verifyPayment(payment.id)}
                          >
                            Check status
                          </Button>
                        )}
                        {payment.status === "SUCCESSFUL" && (
                          <Button
                            size="sm"
                            variant="outline"
                            loading={checkingPaymentId === payment.id}
                            onClick={async () => {
                              setCheckingPaymentId(payment.id)
                              try {
                                setPaymentReceipt(await paymentsService.getReceipt(payment.id))
                              } catch (err) {
                                toast.error(
                                  "Receipt unavailable",
                                  err instanceof ApiClientError ? err.message : undefined
                                )
                              } finally {
                                setCheckingPaymentId(null)
                              }
                            }}
                          >
                            Receipt
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={loadingPaymentDetail}
                          onClick={() => void openPaymentDetails(payment.id)}
                        >
                          Details
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
              <p className="text-[11px] text-slate-500">
                {paymentPagination.total} transaction(s) · Page {paymentPagination.page} of {Math.max(paymentPagination.totalPages, 1)}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!paymentPagination.hasPrev || loadingPayments}
                  onClick={() => setPaymentPage((page) => Math.max(1, page - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!paymentPagination.hasNext || loadingPayments}
                  onClick={() => setPaymentPage((page) => page + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      {/* KPI Cards (matching Figma Payments screen) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          label="Completed settlements"
          value={formatCurrency(stats.completedAmount, currency)}
          hint={`${sessions.filter((s) => s.status === "COMPLETED").length} settled session(s)`}
          icon={<CheckCircle2 className="h-4 w-4" />}
          accentColor="teal"
        />
        <KpiCard
          label="Pending exit settlement"
          value={formatCurrency(stats.pendingAmount, currency)}
          hint={`${sessions.filter((s) => s.status === "EXIT_PENDING" || s.status === "PAYMENT_PENDING").length} awaiting completion`}
          icon={<Clock className="h-4 w-4" />}
          accentColor="amber"
        />
        <KpiCard
          label="Failed / disputed"
          value={stats.exceptionCount}
          hint="Requires manager intervention"
          icon={<AlertTriangle className="h-4 w-4" />}
          accentColor={stats.exceptionCount > 0 ? "red" : "slate"}
        />
      </div>

      <Card>
        <CardHeader
          title="Settlement ledger"
          subtitle="Real backend session charges and receipts"
          action={
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "ALL", label: "All" },
                  { id: "PENDING", label: "Exit Pending" },
                  { id: "COMPLETED", label: "Completed" },
                  { id: "FAILED", label: "Failed" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={
                    filter === tab.id
                      ? "rounded-lg bg-[#0D9488] px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                      : "rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                  }
                >
                  {tab.label}
                </button>
              ))}
            </div>
          }
        />

        {sessions.length === 0 && !loading ? (
          <div className="p-6">
            <EmptyState
              icon={<CreditCard className="h-6 w-6" />}
              title="No settlement records yet"
              description="Calculated fees appear here once vehicles undergo exit checkout."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">Ticket / Plate</th>
                  <th className="px-5 py-3">Location / Slot</th>
                  <th className="px-5 py-3">Exit time</th>
                  <th className="px-5 py-3">Duration</th>
                  <th className="px-5 py-3">Amount</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sessions.map((s) => {
                  const meta = SESSION_STATUS_META[s.status]
                  const canSettle =
                    permissions.canManualOverride &&
                    (s.status === "EXIT_PENDING" ||
                      s.status === "PAYMENT_FAILED" ||
                      s.status === "DISPUTED")
                  const canPay =
                    (s.status === "EXIT_PENDING" || s.status === "PAYMENT_FAILED") &&
                    (s.amountDue ?? 0) > 0
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <Link
                          to={`/sessions/${s.id}`}
                          className="font-mono font-semibold text-teal-700 hover:underline"
                        >
                          {s.ticketNumber}
                        </Link>
                        <p className="font-semibold text-slate-900">{s.vehicle.plateNumber}</p>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {s.lot.name} · {s.slot.slotNumber}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {formatDateTime(s.exitTime)}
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
                      <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-1.5">
                        {canPay && (
                          <Button
                            size="sm"
                            variant="outline"
                            icon={<Smartphone className="h-3.5 w-3.5" />}
                            onClick={() => {
                              setPaymentPhone(s.vehicle.ownerPhone || "")
                              setPayerMessage("")
                              setInitiationError(null)
                              setPayingTarget(s)
                            }}
                          >
                            MTN Pay
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={loadingReceipt}
                          icon={<Receipt className="h-3.5 w-3.5" />}
                          onClick={() => void openReceipt(s.id)}
                        >
                          Receipt
                        </Button>
                        {canSettle && (
                          <Button
                            size="sm"
                            onClick={() => {
                              setReason("Cash payment collected and verified")
                              setSettlingTarget(s)
                            }}
                          >
                            Settle
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Authorized Settlement Modal */}
      <Modal
        open={Boolean(settlingTarget)}
        onClose={() => setSettlingTarget(null)}
        eyebrow="SETTLEMENT CONFIRMATION"
        title={
          settlingTarget
            ? `Settle ${settlingTarget.ticketNumber}`
            : "Settle session"
        }
        subtitle={
          settlingTarget
            ? `${settlingTarget.vehicle.plateNumber} · Amount due: ${formatCurrency(
                settlingTarget.amountDue ?? 0,
                settlingTarget.currency || currency
              )}`
            : undefined
        }
      >
        <form onSubmit={handleManualSettle} className="space-y-4">
          <Textarea
            label="Settlement / receipt note (min 5 chars)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            minLength={5}
            maxLength={500}
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSettlingTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting} disabled={reason.trim().length < 5}>
              Confirm settlement &amp; release slot
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(payingTarget)}
        onClose={() => setPayingTarget(null)}
        eyebrow="MTN MOBILE MONEY"
        title={payingTarget ? `Pay ticket ${payingTarget.ticketNumber}` : "Initiate payment"}
        subtitle={
          payingTarget
            ? `${payingTarget.vehicle.plateNumber} · ${payingTarget.lot.name} · ${formatCurrency(payingTarget.amountDue, payingTarget.currency || currency)}`
            : undefined
        }
      >
        <form onSubmit={handleInitiatePayment} className="space-y-4">
          <div className="rounded-xl border border-yellow-200 bg-yellow-50/70 p-3 text-xs text-yellow-900">
            <p className="font-semibold">Available payment method: MTN Mobile Money</p>
            <p className="mt-1">
              The amount is fixed by the backend session calculation. The customer must approve the request on their handset.
            </p>
          </div>
          {initiationError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{initiationError}</span>
            </div>
          )}
          <Input
            label="Customer MTN phone number"
            type="tel"
            autoComplete="tel"
            placeholder="0788123456"
            value={paymentPhone}
            onChange={(event) => setPaymentPhone(event.target.value)}
            maxLength={20}
            required
          />
          <Input
            label="Payment message (optional)"
            placeholder={payingTarget ? `Parking fee · ${payingTarget.ticketNumber}` : ""}
            value={payerMessage}
            onChange={(event) => setPayerMessage(event.target.value)}
            maxLength={100}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPayingTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={startingPayment} disabled={!paymentPhone.trim()}>
              Send payment request
            </Button>
          </div>
        </form>
      </Modal>

      <DigitalReceiptModal
        open={Boolean(receiptSession)}
        onClose={() => setReceiptSession(null)}
        session={receiptSession}
      />
      <Modal
        open={Boolean(selectedPayment)}
        onClose={() => setSelectedPayment(null)}
        eyebrow="PAYMENT DETAILS"
        title={selectedPayment ? `Transaction ${selectedPayment.id.slice(0, 8)}` : "Payment details"}
        subtitle="Provider transaction details returned by the ParkFlow backend."
      >
        {selectedPayment && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  {formatCurrency(selectedPayment.amount, selectedPayment.currency)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  MTN Mobile Money · {selectedPayment.maskedPhone}
                </p>
              </div>
              <StatusBadge
                label={selectedPayment.status.replace("_", " ")}
                tone={selectedPayment.status === "SUCCESSFUL" ? "teal" : selectedPayment.status === "PENDING" ? "amber" : selectedPayment.status === "FAILED" ? "red" : "slate"}
              />
            </div>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Initiated</dt>
                <dd className="text-right font-medium text-slate-900">{formatDateTime(selectedPayment.initiatedAt)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Completed</dt>
                <dd className="text-right font-medium text-slate-900">{formatDateTime(selectedPayment.completedAt)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">ParkFlow provider reference</dt>
                <dd className="break-all text-right font-mono text-slate-900">{selectedPayment.providerReference}</dd>
              </div>
              {selectedPayment.externalTransactionId && (
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Provider transaction ID</dt>
                  <dd className="break-all text-right font-mono text-slate-900">{selectedPayment.externalTransactionId}</dd>
                </div>
              )}
              {selectedPayment.failureReason && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
                  {selectedPayment.failureReason}
                </div>
              )}
            </dl>
            <div className="flex flex-wrap justify-end gap-2">
              {selectedPayment.status === "PENDING" && (
                <Button
                  variant="outline"
                  loading={checkingPaymentId === selectedPayment.id}
                  onClick={() => void verifyPayment(selectedPayment.id)}
                >
                  Check with provider
                </Button>
              )}
              {selectedPayment.status === "SUCCESSFUL" && (
                <Button
                  variant="outline"
                  loading={checkingPaymentId === selectedPayment.id}
                  onClick={async () => {
                    try {
                      setPaymentReceipt(await paymentsService.getReceipt(selectedPayment.id))
                    } catch (err) {
                      toast.error(
                        "Receipt unavailable",
                        err instanceof ApiClientError ? err.message : undefined
                      )
                    }
                  }}
                >
                  View official receipt
                </Button>
              )}
              <Button variant="outline" onClick={() => setSelectedPayment(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
      <PaymentReceiptModal
        open={Boolean(paymentReceipt)}
        receipt={paymentReceipt}
        onClose={() => setPaymentReceipt(null)}
      />
    </div>
  )
}
