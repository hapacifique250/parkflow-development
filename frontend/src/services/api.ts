import type {
  ApiErrorDetail,
  ApiErrorResponse,
  ApiSuccessResponse,
  AuthTokens,
  HealthResponse,
} from "@/types/api"

const ACCESS_KEY = "parkflow.access_token"
const REFRESH_KEY = "parkflow.refresh_token"

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, "") || "/api/v1"
const HEALTH_URL = API_BASE_URL.endsWith("/api/v1")
  ? `${API_BASE_URL.slice(0, -"/api/v1".length)}/health`
  : "/health"

export class ApiClientError extends Error {
  readonly code: string
  readonly status: number
  readonly details?: ApiErrorDetail[] | { retryAfterSeconds?: number } | unknown

  constructor(
    message: string,
    code = "REQUEST_FAILED",
    status = 500,
    details?: unknown
  ) {
    super(message)
    this.name = "ApiClientError"
    this.code = code
    this.status = status
    this.details = details
  }

  get fieldErrors(): Record<string, string> {
    if (!Array.isArray(this.details)) return {}
    const out: Record<string, string> = {}
    for (const item of this.details) {
      if (item && typeof item === "object" && "field" in item && "message" in item) {
        const field = String((item as ApiErrorDetail).field || "")
        if (field) out[field] = String((item as ApiErrorDetail).message)
      }
    }
    return out
  }
}

export const tokenStorage = {
  getAccessToken: () => localStorage.getItem(ACCESS_KEY),
  getRefreshToken: () => localStorage.getItem(REFRESH_KEY),
  setTokens: (tokens: AuthTokens) => {
    localStorage.setItem(ACCESS_KEY, tokens.accessToken)
    localStorage.setItem(REFRESH_KEY, tokens.refreshToken)
  },
  clear: () => {
    localStorage.removeItem(ACCESS_KEY)
    localStorage.removeItem(REFRESH_KEY)
  },
}

let refreshPromise: Promise<AuthTokens | null> | null = null
let onSessionExpired: (() => void) | null = null

export function setSessionExpiredHandler(handler: (() => void) | null): void {
  onSessionExpired = handler
}

async function performTokenRefresh(): Promise<AuthTokens | null> {
  const refreshToken = tokenStorage.getRefreshToken()
  if (!refreshToken) return null

  try {
    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    })

    if (!res.ok) {
      tokenStorage.clear()
      onSessionExpired?.()
      return null
    }

    const payload = (await res.json()) as ApiSuccessResponse<{ tokens: AuthTokens }>
    if (payload.success && payload.data?.tokens) {
      tokenStorage.setTokens(payload.data.tokens)
      return payload.data.tokens
    }
    tokenStorage.clear()
    onSessionExpired?.()
    return null
  } catch {
    return null
  }
}

async function refreshTokensOnce(): Promise<AuthTokens | null> {
  if (!refreshPromise) {
    refreshPromise = performTokenRefresh().finally(() => {
      refreshPromise = null
    })
  }
  return refreshPromise
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
  body?: unknown
  formData?: FormData
  headers?: Record<string, string>
  auth?: boolean
  signal?: AbortSignal
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {}
): Promise<ApiSuccessResponse<T>> {
  const { method = "GET", body, formData, headers = {}, auth = true, signal } = options

  const buildHeaders = (accessToken: string | null): HeadersInit => {
    const hdrs: Record<string, string> = { ...headers }
    if (!formData && body !== undefined && !hdrs["Content-Type"]) {
      hdrs["Content-Type"] = "application/json"
    }
    if (auth && accessToken) {
      hdrs["Authorization"] = `Bearer ${accessToken}`
    }
    return hdrs
  }

  const execute = (accessToken: string | null) =>
    fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: buildHeaders(accessToken),
      body: formData ? formData : body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    })

  let response: Response
  try {
    response = await execute(auth ? tokenStorage.getAccessToken() : null)
  } catch (err) {
    throw new ApiClientError(
      err instanceof Error ? err.message : "Network connection failed. Check your internet and try again.",
      "NETWORK_ERROR",
      0
    )
  }

  // Attempt single refresh if access token is rejected/expired
  if (response.status === 401 && auth && tokenStorage.getRefreshToken()) {
    const refreshed = await refreshTokensOnce()
    if (refreshed) {
      try {
        response = await execute(refreshed.accessToken)
      } catch (err) {
        throw new ApiClientError(
          err instanceof Error ? err.message : "Network connection failed.",
          "NETWORK_ERROR",
          0
        )
      }
    }
  }

  let json: unknown = null
  const contentType = response.headers.get("content-type") || ""
  if (contentType.includes("application/json")) {
    json = await response.json().catch(() => null)
  }

  if (!response.ok) {
    const errPayload = json as ApiErrorResponse | null
    const code = errPayload?.error?.code || `HTTP_${response.status}`
    const message =
      errPayload?.error?.message ||
      (response.status === 413
        ? "File exceeds maximum allowed size (5 MB)."
        : `Request failed with status ${response.status}`)
    throw new ApiClientError(message, code, response.status, errPayload?.error?.details)
  }

  return json as ApiSuccessResponse<T>
}

export async function checkBackendHealth(): Promise<HealthResponse> {
  const res = await fetch(HEALTH_URL)
  if (!res.ok) {
    throw new ApiClientError("Health check failed", "HEALTH_ERROR", res.status)
  }
  return (await res.json()) as HealthResponse
}
