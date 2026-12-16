import type { UserRole } from "@/db/schemas/user.schema.js";

/** The authenticated principal attached to `req.user` by `authenticate`. */
export interface AuthUser {
  id: string;
  organizationId: string | null;
  role: UserRole;
  name: string;
  email: string | null;
  phone: string | null;
}
