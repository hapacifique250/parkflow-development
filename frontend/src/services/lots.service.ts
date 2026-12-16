import { apiRequest } from "@/services/api"
import type {
  ListSlotsResult,
  LotStatus,
  LotWithCounts,
  ParkingLot,
  ParkingSlot,
  SlotStatus,
  SlotVehicleType,
} from "@/types/api"

export interface CreateLotPayload {
  name: string
  address?: string | null
  status?: LotStatus
}

export interface UpdateLotPayload {
  name?: string
  address?: string | null
  status?: LotStatus
}

export interface CreateSlotPayload {
  slotNumber: string
  vehicleType?: SlotVehicleType
}

export interface BulkCreateSlotsPayload {
  prefix?: string
  start: number
  count: number
  padLength?: number
  vehicleType?: SlotVehicleType
}

export interface UpdateSlotPayload {
  slotNumber?: string
  vehicleType?: SlotVehicleType
  status?: SlotStatus
}

export const lotsService = {
  async listLots(): Promise<LotWithCounts[]> {
    const res = await apiRequest<{ lots: LotWithCounts[] }>("/lots")
    return res.data.lots
  },

  async createLot(payload: CreateLotPayload): Promise<ParkingLot> {
    const res = await apiRequest<{ lot: ParkingLot }>("/lots", {
      method: "POST",
      body: {
        name: payload.name.trim(),
        address: payload.address?.trim() || null,
        status: payload.status ?? "ACTIVE",
      },
    })
    return res.data.lot
  },

  async updateLot(lotId: string, payload: UpdateLotPayload): Promise<ParkingLot> {
    const res = await apiRequest<{ lot: ParkingLot }>(`/lots/${lotId}`, {
      method: "PATCH",
      body: payload,
    })
    return res.data.lot
  },

  async listSlots(
    lotId: string,
    filters?: { status?: SlotStatus; vehicleType?: SlotVehicleType }
  ): Promise<ListSlotsResult> {
    const params = new URLSearchParams()
    if (filters?.status) params.set("status", filters.status)
    if (filters?.vehicleType) params.set("vehicleType", filters.vehicleType)
    const qs = params.toString() ? `?${params.toString()}` : ""
    const res = await apiRequest<ListSlotsResult>(`/lots/${lotId}/slots${qs}`)
    return res.data
  },

  async createSlot(lotId: string, payload: CreateSlotPayload): Promise<ParkingSlot> {
    const res = await apiRequest<{ slot: ParkingSlot }>(`/lots/${lotId}/slots`, {
      method: "POST",
      body: {
        slotNumber: payload.slotNumber.trim(),
        vehicleType: payload.vehicleType ?? "ANY",
      },
    })
    return res.data.slot
  },

  async bulkCreateSlots(
    lotId: string,
    payload: BulkCreateSlotsPayload
  ): Promise<{ count: number; slots: ParkingSlot[] }> {
    const res = await apiRequest<{ count: number; slots: ParkingSlot[] }>(
      `/lots/${lotId}/slots/bulk`,
      {
        method: "POST",
        body: payload,
      }
    )
    return res.data
  },

  async updateSlot(slotId: string, payload: UpdateSlotPayload): Promise<ParkingSlot> {
    const res = await apiRequest<{ slot: ParkingSlot }>(`/slots/${slotId}`, {
      method: "PATCH",
      body: payload,
    })
    return res.data.slot
  },

  async deleteSlot(slotId: string): Promise<void> {
    await apiRequest<null>(`/slots/${slotId}`, { method: "DELETE" })
  },
}
