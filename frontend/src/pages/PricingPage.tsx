import { useCallback, useEffect, useState, type FormEvent } from "react"
import { Calculator, Plus, RefreshCw, Ban, Repeat, Tag } from "lucide-react"
import { Card, CardHeader } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { StatusBadge } from "@/components/ui/Badge"
import { Input, Select } from "@/components/ui/Input"
import { Modal } from "@/components/ui/Modal"
import { EmptyState, PageHeader } from "@/components/ui/PageHeader"
import { useAuth } from "@/context/AuthContext"
import { useLots } from "@/context/LotContext"
import { useToast } from "@/context/ToastContext"
import { pricingService } from "@/services/pricing.service"
import { ApiClientError } from "@/services/api"
import { formatCurrency, formatDateTime, formatDuration, VEHICLE_TYPE_LABELS } from "@/lib/format"
import type {
  FeeCalculation,
  PricedVehicleType,
  PricingRule,
  SlotVehicleType,
} from "@/types/api"

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`
}

export function PricingPage() {
  const { permissions } = useAuth()
  const { lots, selectedLotId, setSelectedLotId } = useLots()
  const toast = useToast()

  const [rules, setRules] = useState<PricingRule[]>([])
  const [loading, setLoading] = useState(false)

  // Fee Preview Calculator
  const [previewType, setPreviewType] = useState<PricedVehicleType>("CAR")
  const [previewEntry, setPreviewEntry] = useState(() => {
    const d = new Date()
    d.setHours(d.getHours() - 2)
    return toLocalDateTimeInput(d)
  })
  const [previewExit, setPreviewExit] = useState(() => toLocalDateTimeInput(new Date()))
  const [previewResult, setPreviewResult] = useState<FeeCalculation | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)

  // Create / Replace Rule Modal
  const [ruleModalOpen, setRuleModalOpen] = useState(false)
  const [replacingRule, setReplacingRule] = useState<PricingRule | null>(null)
  const [ruleVehicleType, setRuleVehicleType] = useState<SlotVehicleType>("CAR")
  const [gracePeriodMinutes, setGracePeriodMinutes] = useState(15)
  const [firstBlockMinutes, setFirstBlockMinutes] = useState(60)
  const [firstBlockPrice, setFirstBlockPrice] = useState(500)
  const [additionalBlockMinutes, setAdditionalBlockMinutes] = useState(60)
  const [additionalBlockPrice, setAdditionalBlockPrice] = useState(300)
  const [dailyMaxPrice, setDailyMaxPrice] = useState<string>("5000")
  const [effectiveFrom, setEffectiveFrom] = useState(() => toLocalDateTimeInput(new Date()))
  const [savingRule, setSavingRule] = useState(false)

  const loadRules = useCallback(async () => {
    if (!selectedLotId) {
      setRules([])
      return
    }
    setLoading(true)
    try {
      const list = await pricingService.listRules(selectedLotId)
      setRules(list)
    } catch (err) {
      toast.error(
        "Failed to load pricing rules",
        err instanceof ApiClientError ? err.message : undefined
      )
    } finally {
      setLoading(false)
    }
  }, [selectedLotId, toast])

  useEffect(() => {
    void Promise.resolve().then(() => {
      setPreviewResult(null)
      setPreviewError(null)
      void loadRules()
    })
  }, [loadRules])

  const openCreateModal = () => {
    setReplacingRule(null)
    setRuleVehicleType("CAR")
    setGracePeriodMinutes(15)
    setFirstBlockMinutes(60)
    setFirstBlockPrice(500)
    setAdditionalBlockMinutes(60)
    setAdditionalBlockPrice(300)
    setDailyMaxPrice("5000")
    setEffectiveFrom(toLocalDateTimeInput(new Date()))
    setRuleModalOpen(true)
  }

  const openReplaceModal = (rule: PricingRule) => {
    setReplacingRule(rule)
    setRuleVehicleType(rule.vehicleType)
    setGracePeriodMinutes(rule.gracePeriodMinutes)
    setFirstBlockMinutes(rule.firstBlockMinutes)
    setFirstBlockPrice(rule.firstBlockPrice)
    setAdditionalBlockMinutes(rule.additionalBlockMinutes)
    setAdditionalBlockPrice(rule.additionalBlockPrice)
    setDailyMaxPrice(rule.dailyMaxPrice !== null ? String(rule.dailyMaxPrice) : "")
    const nowMs = new Date().getTime()
    const nextDate = new Date(Math.max(nowMs, new Date(rule.effectiveFrom).getTime() + 60_000))
    setEffectiveFrom(toLocalDateTimeInput(nextDate))
    setRuleModalOpen(true)
  }

  const handleSaveRule = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedLotId) return
    setSavingRule(true)
    try {
      const payload = {
        vehicleType: ruleVehicleType,
        gracePeriodMinutes: Number(gracePeriodMinutes),
        firstBlockMinutes: Number(firstBlockMinutes),
        firstBlockPrice: Number(firstBlockPrice),
        additionalBlockMinutes: Number(additionalBlockMinutes),
        additionalBlockPrice: Number(additionalBlockPrice),
        dailyMaxPrice: dailyMaxPrice.trim() ? Number(dailyMaxPrice) : null,
        effectiveFrom: new Date(effectiveFrom).toISOString(),
      }
      if (replacingRule) {
        await pricingService.replaceRule(replacingRule.id, payload)
        toast.success("Pricing rule replaced", `New version created for ${ruleVehicleType}.`)
      } else {
        await pricingService.createRule(selectedLotId, payload)
        toast.success("Pricing rule created", `Active rule saved for ${ruleVehicleType}.`)
      }
      setRuleModalOpen(false)
      await loadRules()
    } catch (err) {
      toast.error(
        "Unable to save pricing rule",
        err instanceof ApiClientError ? err.message : undefined
      )
    } finally {
      setSavingRule(false)
    }
  }

  const handleDeactivate = async (rule: PricingRule) => {
    try {
      await pricingService.deactivateRule(rule.id)
      toast.success("Rule deactivated", `${rule.vehicleType} v${rule.version} deactivated.`)
      await loadRules()
    } catch (err) {
      toast.error(
        "Cannot deactivate rule",
        err instanceof ApiClientError ? err.message : undefined
      )
    }
  }

  const handlePreview = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedLotId) return
    setPreviewing(true)
    setPreviewError(null)
    try {
      const fee = await pricingService.previewFee(selectedLotId, {
        vehicleType: previewType,
        entryTime: new Date(previewEntry).toISOString(),
        exitTime: new Date(previewExit).toISOString(),
      })
      setPreviewResult(fee)
    } catch (err) {
      setPreviewResult(null)
      setPreviewError(
        err instanceof ApiClientError ? err.message : "Failed to calculate fee preview."
      )
    } finally {
      setPreviewing(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="TARIFF ENGINE"
        title="Pricing rules"
        subtitle="Configure effective-dated block tariffs and test duration fee calculations."
        actions={
          <>
            {lots.length > 0 && (
              <select
                aria-label="Select parking lot"
                value={selectedLotId}
                onChange={(e) => setSelectedLotId(e.target.value)}
                className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 focus:border-teal-500 focus:outline-none"
              >
                {lots.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            )}
            <Button
              variant="outline"
              icon={<RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />}
              onClick={() => void loadRules()}
            >
              Refresh
            </Button>
            {permissions.canManagePricing && selectedLotId && (
              <Button icon={<Plus className="h-4 w-4" />} onClick={openCreateModal}>
                New pricing rule
              </Button>
            )}
          </>
        }
      />

      {!selectedLotId ? (
        <EmptyState
          icon={<Tag className="h-6 w-6" />}
          title="No parking location selected"
          description="Create or select a parking location first to manage its pricing rules."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Rules list */}
          <Card className="lg:col-span-2">
            <CardHeader
              title="Configured rules"
              subtitle="Exact vehicle type rules take precedence over ANY fallback rules."
            />
            {rules.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<Tag className="h-6 w-6" />}
                  title="No pricing rules configured"
                  description="Vehicle checkout requires an active pricing rule effective at entry time."
                  action={
                    permissions.canManagePricing ? (
                      <Button icon={<Plus className="h-4 w-4" />} onClick={openCreateModal}>
                        Create first rule
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Grace</th>
                      <th className="px-4 py-3">First block</th>
                      <th className="px-4 py-3">Additional</th>
                      <th className="px-4 py-3">Daily max</th>
                      <th className="px-4 py-3">Status</th>
                      {permissions.canManagePricing && <th className="px-4 py-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rules.map((rule) => (
                      <tr key={rule.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-slate-900">
                            {VEHICLE_TYPE_LABELS[rule.vehicleType]}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            v{rule.version} · from {formatDateTime(rule.effectiveFrom)}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-slate-700">{rule.gracePeriodMinutes}m</td>
                        <td className="px-4 py-3.5 font-medium text-slate-900">
                          {formatCurrency(rule.firstBlockPrice, rule.currency)} / {rule.firstBlockMinutes}m
                        </td>
                        <td className="px-4 py-3.5 text-slate-700">
                          {formatCurrency(rule.additionalBlockPrice, rule.currency)} / {rule.additionalBlockMinutes}m
                        </td>
                        <td className="px-4 py-3.5 text-slate-700">
                          {rule.dailyMaxPrice !== null
                            ? formatCurrency(rule.dailyMaxPrice, rule.currency)
                            : "No cap"}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusBadge
                            label={rule.status === "ACTIVE" ? "Active" : "Inactive"}
                            tone={rule.status === "ACTIVE" ? "teal" : "slate"}
                          />
                        </td>
                        {permissions.canManagePricing && (
                          <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-1">
                            {rule.status === "ACTIVE" && (
                              <>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  icon={<Repeat className="h-3 w-3" />}
                                  onClick={() => openReplaceModal(rule)}
                                >
                                  New version
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  icon={<Ban className="h-3 w-3" />}
                                  onClick={() => void handleDeactivate(rule)}
                                  className="text-red-600 hover:bg-red-50 hover:text-red-700"
                                >
                                  Deactivate
                                </Button>
                              </>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Fee Preview Calculator (matches Figma Pricing preview card) */}
          <Card>
            <CardHeader
              title="Fee preview"
              subtitle="Test exact backend billing for a stay"
            />
            <div className="p-5 space-y-4">
              <form onSubmit={handlePreview} className="space-y-3">
                <Select
                  label="Vehicle type"
                  value={previewType}
                  onChange={(e) => setPreviewType(e.target.value as PricedVehicleType)}
                >
                  <option value="CAR">Car</option>
                  <option value="MOTORCYCLE">Motorcycle</option>
                  <option value="TRUCK">Truck</option>
                </Select>
                <Input
                  label="Simulated entry time"
                  type="datetime-local"
                  value={previewEntry}
                  onChange={(e) => setPreviewEntry(e.target.value)}
                  required
                />
                <Input
                  label="Simulated exit time"
                  type="datetime-local"
                  value={previewExit}
                  onChange={(e) => setPreviewExit(e.target.value)}
                  required
                />
                <Button
                  type="submit"
                  className="w-full"
                  loading={previewing}
                  icon={<Calculator className="h-4 w-4" />}
                >
                  Calculate fee
                </Button>
              </form>

              {previewError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  {previewError}
                </div>
              )}

              {previewResult && (
                <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">
                    ESTIMATED CHARGE
                  </p>
                  <p className="text-2xl font-bold text-teal-900">
                    {formatCurrency(previewResult.amount, previewResult.pricingSnapshot.currency)}
                  </p>
                  <div className="space-y-1 pt-2 border-t border-teal-200/70 text-xs text-teal-900">
                    <div className="flex justify-between">
                      <span>Duration</span>
                      <span className="font-semibold">{formatDuration(previewResult.durationMinutes)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Billed blocks</span>
                      <span className="font-semibold">{previewResult.blocks}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Daily cap applied</span>
                      <span className="font-semibold">{previewResult.capped ? "Yes" : "No"}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Create / Replace Pricing Rule Modal */}
      <Modal
        open={ruleModalOpen}
        onClose={() => setRuleModalOpen(false)}
        eyebrow="TARIFF CONFIGURATION"
        title={replacingRule ? "Create replacement version" : "Create pricing rule"}
        subtitle={
          replacingRule
            ? `Replaces v${replacingRule.version} for ${replacingRule.vehicleType}. Historical bills remain unchanged.`
            : "Configure block rates, grace period, and optional 24-hour maximum cap."
        }
      >
        <form onSubmit={handleSaveRule} className="space-y-4">
          <Select
            label="Vehicle type"
            value={ruleVehicleType}
            onChange={(e) => setRuleVehicleType(e.target.value as SlotVehicleType)}
            disabled={Boolean(replacingRule)}
          >
            <option value="CAR">Car</option>
            <option value="MOTORCYCLE">Motorcycle</option>
            <option value="TRUCK">Truck</option>
            <option value="ANY">Any (fallback)</option>
          </Select>

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Grace period (min)"
              type="number"
              min={0}
              value={gracePeriodMinutes}
              onChange={(e) => setGracePeriodMinutes(Number(e.target.value))}
              required
            />
            <Input
              label="Daily max cap (optional)"
              type="number"
              min={0}
              placeholder="No cap"
              value={dailyMaxPrice}
              onChange={(e) => setDailyMaxPrice(e.target.value)}
            />
            <Input
              label="First block (min)"
              type="number"
              min={1}
              value={firstBlockMinutes}
              onChange={(e) => setFirstBlockMinutes(Number(e.target.value))}
              required
            />
            <Input
              label="First block price"
              type="number"
              min={0}
              value={firstBlockPrice}
              onChange={(e) => setFirstBlockPrice(Number(e.target.value))}
              required
            />
            <Input
              label="Additional block (min)"
              type="number"
              min={1}
              value={additionalBlockMinutes}
              onChange={(e) => setAdditionalBlockMinutes(Number(e.target.value))}
              required
            />
            <Input
              label="Additional block price"
              type="number"
              min={0}
              value={additionalBlockPrice}
              onChange={(e) => setAdditionalBlockPrice(Number(e.target.value))}
              required
            />
          </div>

          <Input
            label="Effective from"
            type="datetime-local"
            value={effectiveFrom}
            onChange={(e) => setEffectiveFrom(e.target.value)}
            required
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setRuleModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={savingRule}>
              {replacingRule ? "Publish new version" : "Save pricing rule"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
