import type { z } from "zod";
import { AppError } from "./errors/AppError.js";
import { ERROR_CODES } from "./errors/errorCodes.js";
import { getFirstZodErrorMessage } from "./errors/error-helpers.js";

/**
 * Validates `data` against a Zod schema and returns the parsed output.
 * On failure throws an AppError(VALIDATION_FAILED) carrying per-field details.
 */
export const parseWith = <S extends z.ZodType>(schema: S, data: unknown): z.output<S> => {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;

  throw new AppError(
    ERROR_CODES.VALIDATION_FAILED,
    getFirstZodErrorMessage(result.error),
    result.error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    }))
  );
};
