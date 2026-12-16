import { apiRequest } from "@/services/api"
import type {
  CheckoutResult,
  EntryResult,
  PaginationMeta,
  PricedVehicleType,
  SessionListView,
  SessionStatus,
  SessionView,
} from "@/types/api"

export interface CreateEntryPayload {
  lotId: string
  slotId: string
  plateNumber: string
  vehicleType: PricedVehicleType
  ownerName?: string
  ownerPhone?: string
  photo: File
  idempotencyKey?: string
}

export interface SearchSessionsFilters {
  ticket?: string
  plate?: string
  phone?: string
  slotNumber?: string
  lotId?: string
  status?: SessionStatus
  from?: string
  to?: string
  page?: number
  pageSize?: number
}

export interface PaginatedSessions {
  sessions: SessionListView[]
  pagination: PaginationMeta
}

export const sessionsService = {
  async createEntry(payload: CreateEntryPayload): Promise<EntryResult> {
    const formData = new FormData()
    formData.append("lotId", payload.lotId)
    formData.append("slotId", payload.slotId)
    formData.append("plateNumber", payload.plateNumber.trim())
    formData.append("vehicleType", payload.vehicleType)
    if (payload.ownerName?.trim()) formData.append("ownerName", payload.ownerName.trim())
    if (payload.ownerPhone?.trim()) formData.append("ownerPhone", payload.ownerPhone.trim())
    formData.append("photo", payload.photo)

    const headers: Record<string, string> = {}
    if (payload.idempotencyKey) {
      headers["Idempotency-Key"] = payload.idempotencyKey
    }

    const res = await apiRequest<EntryResult>("/parking-sessions", {
      method: "POST",
      formData,
      headers,
    })
    return res.data
  },

  async listActive(params?: {
    lotId?: string
    page?: number
    pageSize?: number
  }): Promise<PaginatedSessions> {
    const sp = new URLSearchParams()
    if (params?.lotId) sp.set("lotId", params.lotId)
    if (params?.page) sp.set("page", String(params.page))
    if (params?.pageSize) sp.set("pageSize", String(params.pageSize))
    const qs = sp.toString() ? `?${sp.toString()}` : ""
    const res = await apiRequest<SessionListView[]>(`/parking-sessions/active${qs}`)
    return {
      sessions: res.data,
      pagination: res.meta.pagination ?? {
        page: 1,
        limit: params?.pageSize ?? 20,
        total: res.data.length,
        totalPages: 1,
        hasNext: false,
        hasPrev: false,
      },
    }
  },

  async search(filters: SearchSessionsFilters): Promise<PaginatedSessions> {
    const sp = new URLSearchParams()
    if (filters.ticket?.trim()) sp.set("ticket", filters.ticket.trim())
    if (filters.plate?.trim()) sp.set("plate", filters.plate.trim())
    if (filters.phone?.trim()) sp.set("phone", filters.phone.trim())
    if (filters.slotNumber?.trim()) sp.set("slotNumber", filters.slotNumber.trim())
    if (filters.lotId) sp.set("lotId", filters.lotId)
    if (filters.status) sp.set("status", filters.status)
    if (filters.from) sp.set("from", filters.from)
    if (filters.to) sp.set("to", filters.to)
    if (filters.page) sp.set("page", String(filters.page))
    if (filters.pageSize) sp.set("pageSize", String(filters.pageSize))

    const qs = sp.toString() ? `?${sp.toString()}` : ""
    const res = await apiRequest<SessionListView[]>(`/parking-sessions/search${qs}`)
    return {
      sessions: res.data,
      pagination: res.meta.pagination ?? {
        page: 1,
        limit: filters.pageSize ?? 20,
        total: res.data.length,
        totalPages: 1,
        hasNext: false,
        hasPrev: false,
      },
    }
  },

  async getById(sessionId: string): Promise<SessionView> {
    const res = await apiRequest<{ session: SessionView }>(`/parking-sessions/${sessionId}`)
    return res.data.session
  },

  async checkout(sessionId: string, photo: File): Promise<CheckoutResult> {
    const formData = new FormData()
    formData.append("photo", photo)
    const res = await apiRequest<CheckoutResult>(`/parking-sessions/${sessionId}/checkout`, {
      method: "POST",
      formData,
    })
    return res.data
  },

  async completeManually(sessionId: string, reason: string): Promise<SessionView> {
    const res = await apiRequest<{ session: SessionView }>(
      `/parking-sessions/${sessionId}/complete`,
      {
        method: "POST",
        body: { reason: reason.trim() },
      }
    )
    return res.data.session
  },

  async cancel(sessionId: string, reason: string): Promise<SessionView> {
    const res = await apiRequest<{ session: SessionView }>(
      `/parking-sessions/${sessionId}/cancel`,
      {
        method: "POST",
        body: { reason: reason.trim() },
      }
    )
    return res.data.session
  },
}
