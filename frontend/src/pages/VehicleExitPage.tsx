import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"
import { Link, useSearchParams } from "react-router-dom"
import {
  ArrowLeft,
  Search,
  QrCode,
  AlertCircle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Receipt,
  Smartphone,
} from "lucide-react"
import { Card } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { Input, Textarea } from "@/components/ui/Input"
import { StatusBadge } from "@/components/ui/Badge"
import { PhotoCapture } from "@/components/ui/PhotoCapture"
import { QrScannerModal } from "@/components/ui/QrScannerModal"
import { DigitalReceiptModal } from "@/components/ui/DigitalReceiptModal"
import { PaymentReceiptModal } from "@/components/payments/PaymentReceiptModal"
import { useAuth } from "@/context/AuthContext"
import { useLots } from "@/context/LotContext"
import { useToast } from "@/context/ToastContext"
import { useOnlineStatus } from "@/hooks/useOnlineStatus"
import { sessionsService } from "@/services/sessions.service"
import { paymentsService } from "@/services/payments.service"
import { ApiClientError } from "@/services/api"
import {
  formatCurrency,
  formatDateTime,
  formatDuration,
  SESSION_STATUS_META,
} from "@/lib/format"
import type { PreparedPhoto } from "@/lib/image"
import type {
  CheckoutResult,
  PaymentReceiptView,
  PaymentView,
  SessionListView,
  SessionView,
} from "@/types/api"

