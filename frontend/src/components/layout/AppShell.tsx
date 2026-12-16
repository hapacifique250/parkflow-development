import { useState, type ReactNode } from "react"
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom"
import {
  LayoutDashboard,
  MapPin,
  CarFront,
  History,
  CreditCard,
  Tag,
  BarChart3,
  Users,
  Settings,
  LogOut,
  Menu,
  X,
  Smartphone,
  WifiOff,
  Wifi,
  ChevronRight,
  LogIn,
  LogOut as ExitIcon,
} from "lucide-react"
import { useAuth } from "@/context/AuthContext"
import { useLots } from "@/context/LotContext"
import { useOnlineStatus } from "@/hooks/useOnlineStatus"
import { ROLE_LABELS } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { UserRole } from "@/types/api"

interface NavItem {
  to: string
  label: string
  icon: typeof LayoutDashboard
  roles: UserRole[]
  section: "OPERATIONS" | "MANAGEMENT" | "ACCOUNT"
}

const NAV_ITEMS: NavItem[] = [
  {
    to: "/overview",
    label: "Overview",
    icon: LayoutDashboard,
    roles: ["SUPER_ADMIN", "PARKING_OWNER", "MANAGER"],
    section: "OPERATIONS",
  },
  {
    to: "/attendant",
    label: "Attendant Desk",
    icon: Smartphone,
    roles: ["ATTENDANT", "CASHIER", "MANAGER", "PARKING_OWNER"],
    section: "OPERATIONS",
  },
  {
    to: "/locations",
    label: "Lots & Slots",
    icon: MapPin,
    roles: ["SUPER_ADMIN", "PARKING_OWNER", "MANAGER", "ATTENDANT", "CASHIER"],
    section: "OPERATIONS",
  },
  {
    to: "/sessions",
    label: "Active Sessions",
    icon: CarFront,
    roles: ["PARKING_OWNER", "MANAGER", "ATTENDANT", "CASHIER"],
    section: "OPERATIONS",
  },
  {
    to: "/history",
    label: "Parking History",
    icon: History,
    roles: ["PARKING_OWNER", "MANAGER", "ATTENDANT", "CASHIER"],
    section: "OPERATIONS",
  },
  {
    to: "/payments",
    label: "Settlements",
    icon: CreditCard,
    roles: ["PARKING_OWNER", "MANAGER", "CASHIER", "ATTENDANT"],
    section: "MANAGEMENT",
  },
  {
    to: "/pricing",
    label: "Pricing Rules",
    icon: Tag,
    roles: ["PARKING_OWNER", "MANAGER"],
    section: "MANAGEMENT",
  },
  {
    to: "/reports",
    label: "Reports",
    icon: BarChart3,
    roles: ["PARKING_OWNER", "MANAGER"],
    section: "MANAGEMENT",
  },
  {
    to: "/staff",
    label: "Staff & Permissions",
    icon: Users,
    roles: ["PARKING_OWNER", "MANAGER"],
    section: "ACCOUNT",
  },
  {
    to: "/settings",
    label: "Account & Settings",
    icon: Settings,
    roles: ["SUPER_ADMIN", "PARKING_OWNER", "MANAGER", "ATTENDANT", "CASHIER"],
    section: "ACCOUNT",
  },
]

