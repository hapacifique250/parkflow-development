import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { QRCodeSVG } from "qrcode.react"
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Printer,
  Plus,
  AlertCircle,
} from "lucide-react"
import { Card } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { Input, Select } from "@/components/ui/Input"
import { PhotoCapture } from "@/components/ui/PhotoCapture"
import { useLots } from "@/context/LotContext"
import { useToast } from "@/context/ToastContext"
import { useOnlineStatus } from "@/hooks/useOnlineStatus"
import { lotsService } from "@/services/lots.service"
import { sessionsService } from "@/services/sessions.service"
import { ApiClientError } from "@/services/api"
import { formatDateTime } from "@/lib/format"
import type { PreparedPhoto } from "@/lib/image"
import type { EntryResult, ParkingSlot, PricedVehicleType } from "@/types/api"

function makeIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `entry-${crypto.randomUUID()}`
  }
  return `entry-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function VehicleEntryPage() {
  const [searchParams] = useSearchParams()
  const { lots, selectedLotId, setSelectedLotId, refreshLots } = useLots()
  const isOnline = useOnlineStatus()
  const toast = useToast()

  const queryLotId = searchParams.get("lotId")
  const querySlotId = searchParams.get("slotId")

  const activeLotId = queryLotId && lots.some((l) => l.id === queryLotId) ? queryLotId : selectedLotId

  const [slots, setSlots] = useState<ParkingSlot[]>([])
  const [loadingSlots, setLoadingSlots] = useState(false)

  const [plateNumber, setPlateNumber] = useState("")
  const [vehicleType, setVehicleType] = useState<PricedVehicleType>("CAR")
  const [ownerPhone, setOwnerPhone] = useState("")
  const [ownerName, setOwnerName] = useState("")
  const [slotId, setSlotId] = useState(querySlotId || "")
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null)
  const [idempotencyKey, setIdempotencyKey] = useState(makeIdempotencyKey)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [entryResult, setEntryResult] = useState<EntryResult | null>(null)

  const loadAvailableSlots = useCallback(async () => {
    if (!activeLotId) {
      setSlots([])
      return
    }
    setLoadingSlots(true)
    try {
      const res = await lotsService.listSlots(activeLotId, { status: "AVAILABLE" })
      setSlots(res.slots)
    } catch {
      setSlots([])
    } finally {
      setLoadingSlots(false)
    }
  }, [activeLotId])

  useEffect(() => {
    void Promise.resolve().then(() => loadAvailableSlots())
  }, [loadAvailableSlots])

  const compatibleSlots = useMemo(
    () =>
      slots.filter(
        (s) => s.status === "AVAILABLE" && (s.vehicleType === "ANY" || s.vehicleType === vehicleType)
      ),
    [slots, vehicleType]
  )

  const selectedSlotId = useMemo(() => {
    if (slotId && compatibleSlots.some((s) => s.id === slotId)) return slotId
    return compatibleSlots[0]?.id || ""
  }, [compatibleSlots, slotId])

  const resetForm = () => {
    if (photo?.previewUrl) URL.revokeObjectURL(photo.previewUrl)
    setPlateNumber("")
    setOwnerPhone("")
    setOwnerName("")
    setPhoto(null)
    setError(null)
    setEntryResult(null)
    setIdempotencyKey(makeIdempotencyKey())
    void loadAvailableSlots()
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!isOnline) {
      setError("You are offline. Vehicle entry requires an active connection to reserve the slot.")
      return
    }
    if (!activeLotId) {
      setError("Select an active parking lot.")
      return
    }
    if (!selectedSlotId) {
      setError("Select an available compatible parking slot.")
      return
    }
    if (!photo) {
      setError("An entry vehicle photo is required.")
      return
    }

    setSubmitting(true)
    try {
      const result = await sessionsService.createEntry({
        lotId: activeLotId,
        slotId: selectedSlotId,
        plateNumber: plateNumber.trim().toUpperCase(),
        vehicleType,
        ownerName: ownerName.trim() || undefined,
        ownerPhone: ownerPhone.trim() || undefined,
        photo: photo.file,
        idempotencyKey,
      })
      setEntryResult(result)
      toast.success("Vehicle checked in", `Ticket ${result.session.ticketNumber}`)
      await refreshLots()
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message)
        if (err.code === "SLOT_NOT_AVAILABLE") {
          void loadAvailableSlots()
        }
      } else {
        setError("Failed to record vehicle entry. You can safely retry.")
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (entryResult) {
    const { session, qrPayload, vehicleTypeMismatch } = entryResult
    return (
      <div className="mx-auto max-w-lg space-y-5">
        <Card className="p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-600">
                ENTRY CONFIRMED
              </p>
              <h1 className="text-xl font-bold text-slate-900">Vehicle checked in</h1>
              <p className="mt-0.5 text-xs text-slate-500">
                Slot {session.slot.slotNumber} is now marked OCCUPIED.
              </p>
            </div>
          </div>

          {vehicleTypeMismatch && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                This plate was previously registered as <strong>{session.vehicle.vehicleType}</strong>. The stored vehicle type was kept for billing consistency.
              </span>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Ticket number</span>
              <span className="font-mono font-bold text-slate-900">{session.ticketNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Plate number</span>
              <span className="font-semibold text-slate-900">{session.vehicle.plateNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Location &amp; slot</span>
              <span className="font-semibold text-slate-900">
                {session.lot.name} · {session.slot.slotNumber}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Entry time</span>
              <span className="font-medium text-slate-900">{formatDateTime(session.entryTime)}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4">
            <div className="rounded-lg border border-slate-100 p-1.5 bg-white shrink-0">
              <QRCodeSVG value={qrPayload || session.ticketNumber} size={84} level="M" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900">Digital Entry Ticket QR</p>
              <p className="mt-1 text-[11px] text-slate-500">
                Show or print this QR ticket for fast lookup when the driver exits.
              </p>
            </div>
          </div>

          <div className="no-print grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Button variant="outline" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
              Print ticket
            </Button>
            <Button icon={<Plus className="h-4 w-4" />} onClick={resetForm}>
              Next vehicle entry
            </Button>
          </div>
          <div className="no-print text-center">
            <Link
              to={`/sessions/${session.id}`}
              className="text-xs font-medium text-teal-600 hover:text-teal-700"
            >
              Open full session detail
            </Link>
          </div>
        </Card>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-lg space-y-5">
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
            VEHICLE ENTRY
          </p>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Register vehicle</h1>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <Card className="p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <Select
            label="Parking location"
            value={activeLotId}
            onChange={(e) => setSelectedLotId(e.target.value)}
            required
          >
            {lots.length === 0 ? (
              <option value="">No parking lots available</option>
            ) : (
              lots.map((l) => (
                <option key={l.id} value={l.id} disabled={l.status !== "ACTIVE"}>
                  {l.name} ({l.slotCounts.available} free){l.status !== "ACTIVE" ? " — Inactive" : ""}
                </option>
              ))
            )}
          </Select>

          <Input
            label="Plate number"
            placeholder="e.g. RAD 123 A"
            value={plateNumber}
            onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
            required
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Vehicle type"
              value={vehicleType}
              onChange={(e) => setVehicleType(e.target.value as PricedVehicleType)}
            >
              <option value="CAR">Car</option>
              <option value="MOTORCYCLE">Motorcycle</option>
              <option value="TRUCK">Truck</option>
            </Select>

            <Select
              label="Assign available slot"
              value={selectedSlotId}
              onChange={(e) => setSlotId(e.target.value)}
              disabled={loadingSlots || compatibleSlots.length === 0}
              required
            >
              {loadingSlots ? (
                <option value="">Loading available slots...</option>
              ) : compatibleSlots.length === 0 ? (
                <option value="">No compatible slots available</option>
              ) : (
                compatibleSlots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.slotNumber} ({s.vehicleType})
                  </option>
                ))
              )}
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Customer phone (optional)"
              type="tel"
              placeholder="0788123456"
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(e.target.value)}
            />
            <Input
              label="Driver name (optional)"
              placeholder="Optional"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
            />
          </div>

          <PhotoCapture
            label="Entry vehicle photo"
            value={photo}
            onChange={setPhoto}
            disabled={submitting}
          />

          <Button
            type="submit"
            size="lg"
            loading={submitting}
            disabled={!isOnline || !activeLotId || !selectedSlotId || !photo}
            className="w-full"
          >
            Confirm vehicle check-in
          </Button>
        </form>
      </Card>
    </div>
  )
}
