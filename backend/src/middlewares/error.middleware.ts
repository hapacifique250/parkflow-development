import { type Request, type Response, type NextFunction } from "express";
import { AppError } from "../utils/errors/AppError.js";
import { ERROR_CODES } from "../utils/errors/errorCodes.js";

/** Fallback for requests that matched no route. Mount after all routes. */
export const notFoundHandler = (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  next(new AppError(ERROR_CODES.NOT_FOUND, `Route ${req.method} ${req.path} not found.`));
};

interface ErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    timestamp: string;
    details?: unknown;
  };
}

/**
 * Determines if detailed error info should be shown
 * Shows in development OR when DEBUG_MODE is explicitly enabled
 */
const shouldShowDetailedErrors = (): boolean => {
  return (
    process.env.NODE_ENV === "development" || process.env.DEBUG_MODE === "true"
  );
};

export const errorHandler = (
  err: Error | AppError,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const _next = next; // Retain a reference to `next` to satisfy the linter/type requirement

  // express.json() throws a plain SyntaxError for malformed bodies: that's a 400, not a 500.
  if ((err as { type?: string }).type === "entity.parse.failed") {
    err = new AppError(ERROR_CODES.BAD_REQUEST, "Malformed JSON in request body.");
  }

  const showDetails = shouldShowDetailedErrors();

  // Log in development/debug mode
  if (showDetails) {
    console.error("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    console.error("🔴 Error occurred:");
    console.error("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    console.error(`Path: ${req.method} ${req.path}`);
    console.error(`Time: ${new Date().toISOString()}`);
    console.error("Error:", err);
    console.error("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");
  }

  // If it's our custom AppError
  if (err instanceof AppError) {
    const response: ErrorResponse = {
      success: false,
      error: {
        code: err.code,
        message: err.message,
        timestamp: err.timestamp,
      },
    };

    // Include details if they exist
    if (err.details) {
      response.error.details = err.details;
    }

    return res.status(err.statusCode).json(response);
  }

  // Handle unexpected errors
  console.error("Unexpected error:", err);

  const response: ErrorResponse = {
    success: false,
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred.",
      timestamp: new Date().toISOString(),
    },
  };

  return res.status(500).json(response);
};