export function VehicleExitPage() {
  const [searchParams] = useSearchParams()
  const { permissions } = useAuth()
  const { selectedLotId, refreshLots } = useLots()
  const isOnline = useOnlineStatus()
  const toast = useToast()

  const initialQuery = searchParams.get("q") || ""
  const initialSessionId = searchParams.get("sessionId") || ""

  const [query, setQuery] = useState(initialQuery)
  const [searching, setSearching] = useState(false)
  const [candidates, setCandidates] = useState<SessionListView[]>([])
  const [selectedSession, setSelectedSession] = useState<SessionView | null>(null)
  const [exitPhoto, setExitPhoto] = useState<PreparedPhoto | null>(null)
  const [checkoutResult, setCheckoutResult] = useState<CheckoutResult | null>(null)

  const [checkingOut, setCheckingOut] = useState(false)
  const [settling, setSettling] = useState(false)
  const [settlementReason, setSettlementReason] = useState("Cash payment confirmed at exit desk")
  const [paymentPhone, setPaymentPhone] = useState("")
  const [payerMessage, setPayerMessage] = useState("")
  const [startingPayment, setStartingPayment] = useState(false)
  const [activePayment, setActivePayment] = useState<PaymentView | null>(null)
  const [paymentReceipt, setPaymentReceipt] = useState<PaymentReceiptView | null>(null)
  const [paymentReceiptOpen, setPaymentReceiptOpen] = useState(false)
  const [pollTimedOutFor, setPollTimedOutFor] = useState<string | null>(null)
  const [checkingPayment, setCheckingPayment] = useState(false)
  const [paymentError, setPaymentError] = useState<string | null>(null)
  const paymentCheckInFlight = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [qrOpen, setQrOpen] = useState(false)
  const [receiptOpen, setReceiptOpen] = useState(false)

  const loadSessionDetail = useCallback(async (sessionId: string) => {
    setError(null)
    try {
      const full = await sessionsService.getById(sessionId)
      setSelectedSession(full)
      setCheckoutResult(null)
      setPaymentPhone(full.vehicle.ownerPhone || "")
      setPayerMessage("")
      setActivePayment(null)
      setPaymentReceipt(null)
      setPaymentReceiptOpen(false)
      setPollTimedOutFor(null)
      setPaymentError(null)
      if (exitPhoto?.previewUrl) URL.revokeObjectURL(exitPhoto.previewUrl)
      setExitPhoto(null)
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not load session details.")
    }
  }, [exitPhoto])

  const loadCandidates = useCallback(
    async (searchText: string) => {
      setSearching(true)
      setError(null)
      try {
        const trimmed = searchText.trim()
        if (!trimmed) {
          const active = await sessionsService.listActive({
            ...(selectedLotId ? { lotId: selectedLotId } : {}),
            page: 1,
            pageSize: 10,
          })
          setCandidates(active.sessions)
          return
        }

        // Determine likely search parameter: ticket prefix PKG-, slot, or plate
        const isTicket = /^PKG-/i.test(trimmed)
        const isPhone = /^[+\d][\d\s-]{6,}$/.test(trimmed)
        const res = await sessionsService.search({
          ...(isTicket
            ? { ticket: trimmed.toUpperCase() }
            : isPhone
              ? { phone: trimmed }
              : { plate: trimmed }),
          page: 1,
          pageSize: 15,
        })
        setCandidates(res.sessions)
        if (res.sessions.length === 1) {
          await loadSessionDetail(res.sessions[0].id)
        }
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : "Search failed.")
      } finally {
        setSearching(false)
      }
    },
    [selectedLotId, loadSessionDetail]
  )

  useEffect(() => {
    void Promise.resolve().then(() => {
      if (initialSessionId) {
        void loadSessionDetail(initialSessionId)
      } else {
        void loadCandidates(initialQuery)
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSessionId])

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault()
    setSelectedSession(null)
    setCheckoutResult(null)
    void loadCandidates(query)
  }

  const handleCheckout = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedSession || !exitPhoto) return
    if (!isOnline) {
      setError("You are offline. Exit calculation requires an active server connection.")
      return
    }
    setError(null)
    setCheckingOut(true)
    try {
      const res = await sessionsService.checkout(selectedSession.id, exitPhoto.file)
      setSelectedSession(res.session)
      setCheckoutResult(res)
      if (res.autoCompleted) {
        toast.success("Session completed", "Zero fee within grace period — slot released.")
        await refreshLots()
      } else {
        toast.info("Exit calculated", `Amount due: ${formatCurrency(res.summary.amountDue, res.summary.currency || "RWF")}`)
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Checkout failed.")
    } finally {
      setCheckingOut(false)
    }
  }

  const handleManualSettlement = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedSession) return
    setError(null)
    setSettling(true)
    try {
      const updated = await sessionsService.completeManually(
        selectedSession.id,
        settlementReason
      )
      setSelectedSession(updated)
      toast.success("Session completed", `Slot ${updated.slot.slotNumber} released.`)
      await refreshLots()
      setReceiptOpen(true)
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not complete session.")
    } finally {
      setSettling(false)
    }
  }

  const verifyPayment = useCallback(async (paymentId: string) => {
    if (paymentCheckInFlight.current) return
    paymentCheckInFlight.current = true
    setCheckingPayment(true)
    setPaymentError(null)
    try {
      const result = await paymentsService.checkStatus(paymentId)
      setActivePayment(result.payment)

      if (result.payment.status === "SUCCESSFUL") {
        if (result.receipt) {
          setPaymentReceipt(result.receipt)
          setPaymentReceiptOpen(true)
        } else {
          try {
            const receipt = await paymentsService.getReceipt(paymentId)
            setPaymentReceipt(receipt)
            setPaymentReceiptOpen(true)
          } catch (err) {
            setPaymentError(
              err instanceof ApiClientError
                ? `Payment was confirmed, but its receipt could not be loaded: ${err.message}`
                : "Payment was confirmed, but its receipt could not be loaded."
            )
          }
        }
        toast.success("Payment confirmed", "MTN MoMo confirmed the payment and the session is complete.")
        try {
          const updatedSession = await sessionsService.getById(result.payment.parkingSessionId)
          setSelectedSession(updatedSession)
        } catch {
          setPaymentError("Payment was confirmed, but session details could not be refreshed.")
        }
        await refreshLots()
      } else if (result.payment.status === "FAILED") {
        toast.error("Payment not completed", result.payment.failureReason || "The provider reported that payment failed.")
        try {
          const updatedSession = await sessionsService.getById(result.payment.parkingSessionId)
          setSelectedSession(updatedSession)
        } catch {
          setPaymentError("The provider reported a failed payment, but session details could not be refreshed.")
        }
        await refreshLots()
      }
    } catch (err) {
      setPaymentError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to verify payment status with the backend."
      )
    } finally {
      paymentCheckInFlight.current = false
      setCheckingPayment(false)
    }
  }, [refreshLots, toast])

  const activePaymentId = activePayment?.id
  const activePaymentStatus = activePayment?.status

  useEffect(() => {
    if (
      !activePaymentId ||
      activePaymentStatus !== "PENDING" ||
      pollTimedOutFor === activePaymentId
    ) return
    let attempts = 0
    const timer = window.setInterval(() => {
      attempts += 1
      void verifyPayment(activePaymentId)
      if (attempts >= 12) {
        window.clearInterval(timer)
        setPollTimedOutFor(activePaymentId)
      }
    }, 5000)
    return () => window.clearInterval(timer)
  }, [activePaymentId, activePaymentStatus, pollTimedOutFor, verifyPayment])

  const handleInitiatePayment = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedSession) return
    if (!paymentPhone.trim()) {
      setPaymentError("Enter the customer's MTN Mobile Money phone number.")
      return
    }
    if (payerMessage.trim().length > 100) {
      setPaymentError("Payment message cannot exceed 100 characters.")
      return
    }
    setStartingPayment(true)
    setPaymentError(null)
    try {
      const payment = await paymentsService.initiate({
        parkingSessionId: selectedSession.id,
        phoneNumber: paymentPhone,
        payerMessage,
      })
      setActivePayment(payment)
      setPollTimedOutFor(null)
      toast.info(
        "Payment request sent",
        `Approve the ${formatCurrency(payment.amount, payment.currency)} request on ${payment.maskedPhone}.`
      )
      const updatedSession = await sessionsService.getById(selectedSession.id)
      setSelectedSession(updatedSession)
      await refreshLots()
    } catch (err) {
      setPaymentError(
        err instanceof ApiClientError ? err.message : "Could not initiate MTN MoMo payment."
      )
    } finally {
      setStartingPayment(false)
    }
  }

  const currency = selectedSession?.currency || checkoutResult?.summary.currency || "RWF"

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/attendant"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            aria-label="Back to desk"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-600">
              EXIT &amp; CHECKOUT
            </p>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Process vehicle exit
            </h1>
          </div>
        </div>
        <Button variant="outline" size="sm" icon={<QrCode className="h-4 w-4" />} onClick={() => setQrOpen(true)}>
          Scan QR
        </Button>
      </div>

      {/* Search bar */}
      <Card className="p-4">
        <form onSubmit={handleSearchSubmit} className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by plate (RAD 123 A), ticket (PKG-...), or phone"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>
          <Button type="submit" loading={searching}>
            Find session
          </Button>
        </form>
      </Card>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Selected Session Exit & Checkout Workflow */}
      {selectedSession ? (
        <Card className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <p className="font-mono text-xs font-semibold text-teal-700">
                {selectedSession.ticketNumber}
              </p>
              <h2 className="mt-0.5 text-xl font-bold text-slate-900">
                {selectedSession.vehicle.plateNumber}
              </h2>
              <p className="text-xs text-slate-500">
                {selectedSession.lot.name} · Slot {selectedSession.slot.slotNumber} ·{" "}
                {selectedSession.vehicle.vehicleType}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge
                label={SESSION_STATUS_META[selectedSession.status].label}
                tone={SESSION_STATUS_META[selectedSession.status].tone}
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSelectedSession(null)
                  setCheckoutResult(null)
                }}
              >
                Change
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-3">
            <div>
              <p className="text-slate-500">Entry time</p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {formatDateTime(selectedSession.entryTime)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">
                {selectedSession.exitTime ? "Exit time" : "Elapsed"}
              </p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {selectedSession.exitTime
                  ? formatDateTime(selectedSession.exitTime)
                  : formatDuration(selectedSession.elapsedMinutes)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Duration / Fee</p>
              <p className="mt-0.5 font-bold text-slate-900">
                {selectedSession.amountDue !== null
                  ? formatCurrency(selectedSession.amountDue, currency)
                  : formatDuration(selectedSession.elapsedMinutes)}
              </p>
            </div>
          </div>

          {/* Entry photo evidence */}
          {selectedSession.entryPhoto && !("deleted" in selectedSession.entryPhoto) && (
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-600">Entry photo evidence</p>
              <img
                src={selectedSession.entryPhoto.url}
                alt={`Entry evidence for ${selectedSession.vehicle.plateNumber}`}
                className="h-36 w-full rounded-xl border border-slate-200 object-cover bg-slate-100"
              />
            </div>
          )}

          {/* Step A: ACTIVE -> Capture Exit Photo & Calculate Fee */}
          {selectedSession.status === "ACTIVE" && (
            <form onSubmit={handleCheckout} className="space-y-4">
              <PhotoCapture
                label="Exit vehicle photo"
                value={exitPhoto}
                onChange={setExitPhoto}
                disabled={checkingOut}
              />
              <Button
                type="submit"
                size="lg"
                loading={checkingOut}
                disabled={!isOnline || !exitPhoto}
                className="w-full"
              >
                Capture exit &amp; calculate fee
              </Button>
            </form>
          )}

          {/* Step B: Checkout Summary / Fee Breakdown */}
          {(selectedSession.status === "EXIT_PENDING" ||
            selectedSession.status === "PAYMENT_PENDING" ||
            selectedSession.status === "PAYMENT_FAILED" ||
            selectedSession.status === "DISPUTED") && (
            <div className="space-y-4">
              <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">
                  CALCULATED AMOUNT DUE
                </p>
                <p className="mt-1 text-3xl font-bold text-teal-900">
                  {formatCurrency(selectedSession.amountDue ?? 0, currency)}
                </p>
                <p className="mt-1 text-xs text-teal-800">
                  Total duration: {formatDuration(selectedSession.durationMinutes)}
                </p>

                {checkoutResult?.summary.breakdown && checkoutResult.summary.breakdown.length > 0 && (
                  <div className="mt-3 space-y-1 border-t border-teal-200 pt-2.5 text-xs text-teal-900">
                    {checkoutResult.summary.breakdown.map((p) => (
                      <div key={p.period} className="flex justify-between">
                        <span>
                          24h Period {p.period} ({p.blocks} block{p.blocks > 1 ? "s" : ""}
                          {p.capped ? ", daily cap" : ""})
                        </span>
                        <span className="font-semibold">{formatCurrency(p.amount, currency)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {paymentError && (
                <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{paymentError}</span>
                </div>
              )}

              {selectedSession.status !== "DISPUTED" && (
                <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-yellow-50 text-yellow-700">
                      <Smartphone className="h-4 w-4" />
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">Pay with MTN Mobile Money</h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        The server calculates the amount. The customer must approve the prompt on their handset.
                      </p>
                    </div>
                  </div>

                  {activePayment ? (
                    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-slate-900">
                            {formatCurrency(activePayment.amount, activePayment.currency)} · {activePayment.maskedPhone}
                          </p>
                          <p className="mt-1 break-all font-mono text-[11px] text-slate-500">
                            Provider reference {activePayment.providerReference}
                          </p>
                        </div>
                        <StatusBadge
                          label={activePayment.status.replace("_", " ")}
                          tone={
                            activePayment.status === "SUCCESSFUL"
                              ? "teal"
                              : activePayment.status === "FAILED" ||
                                  activePayment.status === "CANCELLED" ||
                                  activePayment.status === "EXPIRED"
                                ? "red"
                                : "amber"
                          }
                        />
                      </div>
                      {activePayment.status === "PENDING" ? (
                        <>
                          <p className="text-xs text-slate-600">
                            {pollTimedOutFor === activePayment.id
                              ? "No final provider result was received after 60 seconds. The payment remains pending; it has not been marked failed or cancelled. You can check again below."
                              : "Waiting for provider confirmation. Keep this page open or check status; approval is completed on the customer handset."}
                          </p>
                          <Button
                            variant="outline"
                            size="sm"
                            loading={checkingPayment}
                            onClick={() => void verifyPayment(activePayment.id)}
                          >
                            Check status now
                          </Button>
                        </>
                      ) : activePayment.status === "FAILED" ? (
                        <p className="text-xs text-red-700">
                          {activePayment.failureReason || "The provider reported this payment as failed. You can try again with a new payment request."}
                        </p>
                      ) : activePayment.status === "SUCCESSFUL" ? (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-medium text-teal-800">
                            Provider confirmed. The session was completed by the backend.
                          </p>
                          {paymentReceipt && (
                            <Button size="sm" onClick={() => setPaymentReceiptOpen(true)}>
                              View payment receipt
                            </Button>
                          )}
                        </div>
                      ) : selectedSession.status === "PAYMENT_PENDING" ? (
                        <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
                          A payment request is already in progress for this session. Do not send another request until it is resolved. If you initiated it earlier, open{" "}
                          <Link to="/payments" className="font-semibold underline">
                            Payments
                          </Link>{" "}
                          to check its provider status.
                        </div>
                      ) : (
                        <p className="text-xs text-slate-600">
                          This payment request is {activePayment.status.toLowerCase()}. Check transaction history for updates or initiate a new request if the session remains payable.
                        </p>
                      )}
                      {activePayment.status === "FAILED" &&
                        selectedSession.status === "PAYMENT_FAILED" && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setActivePayment(null)}
                          >
                            Try another payment
                          </Button>
                        )}
                    </div>
                  ) : (
                    <form onSubmit={handleInitiatePayment} className="space-y-3">
                      <div className="rounded-lg border border-yellow-200 bg-yellow-50/70 p-3 text-xs text-yellow-900">
                        <p className="font-semibold">Available payment method</p>
                        <p className="mt-0.5">MTN Mobile Money · RWF · verified by the backend</p>
                      </div>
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
                        placeholder={`Parking fee · ${selectedSession.ticketNumber}`}
                        value={payerMessage}
                        onChange={(event) => setPayerMessage(event.target.value)}
                        maxLength={100}
                      />
                      <Button
                        type="submit"
                        loading={startingPayment}
                        disabled={!isOnline || selectedSession.amountDue === null || selectedSession.amountDue <= 0}
                        className="w-full"
                        icon={<Smartphone className="h-4 w-4" />}
                      >
                        Request {formatCurrency(selectedSession.amountDue ?? 0, currency)} payment
                      </Button>
                    </form>
                  )}
                </section>
              )}

              {permissions.canManualOverride &&
                selectedSession.status !== "PAYMENT_PENDING" && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-semibold">Authorized manual settlement</p>
                    <p className="mt-0.5 text-amber-800">
                      Use only for a verified cash payment or an audited payment exception. This records a manual completion, not an MTN payment receipt.
                    </p>
                  </div>
                </div>
              )}

              {permissions.canManualOverride &&
              selectedSession.status !== "PAYMENT_PENDING" ? (
                <form onSubmit={handleManualSettlement} className="space-y-3 rounded-xl border border-slate-200 p-4">
                  <p className="text-xs font-semibold text-slate-900">
                    Authorized settlement &amp; slot release
                  </p>
                  <Textarea
                    label="Settlement / completion reason (min 5 chars)"
                    value={settlementReason}
                    onChange={(e) => setSettlementReason(e.target.value)}
                    minLength={5}
                    maxLength={500}
                    required
                  />
                  <Button
                    type="submit"
                    size="lg"
                    loading={settling}
                    disabled={!isOnline || settlementReason.trim().length < 5}
                    className="w-full"
                    icon={<CheckCircle2 className="h-4 w-4" />}
                  >
                    Confirm settlement &amp; release slot
                  </Button>
                </form>
              ) : selectedSession.status === "PAYMENT_PENDING" ? (
                <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-800">
                  <Clock className="h-4 w-4 shrink-0 text-sky-600" />
                  <span>
                    Manual completion is unavailable while provider payment is in flight. Verify the transaction from{" "}
                    <Link to="/payments" className="font-semibold underline">
                      Payments
                    </Link>
                    .
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-slate-500" />
                  <span>
                    Ask a Manager or Parking Owner to finalize this checkout on their device or open{" "}
                    <Link to="/payments" className="font-semibold text-teal-700 underline">
                      Settlements
                    </Link>
                    .
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Step C: COMPLETED -> Digital Receipt */}
          {selectedSession.status === "COMPLETED" && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50 p-4">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-600" />
                <div>
                  <p className="text-sm font-semibold text-teal-900">Session completed</p>
                  <p className="mt-0.5 text-xs text-teal-800">
                    Amount: {formatCurrency(selectedSession.amountDue ?? 0, currency)} · Slot{" "}
                    {selectedSession.slot.slotNumber} is now available.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Button
                  icon={<Receipt className="h-4 w-4" />}
                  onClick={() => setReceiptOpen(true)}
                >
                  Open digital receipt
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setSelectedSession(null)
                    setCheckoutResult(null)
                    setQuery("")
                    void loadCandidates("")
                  }}
                >
                  Process another exit
                </Button>
              </div>
            </div>
          )}
        </Card>
      ) : (
        /* Candidate active sessions list */
        <Card className="divide-y divide-slate-100">
          <div className="px-4 py-3 bg-slate-50/70">
            <p className="text-xs font-semibold text-slate-700">
              {query.trim() ? "Matching sessions" : "Currently active sessions"}
            </p>
          </div>
          {candidates.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {searching ? "Searching sessions..." : "No matching parking sessions found."}
            </div>
          ) : (
            candidates.map((s) => {
              const meta = SESSION_STATUS_META[s.status]
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => void loadSessionDetail(s.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {s.vehicle.plateNumber}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {s.ticketNumber}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {s.lot.name} · Slot {s.slot.slotNumber} · Elapsed{" "}
                      {formatDuration(s.elapsedMinutes)}
                    </p>
                  </div>
                  <StatusBadge label={meta.label} tone={meta.tone} />
                </button>
              )
            })
          )}
        </Card>
      )}

      <QrScannerModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        onDetected={(ticket) => {
          setQuery(ticket)
          void loadCandidates(ticket)
        }}
      />

      <DigitalReceiptModal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        session={selectedSession}
      />
      <PaymentReceiptModal
        open={paymentReceiptOpen}
        receipt={paymentReceipt}
        onClose={() => setPaymentReceiptOpen(false)}
      />
    </div>
  )
}
