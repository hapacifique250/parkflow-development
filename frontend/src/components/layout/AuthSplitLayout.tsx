import type { ReactNode } from "react"
import { Link } from "react-router-dom"

const PREVIEW_SLOTS = [
  { code: "A-01", active: false },
  { code: "A-02", active: true },
  { code: "A-03", active: false },
  { code: "A-04", active: true },
  { code: "A-05", active: false },
  { code: "A-06", active: true },
  { code: "B-01", active: false },
  { code: "B-02", active: false },
  { code: "B-03", active: true },
  { code: "B-04", active: false },
  { code: "B-05", active: true },
  { code: "B-06", active: false },
]

export function AuthSplitLayout({
  children,
}: {
  children: ReactNode
}) {
  return (
    <div className="flex min-h-svh flex-col lg:flex-row bg-white">
      {/* Left dark navy brand panel (matches Figma split auth) */}
      <aside className="relative flex flex-col justify-between bg-[#0F2135] px-6 py-8 text-white lg:w-[44%] lg:px-12 lg:py-12 overflow-hidden">
        <div className="relative z-10">
          <Link to="/login" className="inline-flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0D9488] text-lg font-bold text-white shadow-sm">
              P
            </span>
            <div>
              <span className="text-lg font-bold tracking-tight text-white">ParkFlow</span>
              <span className="block text-[11px] text-slate-400">Parking Operations</span>
            </div>
          </Link>
        </div>

        <div className="relative z-10 my-10 lg:my-0">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-teal-400">
            OPERATIONS PLATFORM
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-[42px] lg:leading-[1.15]">
            Every space.
            <br />
            Every shift.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-300">
            Real-time slot visibility, photographic entry &amp; exit evidence, automated duration billing, and audit-ready shift oversight across every parking lot.
          </p>

          {/* Stylized parking slot matrix visual */}
          <div className="mt-8 hidden rounded-2xl border border-[#223B57] bg-[#132940]/80 p-4 sm:block max-w-md">
            <div className="mb-3 flex items-center justify-between text-[11px] text-slate-400">
              <span>Live Bay Telemetry</span>
              <span className="inline-flex items-center gap-1.5 text-teal-400">
                <span className="h-1.5 w-1.5 rounded-full bg-teal-400" />
                Synced
              </span>
            </div>
            <div className="grid grid-cols-6 gap-2">
              {PREVIEW_SLOTS.map((slot) => (
                <div
                  key={slot.code}
                  className={
                    slot.active
                      ? "flex h-12 flex-col items-center justify-center rounded-lg border border-teal-400/50 bg-teal-500/15 text-[10px] font-semibold text-teal-300 shadow-[0_0_12px_rgba(20,184,166,0.18)]"
                      : "flex h-12 flex-col items-center justify-center rounded-lg border border-[#243E5C] bg-[#0F2135]/70 text-[10px] font-medium text-slate-500"
                  }
                >
                  <span>{slot.code}</span>
                  <span
                    className={
                      slot.active
                        ? "mt-1 h-1.5 w-1.5 rounded-full bg-teal-400"
                        : "mt-1 h-1.5 w-1.5 rounded-full bg-slate-600"
                    }
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        <p className="relative z-10 hidden text-xs text-slate-500 lg:block">
          ParkFlow Platform · Role-scoped digital parking management
        </p>
      </aside>

      {/* Right clean white form panel */}
      <main className="flex flex-1 items-center justify-center px-5 py-10 sm:px-10 lg:px-16">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  )
}
