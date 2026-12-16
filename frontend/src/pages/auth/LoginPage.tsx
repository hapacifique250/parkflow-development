import { useState, type FormEvent } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { ArrowRight, AlertCircle, Eye, EyeOff } from "lucide-react"
import { AuthSplitLayout } from "@/components/layout/AuthSplitLayout"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { useAuth, getRolePermissions } from "@/context/AuthContext"
import { useToast } from "@/context/ToastContext"
import { ApiClientError } from "@/services/api"

export function LoginPage() {
  const { login } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()

  const [identifier, setIdentifier] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const fromPath = (location.state as { from?: string } | null)?.from

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setFieldErrors({})

    if (!identifier.trim()) {
      setFieldErrors({ identifier: "Email or phone number is required." })
      return
    }
    if (!password) {
      setFieldErrors({ password: "Password is required." })
      return
    }

    setLoading(true)
    try {
      const user = await login({ identifier: identifier.trim(), password })
      toast.success(`Welcome back, ${user.name}`)
      const perms = getRolePermissions(user.role)
      const fallback = perms.isAttendantViewPreferred ? "/attendant" : "/overview"
      navigate(fromPath || fallback, { replace: true })
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFieldErrors(err.fieldErrors)
        if (err.code === "ACCOUNT_LOCKED") {
          const retry = (err.details as { retryAfterSeconds?: number } | undefined)?.retryAfterSeconds
          const mins = retry ? Math.ceil(retry / 60) : 15
          setError(`Account temporarily locked due to too many failed attempts. Try again in about ${mins} minute(s).`)
        } else {
          setError(err.message)
        }
      } else {
        setError("Unable to sign in. Please check your connection and try again.")
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthSplitLayout>
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-600">
          WELCOME BACK
        </p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
          Sign in to ParkFlow
        </h2>
        <p className="mt-1.5 text-sm text-slate-500">
          Enter your email or mobile number and password to access your parking operations.
        </p>

        {error && (
          <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs font-medium text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <Input
            label="Email or phone number"
            type="text"
            autoComplete="username"
            placeholder="owner@company.rw or 0788123456"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            error={fieldErrors.identifier}
            required
          />

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="login-password" className="block text-xs font-medium text-slate-700">
                Password <span className="text-red-500">*</span>
              </label>
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-teal-600 hover:text-teal-700"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {fieldErrors.password && (
              <p className="text-xs font-medium text-red-600">{fieldErrors.password}</p>
            )}
          </div>

          <Button
            type="submit"
            size="lg"
            loading={loading}
            className="w-full"
            icon={!loading ? <ArrowRight className="h-4 w-4" /> : undefined}
          >
            Sign in
          </Button>
        </form>

        <div className="mt-6 border-t border-slate-200 pt-5 text-center text-xs text-slate-500">
          Setting up a new parking company?{" "}
          <Link to="/register" className="font-semibold text-teal-600 hover:text-teal-700">
            Create an owner account
          </Link>
        </div>
      </div>
    </AuthSplitLayout>
  )
}
