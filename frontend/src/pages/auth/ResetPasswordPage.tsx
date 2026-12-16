import { useState, type FormEvent } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { CheckCircle2, AlertCircle, KeyRound } from "lucide-react"
import { AuthSplitLayout } from "@/components/layout/AuthSplitLayout"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { authService } from "@/services/auth.service"
import { ApiClientError } from "@/services/api"
import { useToast } from "@/context/ToastContext"

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()

  const token = searchParams.get("token") || ""
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!token || token.length < 20) {
      setError("Invalid or missing reset token. Please request a new password reset link.")
      return
    }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setError("New password must be at least 8 characters with at least one letter and one digit.")
      return
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.")
      return
    }

    setLoading(true)
    try {
      const msg = await authService.resetPassword(token, newPassword)
      setDone(true)
      toast.success("Password updated", msg)
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Unable to reset password.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthSplitLayout>
      {done ? (
        <div>
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-600">
            PASSWORD UPDATED
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            All set to sign in
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Your password has been updated and all previous sessions were signed out for security.
          </p>
          <Button size="lg" className="mt-6 w-full" onClick={() => navigate("/login", { replace: true })}>
            Continue to sign in
          </Button>
        </div>
      ) : (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-600">
            CHOOSE NEW PASSWORD
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Set a new password
          </h2>
          <p className="mt-1.5 text-sm text-slate-500">
            Choose a strong password for your ParkFlow account.
          </p>

          {!token && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs font-medium text-amber-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>No reset token was found in this link. Request a fresh link below.</span>
            </div>
          )}

          {error && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs font-medium text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <Input
              label="New password"
              type="password"
              placeholder="Minimum 8 chars, letters + numbers"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
            <Input
              label="Confirm new password"
              type="password"
              placeholder="Re-enter your new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />

            <Button
              type="submit"
              size="lg"
              loading={loading}
              disabled={!token}
              className="w-full"
              icon={!loading ? <KeyRound className="h-4 w-4" /> : undefined}
            >
              Update password
            </Button>
          </form>

          <div className="mt-6 text-center">
            <Link
              to="/forgot-password"
              className="text-xs font-medium text-teal-600 hover:text-teal-700"
            >
              Request another reset link
            </Link>
          </div>
        </div>
      )}
    </AuthSplitLayout>
  )
}
