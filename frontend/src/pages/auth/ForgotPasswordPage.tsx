import { useState, type FormEvent } from "react"
import { Link } from "react-router-dom"
import { ArrowLeft, MailCheck, Send, AlertCircle } from "lucide-react"
import { AuthSplitLayout } from "@/components/layout/AuthSplitLayout"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { authService } from "@/services/auth.service"
import { ApiClientError } from "@/services/api"

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("")
  const [loading, setLoading] = useState(false)
  const [sentMessage, setSentMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const msg = await authService.forgotPassword(email)
      setSentMessage(msg)
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Unable to send reset request.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthSplitLayout>
      {sentMessage ? (
        <div>
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
            <MailCheck className="h-6 w-6" />
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-600">
            EMAIL DISPATCHED
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Check your inbox
          </h2>
          <p className="mt-2 text-sm text-slate-600">{sentMessage}</p>
          <p className="mt-2 text-xs text-slate-500">
            Sent for <span className="font-medium text-slate-700">{email}</span>. The reset link expires in 30 minutes and can be used once.
          </p>

          <div className="mt-6 space-y-3">
            <Link to="/login" className="block">
              <Button size="lg" className="w-full">
                Back to sign in
              </Button>
            </Link>
            <Button
              variant="outline"
              size="lg"
              className="w-full"
              onClick={() => setSentMessage(null)}
            >
              Use a different email
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-600">
            PASSWORD RECOVERY
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Reset your password
          </h2>
          <p className="mt-1.5 text-sm text-slate-500">
            Enter your account email address and we will send you a single-use password reset link.
          </p>

          {error && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs font-medium text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <Input
              label="Account email"
              type="email"
              placeholder="name@company.rw"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <Button
              type="submit"
              size="lg"
              loading={loading}
              className="w-full"
              icon={!loading ? <Send className="h-4 w-4" /> : undefined}
            >
              Send reset link
            </Button>
          </form>

          <div className="mt-6 text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to sign in
            </Link>
          </div>
        </div>
      )}
    </AuthSplitLayout>
  )
}
