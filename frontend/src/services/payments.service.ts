import { apiRequest } from "@/services/api"
import type {
  PaginationMeta,
  PaymentReceiptView,
  PaymentStatus,
  PaymentStatusResult,
  PaymentView,
} from "@/types/api"

export interface MyPaymentsFilters {
  page?: number
  pageSize?: number
  status?: PaymentStatus
}

export interface PaginatedPayments {
  payments: PaymentView[]
  pagination: PaginationMeta
}

export interface InitiatePaymentPayload {
  parkingSessionId: string
  phoneNumber: string
  payerMessage?: string
}

export const paymentsService = {
  async initiate(payload: InitiatePaymentPayload): Promise<PaymentView> {
    const response = await apiRequest<PaymentView>("/payments/mtn-momo/initiate", {
      method: "POST",
      body: {
        parkingSessionId: payload.parkingSessionId,
        phoneNumber: payload.phoneNumber.trim(),
        ...(payload.payerMessage?.trim()
          ? { payerMessage: payload.payerMessage.trim() }
          : {}),
      },
    })
    return response.data
  },

  async listMine(filters: MyPaymentsFilters = {}): Promise<PaginatedPayments> {
    const page = filters.page ?? 1
    const pageSize = filters.pageSize ?? 10
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
    })
    if (filters.status) params.set("status", filters.status)

    const response = await apiRequest<PaymentView[]>(
      `/payments/my-payments?${params.toString()}`
    )
    return {
      payments: response.data,
      pagination: response.meta.pagination ?? {
        page,
        limit: pageSize,
        total: response.data.length,
        totalPages: 1,
        hasNext: false,
        hasPrev: false,
      },
    }
  },

  async getById(paymentId: string): Promise<PaymentView> {
    const response = await apiRequest<PaymentView>(`/payments/${paymentId}`)
    return response.data
  },

  async checkStatus(paymentId: string): Promise<PaymentStatusResult> {
    const response = await apiRequest<PaymentStatusResult>(
      `/payments/${paymentId}/status`
    )
    return response.data
  },

  async getReceipt(paymentId: string): Promise<PaymentReceiptView> {
    const response = await apiRequest<PaymentReceiptView>(
      `/payments/${paymentId}/receipt`
    )
    return response.data
  },
}
