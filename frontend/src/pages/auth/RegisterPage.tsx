import { useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router-dom"
import { ArrowRight, AlertCircle } from "lucide-react"
import { AuthSplitLayout } from "@/components/layout/AuthSplitLayout"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { useAuth } from "@/context/AuthContext"
import { useToast } from "@/context/ToastContext"
import { ApiClientError } from "@/services/api"

export function RegisterPage() {
  const { register } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const [organizationName, setOrganizationName] = useState("")
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setFieldErrors({})

    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setFieldErrors({
        password: "Password must be at least 8 characters with at least one letter and one digit.",
      })
      return
    }

    setLoading(true)
    try {
      const user = await register({
        organizationName,
        name,
        email,
        phone: phone.trim() || undefined,
        password,
      })
      toast.success("Organization workspace created", `Welcome to ParkFlow, ${user.name}`)
      navigate("/overview", { replace: true })
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFieldErrors(err.fieldErrors)
        setError(err.message)
      } else {
        setError("Unable to create account. Please try again.")
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthSplitLayout>
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-600">
          GET STARTED
        </p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
          Create organization account
        </h2>
        <p className="mt-1.5 text-sm text-slate-500">
          Register your parking company and primary Parking Owner account.
        </p>

        {error && (
          <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs font-medium text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <Input
            label="Organization / company name"
            placeholder="e.g. Kigali Central Parking Ltd"
            value={organizationName}
            onChange={(e) => setOrganizationName(e.target.value)}
            error={fieldErrors.organizationName}
            required
          />

          <Input
            label="Your full name"
            placeholder="e.g. Jean-Paul Mugisha"
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={fieldErrors.name}
            required
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Work email"
              type="email"
              placeholder="owner@company.rw"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={fieldErrors.email}
              required
            />

            <Input
              label="Mobile phone (optional)"
              type="tel"
              placeholder="0788123456"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              error={fieldErrors.phone}
            />
          </div>

          <Input
            label="Password"
            type="password"
            placeholder="Minimum 8 chars, letters + numbers"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
            hint="Use 8–64 characters including at least one letter and one number."
            required
          />

          <Button
            type="submit"
            size="lg"
            loading={loading}
            className="w-full"
            icon={!loading ? <ArrowRight className="h-4 w-4" /> : undefined}
          >
            Create workspace
          </Button>
        </form>

        <div className="mt-6 border-t border-slate-200 pt-5 text-center text-xs text-slate-500">
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-teal-600 hover:text-teal-700">
            Sign in instead
          </Link>
        </div>
      </div>
    </AuthSplitLayout>
  )
}
