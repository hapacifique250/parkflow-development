import { useState, type FormEvent } from "react"
import { UserPlus, ShieldCheck, Info, CheckCircle2, AlertCircle } from "lucide-react"
import { Card, CardHeader } from "@/components/ui/Card"
import { Button } from "@/components/ui/Button"
import { StatusBadge } from "@/components/ui/Badge"
import { Input, Select } from "@/components/ui/Input"
import { Modal } from "@/components/ui/Modal"
import { PageHeader } from "@/components/ui/PageHeader"
import { useAuth } from "@/context/AuthContext"
import { useToast } from "@/context/ToastContext"
import { authService } from "@/services/auth.service"
import { ApiClientError } from "@/services/api"
import { ROLE_LABELS } from "@/lib/format"
import type { PublicUser, UserRole } from "@/types/api"

const PERMISSION_MATRIX: { capability: string; owner: boolean; manager: boolean; attendant: boolean; cashier: boolean }[] = [
  { capability: "Create & update parking lots", owner: true, manager: false, attendant: false, cashier: false },
  { capability: "Create & update parking slots", owner: true, manager: true, attendant: false, cashier: false },
  { capability: "Delete unused parking slots", owner: true, manager: false, attendant: false, cashier: false },
  { capability: "Create / replace / deactivate pricing rules", owner: true, manager: false, attendant: false, cashier: false },
  { capability: "Preview pricing & view tariffs", owner: true, manager: true, attendant: false, cashier: false },
  { capability: "Record vehicle entry & exit checkout", owner: true, manager: true, attendant: true, cashier: false },
  { capability: "View active sessions & search history", owner: true, manager: true, attendant: true, cashier: true },
  { capability: "Manual session completion & cancellation", owner: true, manager: true, attendant: false, cashier: false },
  { capability: "Create Manager accounts", owner: true, manager: false, attendant: false, cashier: false },
  { capability: "Create Attendant & Cashier accounts", owner: true, manager: true, attendant: false, cashier: false },
]

export function StaffPage() {
  const { permissions } = useAuth()
  const toast = useToast()

  const [createdStaff, setCreatedStaff] = useState<PublicUser[]>([])
  const [modalOpen, setModalOpen] = useState(false)

  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [password, setPassword] = useState("")
  const [role, setRole] = useState<Extract<UserRole, "MANAGER" | "ATTENDANT" | "CASHIER">>(
    permissions.creatableRoles[0] || "ATTENDANT"
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const openModal = () => {
    setName("")
    setEmail("")
    setPhone("")
    setPassword("")
    setRole(permissions.creatableRoles[0] || "ATTENDANT")
    setError(null)
    setModalOpen(true)
  }

  const handleCreateStaff = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!email.trim() && !phone.trim()) {
      setError("Provide at least an email address or a phone number.")
      return
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError("Password must be at least 8 characters with letters and digits.")
      return
    }

    setSaving(true)
    try {
      const created = await authService.createStaff({
        name,
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        password,
        role,
      })
      setCreatedStaff((prev) => [created, ...prev])
      setModalOpen(false)
      toast.success("Staff account created", `${created.name} (${ROLE_LABELS[created.role]})`)
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to create staff account.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="TEAM & ACCESS CONTROL"
        title="Staff & permissions"
        subtitle="Create role-scoped staff accounts and review backend authorization boundaries."
        actions={
          permissions.canCreateStaff ? (
            <Button icon={<UserPlus className="h-4 w-4" />} onClick={openModal}>
              Add staff member
            </Button>
          ) : undefined
        }
      />

      <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50/80 px-4 py-3 text-xs text-sky-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
        <div>
          <p className="font-semibold">Backend staff directory endpoint not yet exposed</p>
          <p className="mt-0.5 text-sky-800">
            The backend currently supports creating staff accounts via <code className="font-mono">POST /api/v1/auth/staff</code>, while listing or modifying existing staff accounts and lot assignments is not yet exposed via HTTP. Staff accounts created in this session appear below.
          </p>
        </div>
      </div>

      {createdStaff.length > 0 && (
        <Card>
          <CardHeader
            title="Created in this session"
            subtitle="Accounts immediately active for sign-in"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">Name</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Contact</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {createdStaff.map((member) => (
                  <tr key={member.id}>
                    <td className="px-5 py-3.5 font-semibold text-slate-900">{member.name}</td>
                    <td className="px-5 py-3.5 text-slate-700">{ROLE_LABELS[member.role]}</td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {member.email || member.phone}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge label="Active" tone="teal" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Role Permissions Matrix */}
      <Card>
        <CardHeader
          title="Role permissions matrix"
          subtitle="Enforced server-side across all protected endpoints"
          action={<ShieldCheck className="h-4 w-4 text-teal-600" />}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3">Capability</th>
                <th className="px-4 py-3 text-center">Owner</th>
                <th className="px-4 py-3 text-center">Manager</th>
                <th className="px-4 py-3 text-center">Attendant</th>
                <th className="px-4 py-3 text-center">Cashier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {PERMISSION_MATRIX.map((row) => (
                <tr key={row.capability} className="hover:bg-slate-50/60">
                  <td className="px-5 py-3 font-medium text-slate-800">{row.capability}</td>
                  {[row.owner, row.manager, row.attendant, row.cashier].map((allowed, idx) => (
                    <td key={idx} className="px-4 py-3 text-center">
                      {allowed ? (
                        <CheckCircle2 className="mx-auto h-4 w-4 text-teal-600" />
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        eyebrow="STAFF PROVISIONING"
        title="Add staff member"
        subtitle="Creates an active staff account in your organization."
      >
        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <form onSubmit={handleCreateStaff} className="space-y-4">
          <Input
            label="Full name"
            placeholder="e.g. Aline Mukamana"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <Select
            label="Role"
            value={role}
            onChange={(e) =>
              setRole(e.target.value as Extract<UserRole, "MANAGER" | "ATTENDANT" | "CASHIER">)
            }
          >
            {permissions.creatableRoles.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Email (optional if phone set)"
              type="email"
              placeholder="staff@company.rw"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Input
              label="Phone (optional if email set)"
              type="tel"
              placeholder="0788123456"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          <Input
            label="Temporary password"
            type="password"
            placeholder="Min 8 chars, letters + numbers"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Create staff account
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
