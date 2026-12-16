import { useEffect, useState, type FormEvent } from "react"
import { useNavigate } from "react-router-dom"
import { Activity, KeyRound, LogOut, ShieldCheck, AlertCircle } from "lucide-react"
import { Card, CardHeader } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { StatusBadge } from "@/components/ui/Badge"
import { Input } from "@/components/ui/Input"
import { PageHeader } from "@/components/ui/PageHeader"
import { useAuth } from "@/context/AuthContext"
import { useToast } from "@/context/ToastContext"
import { authService } from "@/services/auth.service"
import { ApiClientError, checkBackendHealth } from "@/services/api"
import { formatDateTime, ROLE_LABELS } from "@/lib/format"
import type { HealthResponse } from "@/types/api"

export function SettingsPage() {
  const { user, logoutAll } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [healthError, setHealthError] = useState(false)

  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [changingPassword, setChangingPassword] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [signingOutAll, setSigningOutAll] = useState(false)

  useEffect(() => {
    let active = true
    checkBackendHealth()
      .then((res) => {
        if (active) {
          setHealth(res)
          setHealthError(false)
        }
      })
      .catch(() => {
        if (active) setHealthError(true)
      })
    return () => {
      active = false
    }
  }, [])

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault()
    setPasswordError(null)
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setPasswordError("New password must be 8+ characters with at least one letter and one digit.")
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.")
      return
    }

    setChangingPassword(true)
    try {
      await authService.changePassword({ currentPassword, newPassword })
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      toast.success("Password updated", "Other signed-in devices were signed out.")
    } catch (err) {
      setPasswordError(
        err instanceof ApiClientError ? err.message : "Failed to change password."
      )
    } finally {
      setChangingPassword(false)
    }
  }

  const handleLogoutAll = async () => {
    setSigningOutAll(true)
    try {
      await logoutAll()
      toast.info("Signed out from all devices")
      navigate("/login", { replace: true })
    } finally {
      setSigningOutAll(false)
    }
  }

  if (!user) return null

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="WORKSPACE & SECURITY"
        title="Account & settings"
        subtitle="Review organization details, service health, and security credentials."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Account & Organization Summary */}
        <Card>
          <CardHeader title="Profile & organization" subtitle="Authenticated session metadata" />
          <dl className="divide-y divide-slate-100 px-5 text-xs">
            <div className="flex justify-between py-3.5">
              <dt className="text-slate-500">Name</dt>
              <dd className="font-semibold text-slate-900">{user.name}</dd>
            </div>
            <div className="flex justify-between py-3.5">
              <dt className="text-slate-500">Role</dt>
              <dd className="font-medium text-slate-900">{ROLE_LABELS[user.role]}</dd>
            </div>
            <div className="flex justify-between py-3.5">
              <dt className="text-slate-500">Email</dt>
              <dd className="font-medium text-slate-900">{user.email || "—"}</dd>
            </div>
            <div className="flex justify-between py-3.5">
              <dt className="text-slate-500">Phone</dt>
              <dd className="font-medium text-slate-900">{user.phone || "—"}</dd>
            </div>
            <div className="flex justify-between py-3.5">
              <dt className="text-slate-500">Organization</dt>
              <dd className="font-semibold text-slate-900">
                {user.organization ? user.organization.name : "Platform Scope"}
              </dd>
            </div>
            <div className="flex justify-between py-3.5">
              <dt className="text-slate-500">Billing currency</dt>
              <dd className="font-semibold text-slate-900">
                {user.organization?.currency || "RWF"}
              </dd>
            </div>
            <div className="flex justify-between py-3.5">
              <dt className="text-slate-500">Last login</dt>
              <dd className="font-medium text-slate-900">{formatDateTime(user.lastLoginAt)}</dd>
            </div>
          </dl>
        </Card>

        {/* Change Password */}
        <Card>
          <CardHeader
            title="Change password"
            subtitle="Updating your password revokes refresh tokens on other devices"
            action={<KeyRound className="h-4 w-4 text-teal-600" />}
          />
          <div className="p-5">
            {passwordError && (
              <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{passwordError}</span>
              </div>
            )}
            <form onSubmit={handleChangePassword} className="space-y-4">
              <Input
                label="Current password"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
              <Input
                label="New password"
                type="password"
                placeholder="Min 8 chars, letters + digits"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              <Input
                label="Confirm new password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
              <Button type="submit" loading={changingPassword}>
                Update password
              </Button>
            </form>
          </div>
        </Card>

        {/* Backend Health & Sessions */}
        <Card className="lg:col-span-2">
          <CardHeader
            title="System health & active sessions"
            subtitle="Live backend API connectivity and session revocation"
            action={<Activity className="h-4 w-4 text-teal-600" />}
          />
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-900">API Service Status:</span>
                {health ? (
                  <StatusBadge label={`Healthy (${health.status})`} tone="teal" />
                ) : healthError ? (
                  <StatusBadge label="Unreachable" tone="red" />
                ) : (
                  <StatusBadge label="Checking..." tone="slate" />
                )}
              </div>
              {health && (
                <p className="text-xs text-slate-500">
                  Server UTC clock: {formatDateTime(health.currentTime)}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <Button
                variant="outline"
                className="text-red-600 border-red-200 hover:bg-red-50"
                loading={signingOutAll}
                icon={<LogOut className="h-4 w-4" />}
                onClick={() => void handleLogoutAll()}
              >
                Sign out from all devices
              </Button>
            </div>
          </div>
          <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3 flex items-center gap-2 text-[11px] text-slate-500">
            <ShieldCheck className="h-4 w-4 text-teal-600 shrink-0" />
            <span>
              Sessions use short-lived JWT access tokens and rotating refresh tokens with reuse detection.
            </span>
          </div>
        </Card>
      </div>
    </div>
  )
}
