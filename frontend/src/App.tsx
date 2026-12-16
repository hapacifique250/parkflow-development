import type { ReactNode } from "react"
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom"
import { Loader2 } from "lucide-react"
import { AuthProvider, useAuth } from "@/context/AuthContext"
import { LotProvider } from "@/context/LotContext"
import { ToastProvider } from "@/context/ToastContext"
import { AppShell } from "@/components/layout/AppShell"
import { LoginPage } from "@/pages/auth/LoginPage"
import { RegisterPage } from "@/pages/auth/RegisterPage"
import { ForgotPasswordPage } from "@/pages/auth/ForgotPasswordPage"
import { ResetPasswordPage } from "@/pages/auth/ResetPasswordPage"
import { OverviewPage } from "@/pages/OverviewPage"
import { AttendantDeskPage } from "@/pages/AttendantDeskPage"
import { VehicleEntryPage } from "@/pages/VehicleEntryPage"
import { VehicleExitPage } from "@/pages/VehicleExitPage"
import { LocationsPage } from "@/pages/LocationsPage"
import { ActiveSessionsPage } from "@/pages/ActiveSessionsPage"
import { HistoryPage } from "@/pages/HistoryPage"
import { SessionDetailPage } from "@/pages/SessionDetailPage"
import { PaymentsPage } from "@/pages/PaymentsPage"
import { PricingPage } from "@/pages/PricingPage"
import { ReportsPage } from "@/pages/ReportsPage"
import { StaffPage } from "@/pages/StaffPage"
import { SettingsPage } from "@/pages/SettingsPage"
import type { UserRole } from "@/types/api"

function FullScreenLoader() {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-3 bg-[#F4F7FA] text-slate-600">
      <Loader2 className="h-7 w-7 animate-spin text-teal-600" />
      <p className="text-xs font-medium">Loading ParkFlow...</p>
    </div>
  )
}

function RoleLandingRedirect() {
  const { user, isLoading, permissions } = useAuth()
  if (isLoading) return <FullScreenLoader />
  if (!user) return <Navigate to="/login" replace />
  return <Navigate to={permissions.isAttendantViewPreferred ? "/attendant" : "/overview"} replace />
}

function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading, permissions } = useAuth()
  if (isLoading) return <FullScreenLoader />
  if (isAuthenticated) {
    return (
      <Navigate
        to={permissions.isAttendantViewPreferred ? "/attendant" : "/overview"}
        replace
      />
    )
  }
  return <>{children}</>
}

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[]
  children: ReactNode
}) {
  const { user, isLoading, permissions } = useAuth()
  const location = useLocation()

  if (isLoading) return <FullScreenLoader />
  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }
  if (!allowedRoles.includes(user.role)) {
    return (
      <Navigate
        to={permissions.isAttendantViewPreferred ? "/attendant" : "/overview"}
        replace
      />
    )
  }

  return <AppShell>{children}</AppShell>
}

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <LotProvider>
            <Routes>
              <Route path="/" element={<RoleLandingRedirect />} />

              {/* Auth */}
              <Route
                path="/login"
                element={
                  <PublicOnlyRoute>
                    <LoginPage />
                  </PublicOnlyRoute>
                }
              />
              <Route
                path="/register"
                element={
                  <PublicOnlyRoute>
                    <RegisterPage />
                  </PublicOnlyRoute>
                }
              />
              <Route
                path="/forgot-password"
                element={
                  <PublicOnlyRoute>
                    <ForgotPasswordPage />
                  </PublicOnlyRoute>
                }
              />
              <Route path="/reset-password" element={<ResetPasswordPage />} />

              {/* Protected Workspace */}
              <Route
                path="/overview"
                element={
                  <ProtectedRoute allowedRoles={["SUPER_ADMIN", "PARKING_OWNER", "MANAGER"]}>
                    <OverviewPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/attendant"
                element={
                  <ProtectedRoute
                    allowedRoles={["ATTENDANT", "CASHIER", "MANAGER", "PARKING_OWNER"]}
                  >
                    <AttendantDeskPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/attendant/entry"
                element={
                  <ProtectedRoute allowedRoles={["ATTENDANT", "MANAGER", "PARKING_OWNER"]}>
                    <VehicleEntryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/attendant/exit"
                element={
                  <ProtectedRoute allowedRoles={["ATTENDANT", "MANAGER", "PARKING_OWNER"]}>
                    <VehicleExitPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/locations"
                element={
                  <ProtectedRoute
                    allowedRoles={[
                      "SUPER_ADMIN",
                      "PARKING_OWNER",
                      "MANAGER",
                      "ATTENDANT",
                      "CASHIER",
                    ]}
                  >
                    <LocationsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/sessions"
                element={
                  <ProtectedRoute
                    allowedRoles={["PARKING_OWNER", "MANAGER", "ATTENDANT", "CASHIER"]}
                  >
                    <ActiveSessionsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/sessions/:id"
                element={
                  <ProtectedRoute
                    allowedRoles={["PARKING_OWNER", "MANAGER", "ATTENDANT", "CASHIER"]}
                  >
                    <SessionDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/history"
                element={
                  <ProtectedRoute
                    allowedRoles={["PARKING_OWNER", "MANAGER", "ATTENDANT", "CASHIER"]}
                  >
                    <HistoryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/payments"
                element={
                  <ProtectedRoute
                    allowedRoles={["PARKING_OWNER", "MANAGER", "CASHIER", "ATTENDANT"]}
                  >
                    <PaymentsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/pricing"
                element={
                  <ProtectedRoute allowedRoles={["PARKING_OWNER", "MANAGER"]}>
                    <PricingPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/reports"
                element={
                  <ProtectedRoute allowedRoles={["PARKING_OWNER", "MANAGER"]}>
                    <ReportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/staff"
                element={
                  <ProtectedRoute allowedRoles={["PARKING_OWNER", "MANAGER"]}>
                    <StaffPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute
                    allowedRoles={[
                      "SUPER_ADMIN",
                      "PARKING_OWNER",
                      "MANAGER",
                      "ATTENDANT",
                      "CASHIER",
                    ]}
                  >
                    <SettingsPage />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </LotProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}

export default App
