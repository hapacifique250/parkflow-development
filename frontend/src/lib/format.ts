import type { SessionStatus, SlotStatus, UserRole, VehicleType } from "@/types/api"

export function formatCurrency(amount: number | null | undefined, currency = "RWF"): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return "—"
  try {
    return new Intl.NumberFormat("en-RW", {
      style: "currency",
      currency: currency || "RWF",
      maximumFractionDigits: currency === "RWF" ? 0 : 2,
    }).format(amount)
  } catch {
    return `${currency || "RWF"} ${amount.toLocaleString()}`
  }
}

export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || minutes < 0) return "—"
  const hrs = Math.floor(minutes / 60)
  const mins = Math.round(minutes % 60)
  if (hrs === 0) return `${mins}m`
  if (mins === 0) return `${hrs}h`
  return `${hrs}h ${mins}m`
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "—"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  })
}

export function getGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return "Good morning"
  if (hour < 17) return "Good afternoon"
  return "Good evening"
}

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: "Platform Admin",
  PARKING_OWNER: "Parking Owner",
  MANAGER: "Operations Manager",
  ATTENDANT: "Attendant",
  CASHIER: "Cashier",
}

export const SESSION_STATUS_META: Record<
  SessionStatus,
  { label: string; tone: "teal" | "amber" | "red" | "slate" | "blue" }
> = {
  ACTIVE: { label: "Active", tone: "teal" },
  EXIT_PENDING: { label: "Exit Pending", tone: "amber" },
  PAYMENT_PENDING: { label: "Payment Pending", tone: "blue" },
  PAYMENT_FAILED: { label: "Payment Failed", tone: "red" },
  DISPUTED: { label: "Disputed", tone: "red" },
  COMPLETED: { label: "Completed", tone: "teal" },
  CANCELLED: { label: "Cancelled", tone: "slate" },
}

export const SLOT_STATUS_META: Record<
  SlotStatus,
  { label: string; tone: "teal" | "amber" | "slate" }
> = {
  AVAILABLE: { label: "Available", tone: "teal" },
  OCCUPIED: { label: "Occupied", tone: "amber" },
  OUT_OF_SERVICE: { label: "Out of service", tone: "slate" },
}

export const VEHICLE_TYPE_LABELS: Record<VehicleType | "ANY", string> = {
  CAR: "Car",
  MOTORCYCLE: "Motorcycle",
  TRUCK: "Truck",
  OTHER: "Other",
  ANY: "Any Vehicle",
}

/**
 * Extracts a ticket number or session lookup token from a scanned QR payload or raw text.
 * Backend encodes e.g. `https://.../s/PKG-20261020-000145` or `PKG-...`.
 */
export function extractTicketFromQr(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ""
  const match = trimmed.match(/(PKG-\d{8}-\d+)/i)
  if (match) return match[1].toUpperCase()
  try {
    const url = new URL(trimmed)
    const segments = url.pathname.split("/").filter(Boolean)
    if (segments.length > 0) return segments[segments.length - 1]
  } catch {
    // not a URL
  }
  return trimmed
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]): void {
  const escape = (val: string | number | null | undefined) => {
    const str = val === null || val === undefined ? "" : String(val)
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`
    }
    return str
  }
  const csvContent = [headers.map(escape).join(","), ...rows.map((r) => r.map(escape).join(","))].join("\r\n")
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.setAttribute("download", filename)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
