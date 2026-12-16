export type UserRole =
  | "SUPER_ADMIN"
  | "PARKING_OWNER"
  | "MANAGER"
  | "ATTENDANT"
  | "CASHIER"

export type UserStatus = "ACTIVE" | "INACTIVE"

export type OrganizationStatus = "ACTIVE" | "SUSPENDED"

export type LotStatus = "ACTIVE" | "INACTIVE"

export type SlotVehicleType = "CAR" | "MOTORCYCLE" | "TRUCK" | "ANY"
export type PricedVehicleType = "CAR" | "MOTORCYCLE" | "TRUCK"
export type VehicleType = "CAR" | "MOTORCYCLE" | "TRUCK" | "OTHER"

export type SlotStatus = "AVAILABLE" | "OCCUPIED" | "OUT_OF_SERVICE"

export type PricingRuleStatus = "ACTIVE" | "INACTIVE"

export type SessionStatus =
  | "ACTIVE"
  | "EXIT_PENDING"
  | "PAYMENT_PENDING"
  | "PAYMENT_FAILED"
  | "DISPUTED"
  | "COMPLETED"
  | "CANCELLED"

export type PaymentStatus = "PENDING" | "SUCCESSFUL" | "FAILED" | "CANCELLED" | "EXPIRED"
export type PaymentProvider = "MTN_MOMO"

export interface OrganizationSummary {
  id: string
  name: string
  status: OrganizationStatus
  currency: string
}

export interface PublicUser {
  id: string
  name: string
  email: string | null
  phone: string | null
  role: UserRole
  status: UserStatus
  organizationId: string | null
  organization: OrganizationSummary | null
  lastLoginAt: string | null
  createdAt: string
}

export interface AuthTokens {
  accessToken: string
  refreshToken: string
  tokenType: "Bearer"
  expiresIn: number
}

export interface PaginationMeta {
  page: number
  limit: number
  total: number
  totalPages: number
  hasNext: boolean
  hasPrev: boolean
}

export interface ApiSuccessResponse<T> {
  success: true
  data: T
  message?: string
  meta: {
    timestamp: string
    pagination?: PaginationMeta
  }
}

export interface ApiErrorDetail {
  field?: string
  message: string
}

export interface ApiErrorResponse {
  success: false
  error: {
    code: string
    message: string
    timestamp: string
    details?: ApiErrorDetail[] | { retryAfterSeconds?: number } | unknown
  }
}

export interface LotSlotCounts {
  total: number
  available: number
  occupied: number
  outOfService: number
}

export interface ParkingLot {
  id: string
  organizationId: string
  name: string
  address: string | null
  status: LotStatus
  createdAt: string
  updatedAt: string
}

export interface LotWithCounts extends ParkingLot {
  slotCounts: LotSlotCounts
}

export interface ParkingSlot {
  id: string
  lotId: string
  slotNumber: string
  vehicleType: SlotVehicleType
  status: SlotStatus
  version: number
  createdAt: string
  updatedAt: string
}

export interface ListSlotsResult {
  summary: LotSlotCounts
  slots: ParkingSlot[]
}

export interface PaymentView {
  id: string
  organizationId: string
  parkingSessionId: string
  userId: string | null
  amount: number
  currency: string
  provider: PaymentProvider
  providerReference: string
  externalTransactionId: string | null
  phoneNumber: string
  maskedPhone: string
  status: PaymentStatus
  failureReason: string | null
  initiatedAt: string
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface PaymentReceiptView {
  id: string
  organizationId: string
  paymentId: string
  parkingSessionId: string
  receiptNumber: string
  amount: number
  currency: string
  provider: PaymentProvider
  payerPhone: string
  maskedPhone: string
  transactionReference: string
  issuedAt: string
  metadata: Record<string, unknown> | null
  createdAt: string
}

export interface PaymentStatusResult {
  payment: PaymentView
  receipt?: PaymentReceiptView
}

export interface PricingRule {
  id: string
  organizationId: string
  lotId: string
  vehicleType: SlotVehicleType
  gracePeriodMinutes: number
  firstBlockMinutes: number
  firstBlockPrice: number
  additionalBlockMinutes: number
  additionalBlockPrice: number
  dailyMaxPrice: number | null
  currency: string
  effectiveFrom: string
  effectiveTo: string | null
  status: PricingRuleStatus
  version: number
  createdBy: string
  createdAt: string
}

export interface FeePeriodBreakdown {
  period: number
  durationMinutes: number
  blocks: number
  uncappedAmount: number
  amount: number
  capped: boolean
}

export interface FeeCalculation {
  durationMinutes: number
  billableMinutes: number
  blocks: number
  amount: number
  breakdown: FeePeriodBreakdown[]
  capped: boolean
  pricingSnapshot: {
    ruleId: string
    version: number
    vehicleType: SlotVehicleType
    gracePeriodMinutes: number
    firstBlockMinutes: number
    firstBlockPrice: number
    additionalBlockMinutes: number
    additionalBlockPrice: number
    dailyMaxPrice: number | null
    currency: string
    effectiveFrom: string
    effectiveTo: string | null
  }
}

export type PhotoView =
  | {
      id: string
      url: string
      expiresAt: string
      width: number
      height: number
      byteSize: number
      capturedAt: string
    }
  | {
      id: string
      deleted: true
    }

export interface SessionVehicle {
  id: string
  plateNumber: string
  plateNumberNormalized: string
  vehicleType: VehicleType
  ownerName: string | null
  ownerPhone: string | null
}

export interface SessionView {
  id: string
  ticketNumber: string
  status: SessionStatus
  entryTime: string
  exitTime: string | null
  elapsedMinutes: number
  durationMinutes: number | null
  amountDue: number | null
  currency: string | null
  entryPhoto: PhotoView | null
  exitPhoto: PhotoView | null
  pricingRuleId: string | null
  closeReason: string | null
  createdBy: string
  closedBy: string | null
  createdAt: string
  updatedAt: string
  lot: { id: string; name: string }
  slot: { id: string; slotNumber: string }
  vehicle: SessionVehicle
}

export type SessionListView = Omit<SessionView, "entryPhoto" | "exitPhoto"> & {
  hasEntryPhoto: boolean
  hasExitPhoto: boolean
}

export interface EntryResult {
  session: SessionView
  vehicle: SessionVehicle
  isNewVehicle: boolean
  vehicleTypeMismatch: boolean
  qrPayload: string
}

export interface CheckoutSummary {
  ticketNumber: string
  plateNumber: string
  entryTime: string
  exitTime: string | null
  durationMinutes: number | null
  amountDue: number
  currency: string | null
  capped: boolean
  breakdown: FeePeriodBreakdown[]
  requiresPayment: boolean
}

export interface CheckoutResult {
  session: SessionView
  summary: CheckoutSummary
  autoCompleted: boolean
}

export interface HealthResponse {
  status: string
  currentTime: string
}
