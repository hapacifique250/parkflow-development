import { describe, it, expect, jest } from "@jest/globals";
import type { Request, Response } from "express";
import { authorize } from "@/middlewares/auth.middleware.js";

const run = (role?: string, allowed: Parameters<typeof authorize> = ["MANAGER"]) => {
  const next = jest.fn();
  const req = { user: role ? { role } : undefined } as unknown as Request;
  authorize(...allowed)(req, {} as Response, next as never);
  return next.mock.calls[0]?.[0] as { code?: string } | undefined;
};

describe("authorize()", () => {
  it("passes an allowed role", () => {
    expect(run("MANAGER")).toBeUndefined();
  });
  it("denies a role not in the list with 403 FORBIDDEN", () => {
    expect(run("CASHIER")?.code).toBe("FORBIDDEN");
  });
  it("gives SUPER_ADMIN no implicit access (deny by default)", () => {
    expect(run("SUPER_ADMIN")?.code).toBe("FORBIDDEN");
  });
  it("returns 401 when no user is attached", () => {
    expect(run(undefined)?.code).toBe("UNAUTHORIZED");
  });
  it("accepts any role in a multi-role list", () => {
    expect(run("PARKING_OWNER", ["PARKING_OWNER", "MANAGER"])).toBeUndefined();
  });
});
