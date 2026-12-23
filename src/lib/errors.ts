/** An error whose message is safe to show to the user, with the HTTP status it maps to. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const notFound = () =>
  new AppError(404, "not_found", "This document doesn't exist, or you don't have access to it.");

export const forbidden = (message: string) => new AppError(403, "forbidden", message);

export const badRequest = (message: string) => new AppError(400, "bad_request", message);
