import { apiRequest, tokenStorage } from "@/services/api"
import type { AuthTokens, PublicUser, UserRole } from "@/types/api"

export interface LoginPayload {
  identifier: string
  password: string
}

export interface RegisterPayload {
  organizationName: string
  name: string
  email: string
  phone?: string
  password: string
}

export interface CreateStaffPayload {
  name: string
  email?: string
  phone?: string
  password: string
  role: Extract<UserRole, "MANAGER" | "ATTENDANT" | "CASHIER">
}

export interface ChangePasswordPayload {
  currentPassword: string
  newPassword: string
}

export const authService = {
  async login(payload: LoginPayload): Promise<AuthTokens> {
    const res = await apiRequest<{ tokens: AuthTokens }>("/auth/login", {
      method: "POST",
      body: payload,
      auth: false,
    })
    tokenStorage.setTokens(res.data.tokens)
    return res.data.tokens
  },

  async register(payload: RegisterPayload): Promise<{ user: PublicUser; tokens: AuthTokens }> {
    const cleanPhone = payload.phone?.trim()
    const body = {
      organizationName: payload.organizationName.trim(),
      name: payload.name.trim(),
      email: payload.email.trim(),
      password: payload.password,
      ...(cleanPhone ? { phone: cleanPhone } : {}),
    }
    const res = await apiRequest<{ user: PublicUser; tokens: AuthTokens }>("/auth/register", {
      method: "POST",
      body,
      auth: false,
    })
    tokenStorage.setTokens(res.data.tokens)
    return res.data
  },

  async me(): Promise<PublicUser> {
    const res = await apiRequest<{ user: PublicUser }>("/auth/me")
    return res.data.user
  },

  async logout(): Promise<void> {
    const refreshToken = tokenStorage.getRefreshToken()
    try {
      if (refreshToken) {
        await apiRequest<null>("/auth/logout", {
          method: "POST",
          body: { refreshToken },
          auth: false,
        })
      }
    } finally {
      tokenStorage.clear()
    }
  },

  async logoutAll(): Promise<void> {
    try {
      await apiRequest<null>("/auth/logout-all", { method: "POST" })
    } finally {
      tokenStorage.clear()
    }
  },

  async forgotPassword(email: string): Promise<string> {
    const res = await apiRequest<null>("/auth/forgot-password", {
      method: "POST",
      body: { email: email.trim() },
      auth: false,
    })
    return res.message || "If an account exists for that email, a reset link has been sent."
  },

  async resetPassword(token: string, newPassword: string): Promise<string> {
    const res = await apiRequest<null>("/auth/reset-password", {
      method: "POST",
      body: { token, newPassword },
      auth: false,
    })
    return res.message || "Password reset successful. Please sign in."
  },

  async changePassword(payload: ChangePasswordPayload): Promise<AuthTokens> {
    const res = await apiRequest<{ tokens: AuthTokens }>("/auth/change-password", {
      method: "POST",
      body: payload,
    })
    tokenStorage.setTokens(res.data.tokens)
    return res.data.tokens
  },

  async createStaff(payload: CreateStaffPayload): Promise<PublicUser> {
    const body = {
      name: payload.name.trim(),
      password: payload.password,
      role: payload.role,
      ...(payload.email?.trim() ? { email: payload.email.trim() } : {}),
      ...(payload.phone?.trim() ? { phone: payload.phone.trim() } : {}),
    }
    const res = await apiRequest<{ user: PublicUser }>("/auth/staff", {
      method: "POST",
      body,
    })
    return res.data.user
  },
}
