import { useEffect, useMemo, useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router-dom"
import {
  AlertCircle,
  AlertTriangle,
  CarFront,
  ExternalLink,
  Trash2,
} from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Input, Select } from "@/components/ui/Input"
import { Modal } from "@/components/ui/Modal"
import { StatusBadge } from "@/components/ui/Badge"
import { useAuth } from "@/context/AuthContext"
import { useToast } from "@/context/ToastContext"
import { lotsService } from "@/services/lots.service"
import { sessionsService } from "@/services/sessions.service"
import { ApiClientError } from "@/services/api"
import {
  formatDateTime,
  formatDuration,
  SLOT_STATUS_META,
  VEHICLE_TYPE_LABELS,
} from "@/lib/format"
import { cn } from "@/lib/utils"
import type {
  LotWithCounts,
  ParkingSlot,
  SessionListView,
  SlotStatus,
  SlotVehicleType,
} from "@/types/api"

export function CreateSlotsModal({
  open,
  onClose,
  lots,
  defaultLotId,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  lots: LotWithCounts[]
  defaultLotId?: string
  onCreated: () => Promise<void> | void
}) {
  const toast = useToast()
  const [targetLotId, setTargetLotId] = useState(defaultLotId || lots[0]?.id || "")
  const [mode, setMode] = useState<"single" | "bulk">("single")
  const [slotNumber, setSlotNumber] = useState("")
  const [prefix, setPrefix] = useState("A-")
  const [start, setStart] = useState(1)
  const [count, setCount] = useState(10)
  const [padLength, setPadLength] = useState(2)
  const [vehicleType, setVehicleType] = useState<SlotVehicleType>("ANY")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) return
    setTargetLotId(defaultLotId || lots[0]?.id || "")
    setSlotNumber("")
    setError(null)
    setFieldErrors({})
  }, [open, defaultLotId, lots])

  const previewSample = useMemo(() => {
    const safeStart = Math.max(0, Number(start) || 0)
    const safeCount = Math.min(500, Math.max(1, Number(count) || 1))
    const pad = Math.min(10, Math.max(0, Number(padLength) || 0))
    const fmt = (n: number) => `${prefix}${pad > 0 ? String(n).padStart(pad, "0") : n}`
    if (safeCount <= 3) {
      return Array.from({ length: safeCount }, (_, i) => fmt(safeStart + i)).join(", ")
    }
    return `${fmt(safeStart)}, ${fmt(safeStart + 1)} … ${fmt(safeStart + safeCount - 1)}`
  }, [prefix, start, count, padLength])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setFieldErrors({})

    if (!targetLotId) {
      setError("Select a parking lot first.")
      return
    }

    if (mode === "single") {
      const trimmed = slotNumber.trim()
      if (!trimmed) {
        setFieldErrors({ slotNumber: "Slot number is required." })
        return
      }
      if (trimmed.length > 60) {
        setFieldErrors({ slotNumber: "Slot number cannot exceed 60 characters." })
        return
      }
    } else {
      const errors: Record<string, string> = {}
      if (prefix.length > 20) errors.prefix = "Prefix cannot exceed 20 characters."
      if (!Number.isInteger(start) || start < 0) errors.start = "Start must be 0 or greater."
      if (!Number.isInteger(count) || count < 1 || count > 500) {
        errors.count = "Count must be between 1 and 500."
      }
      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors)
        return
      }
    }

    setSubmitting(true)
    try {
      if (mode === "single") {
        const created = await lotsService.createSlot(targetLotId, {
          slotNumber: slotNumber.trim(),
          vehicleType,
        })
        toast.success("Parking slot created", `Slot ${created.slotNumber} is now available.`)
      } else {
        const res = await lotsService.bulkCreateSlots(targetLotId, {
          prefix: prefix.trim(),
          start: Number(start),
          count: Number(count),
          padLength: Number(padLength) || undefined,
          vehicleType,
        })
        toast.success("Parking slots generated", `Created ${res.count} slot(s) atomically.`)
      }
      await onCreated()
      onClose()
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFieldErrors(err.fieldErrors)
        setError(err.message)
      } else {
        setError("Could not create parking slots.")
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="SLOT PROVISIONING"
      title="Add parking slots"
      subtitle="Create a single bay or bulk-generate numbered slots (up to 500 at once)."
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setMode("single")}
            className={cn(
              "rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer",
              mode === "single" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
            )}
          >
            Single slot
          </button>
          <button
            type="button"
            onClick={() => setMode("bulk")}
            className={cn(
              "rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer",
              mode === "bulk" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
            )}
          >
            Bulk generate
          </button>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Select
            label="Target parking lot"
            value={targetLotId}
            onChange={(e) => setTargetLotId(e.target.value)}
            required
          >
            {lots.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.slotCounts.total} slots)
              </option>
            ))}
          </Select>

          {mode === "single" ? (
            <Input
              label="Slot number"
              placeholder="e.g. A-01"
              value={slotNumber}
              onChange={(e) => setSlotNumber(e.target.value)}
              error={fieldErrors.slotNumber}
              maxLength={60}
              required
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Prefix"
                  placeholder="A-"
                  value={prefix}
                  onChange={(e) => setPrefix(e.target.value)}
                  error={fieldErrors.prefix}
                  maxLength={20}
                />
                <Input
                  label="Start number"
                  type="number"
                  min={0}
                  value={start}
                  onChange={(e) => setStart(Number(e.target.value))}
                  error={fieldErrors.start}
                  required
                />
                <Input
                  label="Count (1–500)"
                  type="number"
                  min={1}
                  max={500}
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  error={fieldErrors.count}
                  required
                />
                <Input
                  label="Pad length (1–10)"
                  type="number"
                  min={1}
                  max={10}
                  value={padLength}
                  onChange={(e) => setPadLength(Number(e.target.value))}
                />
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Preview: <span className="font-mono font-semibold text-slate-900">{previewSample}</span>
              </div>
            </>
          )}

          <Select
            label="Supported vehicle type"
            value={vehicleType}
            onChange={(e) => setVehicleType(e.target.value as SlotVehicleType)}
          >
            <option value="ANY">Any vehicle type</option>
            <option value="CAR">Car only</option>
            <option value="MOTORCYCLE">Motorcycle only</option>
            <option value="TRUCK">Truck only</option>
          </Select>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              {mode === "bulk" ? `Generate ${count || 0} slots` : "Create slot"}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  )
}

