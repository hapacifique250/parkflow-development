import type { AuthUser } from "./auth.t.js";

declare global {
  namespace Express {
    interface Request {
      /** Set by the `authenticate` middleware on protected routes. */
      user?: AuthUser;
    }
  }
}

export {};
