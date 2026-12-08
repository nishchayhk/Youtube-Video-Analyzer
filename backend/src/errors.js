export class AppError extends Error {
  constructor(message, { code = "APP_ERROR", status = 500, details } = {}) {
    super(message); this.name = "AppError"; this.code = code; this.status = status; this.details = details;
  }
}
export function publicError(error) {
  if (error instanceof AppError) return { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) };
  return { code: "INTERNAL_ERROR", message: process.env.NODE_ENV === "production" ? "Unexpected server error." : String(error?.message || "Unexpected server error.") };
}
