import { useEffect, useState, type FormEvent } from "react"
import { AlertCircle, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Input, Select } from "@/components/ui/Input"
import { Modal } from "@/components/ui/Modal"
import { lotsService } from "@/services/lots.service"
import { ApiClientError } from "@/services/api"
import { useToast } from "@/context/ToastContext"
import type { LotStatus, LotWithCounts, ParkingLot } from "@/types/api"

export function LotFormModal({
  open,
  onClose,
  editingLot,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  editingLot: LotWithCounts | null
  onSaved: (lot: ParkingLot, isNew: boolean) => Promise<void> | void
}) {
  const toast = useToast()
  const [name, setName] = useState("")
  const [address, setAddress] = useState("")
  const [status, setStatus] = useState<LotStatus>("ACTIVE")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) return
    setName(editingLot?.name ?? "")
    setAddress(editingLot?.address ?? "")
    setStatus(editingLot?.status ?? "ACTIVE")
    setError(null)
    setFieldErrors({})
  }, [open, editingLot])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setFieldErrors({})

    const trimmedName = name.trim()
    const trimmedAddress = address.trim()

    const errors: Record<string, string> = {}
    if (!trimmedName) errors.name = "Parking lot name is required."
    else if (trimmedName.length > 160) errors.name = "Name cannot exceed 160 characters."
    if (trimmedAddress.length > 255) errors.address = "Address cannot exceed 255 characters."

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    setSaving(true)
    try {
      if (editingLot) {
        const updated = await lotsService.updateLot(editingLot.id, {
          name: trimmedName,
          address: trimmedAddress || null,
          status,
        })
        toast.success("Parking lot updated", updated.name)
        await onSaved(updated, false)
      } else {
        const created = await lotsService.createLot({
          name: trimmedName,
          address: trimmedAddress || null,
          status,
        })
        toast.success("Parking lot created", created.name)
        await onSaved(created, true)
      }
      onClose()
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFieldErrors(err.fieldErrors)
        setError(err.message)
      } else {
        setError("Failed to save parking lot.")
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="PARKING LOCATION"
      title={editingLot ? "Edit parking lot" : "Add parking lot"}
      subtitle={
        editingLot
          ? `Update details or operational status for ${editingLot.name}.`
          : "Create a new physical parking facility in your organization."
      }
    >
      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Location name"
          placeholder="e.g. Downtown Central Parking"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={fieldErrors.name}
          maxLength={160}
          required
        />
        <Input
          label="Street address (optional)"
          placeholder="e.g. KN 4 Ave, Kigali"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          error={fieldErrors.address}
          maxLength={255}
        />
        <Select
          label="Operational status"
          value={status}
          onChange={(e) => setStatus(e.target.value as LotStatus)}
          error={fieldErrors.status}
          hint={
            editingLot && status === "INACTIVE" && editingLot.slotCounts.occupied > 0
              ? `Note: this lot currently has ${editingLot.slotCounts.occupied} occupied slot(s) and cannot be deactivated until clear.`
              : undefined
          }
        >
          <option value="ACTIVE">Active (open for entries)</option>
          <option value="INACTIVE">Inactive (deactivated)</option>
        </Select>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {editingLot ? "Save changes" : "Create parking lot"}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function LotStatusToggleModal({
  lot,
  onClose,
  onUpdated,
}: {
  lot: LotWithCounts | null
  onClose: () => void
  onUpdated: () => Promise<void> | void
}) {
  const toast = useToast()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setError(null)
  }, [lot])

  if (!lot) return null

  const targetStatus: LotStatus = lot.status === "ACTIVE" ? "INACTIVE" : "ACTIVE"
  const isDeactivating = targetStatus === "INACTIVE"

  const handleConfirm = async () => {
    setError(null)
    setSubmitting(true)
    try {
      await lotsService.updateLot(lot.id, { status: targetStatus })
      toast.success(
        isDeactivating ? "Parking lot deactivated" : "Parking lot reactivated",
        lot.name
      )
      await onUpdated()
      onClose()
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to update lot status.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={Boolean(lot)}
      onClose={onClose}
      eyebrow="LOT LIFECYCLE"
      title={isDeactivating ? `Deactivate ${lot.name}?` : `Reactivate ${lot.name}?`}
      subtitle={
        isDeactivating
          ? "The backend preserves historical records via INACTIVE status instead of hard-deleting parking lots."
          : "Re-opens this parking lot for vehicle entries."
      }
    >
      <div className="space-y-4">
        {isDeactivating && lot.slotCounts.occupied > 0 && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              This lot currently has <strong>{lot.slotCounts.occupied} occupied slot(s)</strong>. All active sessions must exit before deactivation is permitted.
            </span>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-1.5">
          <div className="flex justify-between">
            <span className="text-slate-500">Total slots</span>
            <span className="font-semibold text-slate-900">{lot.slotCounts.total}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Available / Occupied</span>
            <span className="font-semibold text-slate-900">
              {lot.slotCounts.available} free · {lot.slotCounts.occupied} occupied
            </span>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={isDeactivating ? "danger" : "primary"}
            loading={submitting}
            onClick={() => void handleConfirm()}
          >
            {isDeactivating ? "Deactivate lot" : "Reactivate lot"}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
