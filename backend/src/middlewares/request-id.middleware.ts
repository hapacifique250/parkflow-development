import { randomUUID } from "node:crypto";
import { type Request, type Response, type NextFunction } from "express";

export const requestId = (_req: Request, res: Response, next: NextFunction): void => {
  const id = randomUUID();
  res.locals.requestId = id;
  res.setHeader("X-Request-ID", id);
  next();
};
