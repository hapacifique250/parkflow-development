import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { setSessionExpiredHandler, tokenStorage } from "@/services/api"
import {
  authService,
  type LoginPayload,
  type RegisterPayload,
} from "@/services/auth.service"
import type { PublicUser, UserRole } from "@/types/api"

export interface RolePermissions {
  canViewOverview: boolean
  canManageLots: boolean
  canManageSlots: boolean
  canDeleteSlots: boolean
  canViewPricing: boolean
  canManagePricing: boolean
  canOperateEntryExit: boolean
  canManualOverride: boolean
  canCreateStaff: boolean
  creatableRoles: Extract<UserRole, "MANAGER" | "ATTENDANT" | "CASHIER">[]
  isAttendantViewPreferred: boolean
}

export function getRolePermissions(role: UserRole | undefined): RolePermissions {
  if (!role) {
    return {
      canViewOverview: false,
      canManageLots: false,
      canManageSlots: false,
      canDeleteSlots: false,
      canViewPricing: false,
      canManagePricing: false,
      canOperateEntryExit: false,
      canManualOverride: false,
      canCreateStaff: false,
      creatableRoles: [],
      isAttendantViewPreferred: false,
    }
  }

  return {
    canViewOverview: role === "PARKING_OWNER" || role === "MANAGER" || role === "SUPER_ADMIN",
    canManageLots: role === "PARKING_OWNER",
    canManageSlots: role === "PARKING_OWNER" || role === "MANAGER",
    canDeleteSlots: role === "PARKING_OWNER",
    canViewPricing: role === "PARKING_OWNER" || role === "MANAGER",
    canManagePricing: role === "PARKING_OWNER",
    canOperateEntryExit:
      role === "ATTENDANT" || role === "MANAGER" || role === "PARKING_OWNER",
    canManualOverride: role === "MANAGER" || role === "PARKING_OWNER",
    canCreateStaff: role === "PARKING_OWNER" || role === "MANAGER",
    creatableRoles:
      role === "PARKING_OWNER"
        ? ["MANAGER", "ATTENDANT", "CASHIER"]
        : role === "MANAGER"
          ? ["ATTENDANT", "CASHIER"]
          : [],
    isAttendantViewPreferred: role === "ATTENDANT" || role === "CASHIER",
  }
}

interface AuthContextValue {
  user: PublicUser | null
  isLoading: boolean
  isAuthenticated: boolean
  permissions: RolePermissions
  login: (payload: LoginPayload) => Promise<PublicUser>
  register: (payload: RegisterPayload) => Promise<PublicUser>
  logout: () => Promise<void>
  logoutAll: () => Promise<void>
  refreshUser: () => Promise<PublicUser | null>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const refreshUser = useCallback(async (): Promise<PublicUser | null> => {
    const token = tokenStorage.getAccessToken()
    if (!token && !tokenStorage.getRefreshToken()) {
      setUser(null)
      return null
    }
    try {
      const profile = await authService.me()
      setUser(profile)
      return profile
    } catch {
      tokenStorage.clear()
      setUser(null)
      return null
    }
  }, [])

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null)
    })

    let active = true
    ;(async () => {
      try {
        await refreshUser()
      } finally {
        if (active) setIsLoading(false)
      }
    })()

    return () => {
      active = false
      setSessionExpiredHandler(null)
    }
  }, [refreshUser])

  const login = useCallback(async (payload: LoginPayload): Promise<PublicUser> => {
    await authService.login(payload)
    const profile = await authService.me()
    setUser(profile)
    return profile
  }, [])

  const register = useCallback(async (payload: RegisterPayload): Promise<PublicUser> => {
    const res = await authService.register(payload)
    setUser(res.user)
    return res.user
  }, [])

  const logout = useCallback(async () => {
    await authService.logout()
    setUser(null)
  }, [])

  const logoutAll = useCallback(async () => {
    await authService.logoutAll()
    setUser(null)
  }, [])

  const permissions = useMemo(() => getRolePermissions(user?.role), [user?.role])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: Boolean(user),
      permissions,
      login,
      register,
      logout,
      logoutAll,
      refreshUser,
    }),
    [user, isLoading, permissions, login, register, logout, logoutAll, refreshUser]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used within AuthProvider")
  return ctx
}
