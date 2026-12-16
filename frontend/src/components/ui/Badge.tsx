import { cn } from "@/lib/utils"

export type BadgeTone = "teal" | "amber" | "red" | "blue" | "slate"

const toneClasses: Record<BadgeTone, string> = {
  teal: "bg-teal-50 text-teal-700 border-teal-200/80",
  amber: "bg-amber-50 text-amber-700 border-amber-200/80",
  red: "bg-red-50 text-red-700 border-red-200/80",
  blue: "bg-sky-50 text-sky-700 border-sky-200/80",
  slate: "bg-slate-100 text-slate-600 border-slate-200",
}

const dotClasses: Record<BadgeTone, string> = {
  teal: "bg-teal-500",
  amber: "bg-amber-500",
  red: "bg-red-500",
  blue: "bg-sky-500",
  slate: "bg-slate-400",
}

export function StatusBadge({
  label,
  tone = "slate",
  dot = true,
  className,
}: {
  label: string
  tone?: BadgeTone
  dot?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        toneClasses[tone],
        className
      )}
    >
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full", dotClasses[tone])} />}
      {label}
    </span>
  )
}
