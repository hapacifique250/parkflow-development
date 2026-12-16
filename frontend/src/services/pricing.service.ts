import { apiRequest } from "@/services/api"
import type {
  FeeCalculation,
  PricedVehicleType,
  PricingRule,
  SlotVehicleType,
} from "@/types/api"

export interface CreatePricingRulePayload {
  vehicleType: SlotVehicleType
  gracePeriodMinutes: number
  firstBlockMinutes: number
  firstBlockPrice: number
  additionalBlockMinutes: number
  additionalBlockPrice: number
  dailyMaxPrice?: number | null
  effectiveFrom: string
}

export interface PreviewPricingPayload {
  vehicleType: PricedVehicleType
  entryTime: string
  exitTime: string
}

export const pricingService = {
  async listRules(
    lotId: string,
    filters?: { vehicleType?: SlotVehicleType; active?: boolean }
  ): Promise<PricingRule[]> {
    const params = new URLSearchParams()
    if (filters?.vehicleType) params.set("vehicleType", filters.vehicleType)
    if (filters?.active !== undefined) params.set("active", String(filters.active))
    const qs = params.toString() ? `?${params.toString()}` : ""
    const res = await apiRequest<{ rules: PricingRule[] }>(`/lots/${lotId}/pricing-rules${qs}`)
    return res.data.rules
  },

  async getCurrentRule(lotId: string, vehicleType: PricedVehicleType): Promise<PricingRule> {
    const params = new URLSearchParams({ vehicleType })
    const res = await apiRequest<{ rule: PricingRule }>(
      `/lots/${lotId}/pricing-rules/current?${params.toString()}`
    )
    return res.data.rule
  },

  async createRule(lotId: string, payload: CreatePricingRulePayload): Promise<PricingRule> {
    const res = await apiRequest<{ rule: PricingRule }>(`/lots/${lotId}/pricing-rules`, {
      method: "POST",
      body: payload,
    })
    return res.data.rule
  },

  async replaceRule(ruleId: string, payload: CreatePricingRulePayload): Promise<PricingRule> {
    const res = await apiRequest<{ rule: PricingRule }>(`/pricing-rules/${ruleId}/replace`, {
      method: "POST",
      body: payload,
    })
    return res.data.rule
  },

  async deactivateRule(ruleId: string): Promise<PricingRule> {
    const res = await apiRequest<{ rule: PricingRule }>(`/pricing-rules/${ruleId}/deactivate`, {
      method: "PATCH",
    })
    return res.data.rule
  },

  async previewFee(lotId: string, payload: PreviewPricingPayload): Promise<FeeCalculation> {
    const res = await apiRequest<{ fee: FeeCalculation }>(`/lots/${lotId}/pricing-rules/preview`, {
      method: "POST",
      body: payload,
    })
    return res.data.fee
  },
}
