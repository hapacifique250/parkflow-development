import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

export function Card({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]",
        className
      )}
    >
      {children}
    </div>
  )
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: string
  subtitle?: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4",
        className
      )}
    >
      <div>
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
      </div>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </div>
  )
}

export function KpiCard({
  label,
  value,
  hint,
  icon,
  accentColor = "teal",
  className,
}: {
  label: string
  value: string | number
  hint?: string
  icon?: ReactNode
  accentColor?: "teal" | "amber" | "slate" | "red"
  className?: string
}) {
  const iconBg = {
    teal: "bg-teal-50 text-teal-600",
    amber: "bg-amber-50 text-amber-600",
    slate: "bg-slate-100 text-slate-600",
    red: "bg-red-50 text-red-600",
  }[accentColor]

  const hintColor = {
    teal: "text-teal-600",
    amber: "text-amber-600",
    slate: "text-slate-500",
    red: "text-red-600",
  }[accentColor]

  return (
    <Card className={cn("p-4 sm:p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        {icon && (
          <div className={cn("flex h-7 w-7 items-center justify-center rounded-lg", iconBg)}>
            {icon}
          </div>
        )}
      </div>
      <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{value}</p>
      {hint && <p className={cn("mt-1.5 text-xs font-medium", hintColor)}>{hint}</p>}
    </Card>
  )
}
