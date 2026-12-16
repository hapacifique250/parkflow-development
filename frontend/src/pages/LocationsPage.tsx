import { useCallback, useEffect, useState } from "react"
import { AlertCircle, Layers, MapPin, Plus, RefreshCw } from "lucide-react"
import { Card, CardHeader } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { StatusBadge } from "@/components/ui/Badge"
import { EmptyState, PageHeader } from "@/components/ui/PageHeader"
import {
  LotFormModal,
  LotStatusToggleModal,
} from "@/components/parking/LotFormModal"
import {
  CreateSlotsModal,
  ManageSlotModal,
} from "@/components/parking/SlotModals"
import { useAuth } from "@/context/AuthContext"
import { useLots } from "@/context/LotContext"
import { lotsService } from "@/services/lots.service"
import { ApiClientError } from "@/services/api"
import { SLOT_STATUS_META } from "@/lib/format"
import { cn } from "@/lib/utils"
import type {
  LotSlotCounts,
  LotWithCounts,
  ParkingSlot,
  SlotStatus,
  SlotVehicleType,
} from "@/types/api"

export function LocationsPage() {
  const { permissions } = useAuth()
  const {
    lots,
    selectedLot,
    selectedLotId,
    setSelectedLotId,
    refreshLots,
  } = useLots()

  const [slots, setSlots] = useState<ParkingSlot[]>([])
  const [summary, setSummary] = useState<LotSlotCounts | null>(null)
  const [statusFilter, setStatusFilter] = useState<"" | SlotStatus>("")
  const [typeFilter, setTypeFilter] = useState<"" | SlotVehicleType>("")
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [slotError, setSlotError] = useState<string | null>(null)

  const [lotModalOpen, setLotModalOpen] = useState(false)
  const [editingLot, setEditingLot] = useState<LotWithCounts | null>(null)
  const [toggleLot, setToggleLot] = useState<LotWithCounts | null>(null)
  const [slotCreateOpen, setSlotCreateOpen] = useState(false)
  const [managingSlot, setManagingSlot] = useState<ParkingSlot | null>(null)

  const loadSlots = useCallback(async () => {
    if (!selectedLotId) {
      setSlots([])
      setSummary(null)
      setSlotError(null)
      return
    }

    setLoadingSlots(true)
    setSlotError(null)
    try {
      const result = await lotsService.listSlots(selectedLotId, {
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(typeFilter ? { vehicleType: typeFilter } : {}),
      })
      setSlots(result.slots)
      setSummary(result.summary)
    } catch (error) {
      setSlots([])
      setSummary(null)
      setSlotError(
        error instanceof ApiClientError
          ? error.message
          : "Unable to load parking slots."
      )
    } finally {
      setLoadingSlots(false)
    }
  }, [selectedLotId, statusFilter, typeFilter])

  useEffect(() => {
    void loadSlots()
  }, [loadSlots])

  const refreshPage = async () => {
    await Promise.all([refreshLots(), loadSlots()])
  }

  const openAddLot = () => {
    setEditingLot(null)
    setLotModalOpen(true)
  }

  const openEditLot = (lot: LotWithCounts) => {
    setEditingLot(lot)
    setLotModalOpen(true)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="FACILITIES & CAPACITY"
        title="Lots & Slots"
        subtitle="Create and manage parking lots, then view and maintain the slots in each lot."
        actions={
          <>
            <Button
              variant="outline"
              icon={
                <RefreshCw
                  className={loadingSlots ? "h-4 w-4 animate-spin" : "h-4 w-4"}
                />
              }
              onClick={() => void refreshPage()}
            >
              Refresh
            </Button>
            {permissions.canManageLots && (
              <Button icon={<Plus className="h-4 w-4" />} onClick={openAddLot}>
                Add lot
              </Button>
            )}
          </>
        }
      />

      {lots.length === 0 ? (
        <EmptyState
          icon={<MapPin className="h-6 w-6" />}
          title="No parking locations available"
          description={
            permissions.canManageLots
              ? "Add your first parking lot, then configure its parking slots."
              : "Ask a Parking Owner or Manager to assign you to a parking lot."
          }
          action={
            permissions.canManageLots ? (
              <Button icon={<Plus className="h-4 w-4" />} onClick={openAddLot}>
                Add parking lot
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {lots.map((lot) => {
              const isSelected = lot.id === selectedLot?.id
              return (
                <div
                  key={lot.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedLotId(lot.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      setSelectedLotId(lot.id)
                    }
                  }}
                  className={cn(
                    "group cursor-pointer rounded-xl border p-4 transition-all bg-white",
                    isSelected
                      ? "border-teal-500 ring-2 ring-teal-500/15 shadow-sm"
                      : "border-slate-200 hover:border-slate-300"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-700">
                        {lot.name}
                      </p>
                      <p className="mt-1 text-lg font-bold text-slate-900">
                        {lot.slotCounts.occupied} / {lot.slotCounts.total}{" "}
                        <span className="text-xs font-medium text-slate-500">
                          occupied
                        </span>
                      </p>
                    </div>
                    {permissions.canManageLots && (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation()
                          openEditLot(lot)
                        }}
                        className="rounded-md px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      >
                        Edit
                      </button>
                    )}
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-teal-700">
                      {lot.slotCounts.available} available
                    </span>
                    {permissions.canManageLots ? (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation()
                          setToggleLot(lot)
                        }}
                        className="rounded"
                        title={lot.status === "ACTIVE" ? "Deactivate lot" : "Reactivate lot"}
                      >
                        <StatusBadge
                          label={lot.status === "ACTIVE" ? "Active" : "Inactive"}
                          tone={lot.status === "ACTIVE" ? "teal" : "slate"}
                        />
                      </button>
                    ) : (
                      <StatusBadge
                        label={lot.status === "ACTIVE" ? "Active" : "Inactive"}
                        tone={lot.status === "ACTIVE" ? "teal" : "slate"}
                      />
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {selectedLot && (
            <Card>
              <CardHeader
                title={selectedLot.name}
                subtitle={
                  summary
                    ? `${summary.total} slots · ${summary.available} available · ${summary.occupied} occupied · ${summary.outOfService} out of service`
                    : selectedLot.address || "Slot status grid"
                }
                action={
                  permissions.canManageSlots ? (
                    <Button
                      variant="outline"
                      size="sm"
                      icon={<Layers className="h-3.5 w-3.5" />}
                      onClick={() => setSlotCreateOpen(true)}
                    >
                      Manage slots
                    </Button>
                  ) : undefined
                }
              />

              <div className="p-5 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge label="Available" tone="teal" />
                    <StatusBadge label="Occupied" tone="amber" />
                    <StatusBadge label="Out of service" tone="slate" />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter slots by status"
                      value={statusFilter}
                      onChange={(event) =>
                        setStatusFilter(event.target.value as "" | SlotStatus)
                      }
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-teal-500 focus:outline-none"
                    >
                      <option value="">All statuses</option>
                      <option value="AVAILABLE">Available</option>
                      <option value="OCCUPIED">Occupied</option>
                      <option value="OUT_OF_SERVICE">Out of service</option>
                    </select>
                    <select
                      aria-label="Filter slots by vehicle type"
                      value={typeFilter}
                      onChange={(event) =>
                        setTypeFilter(event.target.value as "" | SlotVehicleType)
                      }
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-teal-500 focus:outline-none"
                    >
                      <option value="">All vehicle types</option>
                      <option value="ANY">Any</option>
                      <option value="CAR">Car</option>
                      <option value="MOTORCYCLE">Motorcycle</option>
                      <option value="TRUCK">Truck</option>
                    </select>
                  </div>
                </div>

                {slotError && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{slotError}</span>
                  </div>
                )}

                {loadingSlots ? (
                  <div className="flex min-h-32 items-center justify-center">
                    <RefreshCw className="h-5 w-5 animate-spin text-teal-600" />
                  </div>
                ) : slots.length === 0 ? (
                  <EmptyState
                    icon={<Layers className="h-6 w-6" />}
                    title="No slots match this view"
                    description={
                      summary && summary.total === 0
                        ? "This lot has no parking bays configured yet."
                        : "Try clearing the status or vehicle type filters."
                    }
                    action={
                      permissions.canManageSlots && summary?.total === 0 ? (
                        <Button
                          size="sm"
                          icon={<Plus className="h-4 w-4" />}
                          onClick={() => setSlotCreateOpen(true)}
                        >
                          Create slots
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8">
                    {slots.map((slot) => {
                      const meta = SLOT_STATUS_META[slot.status]
                      const cardStyle =
                        slot.status === "AVAILABLE"
                          ? "border-teal-200/90 bg-teal-50/60 hover:border-teal-400"
                          : slot.status === "OCCUPIED"
                            ? "border-amber-200/90 bg-amber-50/70 hover:border-amber-400"
                            : "border-slate-200 bg-slate-100/80 hover:border-slate-300"

                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => setManagingSlot(slot)}
                          className={cn(
                            "flex min-h-[84px] flex-col justify-between rounded-xl border p-3 text-left transition-all cursor-pointer",
                            cardStyle
                          )}
                        >
                          <div className="flex w-full items-center justify-between gap-1">
                            <span className="text-sm font-bold text-slate-900">
                              {slot.slotNumber}
                            </span>
                            <span className="rounded bg-white/80 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-slate-600">
                              {slot.vehicleType}
                            </span>
                          </div>
                          <div className="mt-2 flex items-center gap-1.5">
                            <span
                              className={cn(
                                "h-1.5 w-1.5 rounded-full",
                                slot.status === "AVAILABLE"
                                  ? "bg-teal-600"
                                  : slot.status === "OCCUPIED"
                                    ? "bg-amber-600"
                                    : "bg-slate-500"
                              )}
                            />
                            <span className="truncate text-[11px] font-medium text-slate-700">
                              {meta.label}
                            </span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </Card>
          )}
        </>
      )}

      <LotFormModal
        open={lotModalOpen}
        onClose={() => setLotModalOpen(false)}
        editingLot={editingLot}
        onSaved={async (_lot, isNew) => {
          await refreshLots()
          if (isNew) {
            setSelectedLotId(_lot.id)
          }
          await loadSlots()
        }}
      />

      <LotStatusToggleModal
        lot={toggleLot}
        onClose={() => setToggleLot(null)}
        onUpdated={refreshPage}
      />

      <CreateSlotsModal
        open={slotCreateOpen}
        onClose={() => setSlotCreateOpen(false)}
        lots={lots}
        defaultLotId={selectedLotId}
        onCreated={refreshPage}
      />

      <ManageSlotModal
        slot={managingSlot}
        lotName={selectedLot?.name || ""}
        onClose={() => setManagingSlot(null)}
        onUpdated={refreshPage}
      />
    </div>
  )
}