const ROUTE_TITLES: Record<string, string> = {
  "/overview": "Overview",
  "/attendant": "Attendant Desk",
  "/attendant/entry": "Register Vehicle",
  "/attendant/exit": "Vehicle Exit",
  "/locations": "Lots & Slots",
  "/sessions": "Active Sessions",
  "/history": "Parking History",
  "/payments": "Settlements & Payments",
  "/pricing": "Pricing Rules",
  "/reports": "Reports",
  "/staff": "Staff & Permissions",
  "/settings": "Account & Settings",
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, permissions, logout } = useAuth()
  const { lots, selectedLotId, setSelectedLotId } = useLots()
  const isOnline = useOnlineStatus()
  const location = useLocation()
  const navigate = useNavigate()
  const [drawerOpen, setDrawerOpen] = useState(false)

  if (!user) return null

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role))
  const sections: ("OPERATIONS" | "MANAGEMENT" | "ACCOUNT")[] = [
    "OPERATIONS",
    "MANAGEMENT",
    "ACCOUNT",
  ]

  const currentTitle =
    ROUTE_TITLES[location.pathname] ||
    (location.pathname.startsWith("/sessions/") ? "Session Detail" : "Dashboard")

  const handleLogout = async () => {
    await logout()
    navigate("/login", { replace: true })
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0F2135] text-white">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 pt-5 pb-4">
        <Link
          to={permissions.isAttendantViewPreferred ? "/attendant" : "/overview"}
          onClick={() => setDrawerOpen(false)}
          className="flex items-center gap-2.5"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0D9488] text-sm font-bold text-white">
            P
          </span>
          <div>
            <span className="block text-sm font-bold leading-tight text-white">ParkFlow</span>
            <span className="block text-[10px] text-slate-400">
              {user.organization?.name || "Platform Operations"}
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Active Lot Switcher */}
      {lots.length > 0 && (
        <div className="px-3 pb-4">
          <label htmlFor="sidebar-lot-select" className="sr-only">
            Active parking lot
          </label>
          <select
            id="sidebar-lot-select"
            value={selectedLotId}
            onChange={(e) => setSelectedLotId(e.target.value)}
            className="w-full rounded-lg border border-[#223B57] bg-[#172D45] px-3 py-2 text-xs font-medium text-white focus:border-teal-400 focus:outline-none"
          >
            {lots.map((lot) => (
              <option key={lot.id} value={lot.id} className="bg-[#0F2135] text-white">
                {lot.name} ({lot.slotCounts.available}/{lot.slotCounts.total} free)
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Navigation Sections */}
      <nav className="flex-1 overflow-y-auto px-3 space-y-5 pb-4" aria-label="Primary navigation">
        {sections.map((section) => {
          const items = visibleNav.filter((i) => i.section === section)
          if (items.length === 0) return null
          return (
            <div key={section}>
              <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {section}
              </p>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setDrawerOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
                          isActive
                            ? "bg-[#172D45] text-white border border-[#274464]"
                            : "text-slate-300 hover:bg-white/5 hover:text-white"
                        )
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0 text-teal-400" />
                      <span>{item.label}</span>
                    </NavLink>
                  )
                })}
              </div>
            </div>
          )
        })}
      </nav>

      {/* Bottom User Card */}
      <div className="border-t border-[#223B57] p-3">
        <div className="flex items-center justify-between gap-2 rounded-lg bg-[#172D45]/70 px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">{user.name}</p>
            <p className="truncate text-[10px] text-slate-400">{ROLE_LABELS[user.role]}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            title="Sign out"
            className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-svh bg-[#F4F7FA] text-slate-900">
      {/* Desktop sidebar */}
      <aside className="no-print hidden lg:block lg:w-64 lg:shrink-0">
        <div className="sticky top-0 h-svh">{sidebarContent}</div>
      </aside>

      {/* Mobile drawer overlay */}
      {drawerOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-[#0F2135] px-4 text-white lg:bg-white lg:text-slate-900 lg:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="rounded-lg p-1.5 text-slate-200 hover:bg-white/10 lg:hidden cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-1.5 text-xs truncate">
              <span className="font-semibold text-white lg:text-slate-500">ParkFlow</span>
              <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <span className="truncate font-semibold text-teal-300 lg:text-slate-900">
                {currentTitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                isOnline
                  ? "border-teal-500/30 bg-teal-500/15 text-teal-300 lg:border-teal-200 lg:bg-teal-50 lg:text-teal-700"
                  : "border-red-400/50 bg-red-500/20 text-red-200 lg:border-red-200 lg:bg-red-50 lg:text-red-700"
              )}
            >
              {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {isOnline ? "Online" : "Offline"}
            </span>

            <span className="hidden sm:inline-flex items-center rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-slate-200 lg:border-slate-200 lg:bg-slate-100 lg:text-slate-700">
              {ROLE_LABELS[user.role]}
            </span>
          </div>
        </header>

        {/* Offline warning banner (Blueprint 11.4) */}
        {!isOnline && (
          <div className="no-print flex items-center justify-center gap-2 bg-red-600 px-4 py-2 text-xs font-medium text-white">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>
              You are offline. Server-authoritative actions (vehicle entry, checkout, and payment confirmation) are paused until connection returns.
            </span>
          </div>
        )}

        {/* Main Workspace */}
        <main className="flex-1 px-4 py-5 pb-24 sm:px-6 lg:px-8 lg:py-6 lg:pb-8">
          <div className="mx-auto w-full max-w-7xl">{children}</div>
        </main>

        {/* Mobile Bottom Action Bar for one-handed operator ergonomics */}
        <nav
          aria-label="Mobile quick navigation"
          className="no-print fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white px-2 py-1.5 lg:hidden"
        >
          <NavLink
            to={permissions.isAttendantViewPreferred ? "/attendant" : "/overview"}
            className={({ isActive }) =>
              cn(
                "flex flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-[10px] font-medium",
                isActive ? "text-teal-700" : "text-slate-500"
              )
            }
          >
            <Smartphone className="h-4 w-4" />
            <span>Home</span>
          </NavLink>

          {permissions.canOperateEntryExit && (
            <NavLink
              to="/attendant/entry"
              className={({ isActive }) =>
                cn(
                  "flex flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-[10px] font-medium",
                  isActive ? "text-teal-700" : "text-slate-500"
                )
              }
            >
              <LogIn className="h-4 w-4" />
              <span>Entry</span>
            </NavLink>
          )}

          {user.role !== "SUPER_ADMIN" && (
            <NavLink
              to="/sessions"
              className={({ isActive }) =>
                cn(
                  "flex flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-[10px] font-medium",
                  isActive ? "text-teal-700" : "text-slate-500"
                )
              }
            >
              <CarFront className="h-4 w-4" />
              <span>Active</span>
            </NavLink>
          )}

          {permissions.canOperateEntryExit && (
            <NavLink
              to="/attendant/exit"
              className={({ isActive }) =>
                cn(
                  "flex flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-[10px] font-medium",
                  isActive ? "text-teal-700" : "text-slate-500"
                )
              }
            >
              <ExitIcon className="h-4 w-4" />
              <span>Exit</span>
            </NavLink>
          )}

          <NavLink
            to="/locations"
            className={({ isActive }) =>
              cn(
                "flex flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-[10px] font-medium",
                isActive ? "text-teal-700" : "text-slate-500"
              )
            }
          >
            <MapPin className="h-4 w-4" />
            <span>Lots & Slots</span>
          </NavLink>
        </nav>
      </div>
    </div>
  )
}