export function ManageSlotModal({
  slot,
  lotName,
  onClose,
  onUpdated,
}: {
  slot: ParkingSlot | null
  lotName: string
  onClose: () => void
  onUpdated: () => Promise<void> | void
}) {
  const { permissions } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const [slotNumber, setSlotNumber] = useState("")
  const [vehicleType, setVehicleType] = useState<SlotVehicleType>("ANY")
  const [status, setStatus] = useState<SlotStatus>("AVAILABLE")
  const [activeSession, setActiveSession] = useState<SessionListView | null>(null)
  const [loadingSession, setLoadingSession] = useState(false)

  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!slot) return
    setSlotNumber(slot.slotNumber)
    setVehicleType(slot.vehicleType)
    setStatus(slot.status)
    setConfirmDelete(false)
    setError(null)
    setFieldErrors({})
    setActiveSession(null)

    if (slot.status === "OCCUPIED") {
      let active = true
      setLoadingSession(true)
      sessionsService
        .search({
          lotId: slot.lotId,
          slotNumber: slot.slotNumber,
          status: "ACTIVE",
          page: 1,
          pageSize: 1,
        })
        .then((res) => {
          if (active) setActiveSession(res.sessions[0] ?? null)
        })
        .catch(() => {
          // optional enrichment
        })
        .finally(() => {
          if (active) setLoadingSession(false)
        })
      return () => {
        active = false
      }
    }
  }, [slot])

  if (!slot) return null

  const meta = SLOT_STATUS_META[slot.status]
  const isOccupied = slot.status === "OCCUPIED"

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setFieldErrors({})

    const trimmed = slotNumber.trim()
    if (!trimmed) {
      setFieldErrors({ slotNumber: "Slot number cannot be empty." })
      return
    }

    const payload: {
      slotNumber?: string
      vehicleType?: SlotVehicleType
      status?: SlotStatus
    } = {}
    if (trimmed !== slot.slotNumber) payload.slotNumber = trimmed
    if (vehicleType !== slot.vehicleType) payload.vehicleType = vehicleType
    if (!isOccupied && status !== slot.status) payload.status = status

    if (Object.keys(payload).length === 0) {
      onClose()
      return
    }

    setSaving(true)
    try {
      await lotsService.updateSlot(slot.id, payload)
      toast.success("Slot updated", `Slot ${trimmed} saved.`)
      await onUpdated()
      onClose()
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFieldErrors(err.fieldErrors)
        setError(err.message)
      } else {
        setError("Failed to update slot.")
      }
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    setError(null)
    setDeleting(true)
    try {
      await lotsService.deleteSlot(slot.id)
      toast.success("Slot deleted", `Slot ${slot.slotNumber} removed.`)
      await onUpdated()
      onClose()
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to delete slot.")
      setConfirmDelete(false)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Modal
      open={Boolean(slot)}
      onClose={onClose}
      eyebrow={lotName || "PARKING SLOT"}
      title={`Slot ${slot.slotNumber}`}
      subtitle={`Version ${slot.version} · Updated ${formatDateTime(slot.updatedAt)}`}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
          <div>
            <p className="text-slate-500">Current status</p>
            <div className="mt-1">
              <StatusBadge label={meta.label} tone={meta.tone} />
            </div>
          </div>
          <div className="text-right">
            <p className="text-slate-500">Vehicle compatibility</p>
            <p className="mt-1 font-semibold text-slate-900">
              {VEHICLE_TYPE_LABELS[slot.vehicleType]}
            </p>
          </div>
        </div>

        {/* Quick Check-in when AVAILABLE */}
        {slot.status === "AVAILABLE" && permissions.canOperateEntryExit && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-3.5">
            <div>
              <p className="text-xs font-semibold text-teal-900">Available for vehicle entry</p>
              <p className="text-[11px] text-teal-700">
                Assign an arriving vehicle directly to {slot.slotNumber}.
              </p>
            </div>
            <Button
              size="sm"
              onClick={() => {
                onClose()
                navigate(`/attendant/entry?lotId=${slot.lotId}&slotId=${slot.id}`)
              }}
            >
              Check in
            </Button>
          </div>
        )}

        {/* Active session preview when OCCUPIED */}
        {isOccupied && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs space-y-2">
            <div className="flex items-start gap-2 text-amber-900">
              <CarFront className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold">Occupied by an active parking session</p>
                <p className="mt-0.5 text-amber-800">
                  Occupied slots cannot be edited, marked out of service, or deleted until exit checkout completes.
                </p>
              </div>
            </div>

            {loadingSession ? (
              <p className="text-[11px] text-amber-700">Looking up active session...</p>
            ) : activeSession ? (
              <div className="flex items-center justify-between rounded-lg bg-white/90 px-3 py-2 border border-amber-200">
                <div>
                  <p className="font-semibold text-slate-900">
                    {activeSession.vehicle.plateNumber}{" "}
                    <span className="font-mono text-[11px] font-normal text-slate-500">
                      ({activeSession.ticketNumber})
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Parked {formatDuration(activeSession.elapsedMinutes)}
                  </p>
                </div>
                <Link
                  to={`/sessions/${activeSession.id}`}
                  onClick={onClose}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
                >
                  Inspect <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            ) : null}
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {confirmDelete ? (
          <div className="space-y-3 rounded-xl border border-red-200 bg-red-50/70 p-4">
            <div className="flex items-start gap-2 text-xs text-red-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>
                Permanently delete slot <strong>{slot.slotNumber}</strong>? Slots with historical sessions cannot be deleted.
              </span>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setConfirmDelete(false)}>
                Keep slot
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={deleting}
                onClick={() => void handleDelete()}
              >
                Confirm delete
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <Input
              label="Slot number"
              value={slotNumber}
              onChange={(e) => setSlotNumber(e.target.value)}
              error={fieldErrors.slotNumber}
              disabled={!permissions.canManageSlots || isOccupied}
              maxLength={60}
              required
            />

            <Select
              label="Vehicle type"
              value={vehicleType}
              onChange={(e) => setVehicleType(e.target.value as SlotVehicleType)}
              disabled={!permissions.canManageSlots || isOccupied}
            >
              <option value="ANY">Any</option>
              <option value="CAR">Car</option>
              <option value="MOTORCYCLE">Motorcycle</option>
              <option value="TRUCK">Truck</option>
            </Select>

            {!isOccupied && permissions.canManageSlots && (
              <Select
                label="Availability status"
                value={status}
                onChange={(e) => setStatus(e.target.value as SlotStatus)}
              >
                <option value="AVAILABLE">Available</option>
                <option value="OUT_OF_SERVICE">Out of service</option>
              </Select>
            )}

            <div className="flex items-center justify-between gap-2 pt-2">
              {permissions.canDeleteSlots && !isOccupied ? (
                <Button
                  variant="ghost"
                  className="text-red-600 hover:bg-red-50 hover:text-red-700"
                  icon={<Trash2 className="h-4 w-4" />}
                  onClick={() => setConfirmDelete(true)}
                  disabled={saving}
                >
                  Delete
                </Button>
              ) : (
                <span />
              )}

              <div className="flex gap-2">
                <Button variant="outline" onClick={onClose}>
                  Close
                </Button>
                {permissions.canManageSlots && !isOccupied && (
                  <Button type="submit" loading={saving}>
                    Save changes
                  </Button>
                )}
              </div>
            </div>
          </form>
        )}
      </div>
    </Modal>
  )
}
