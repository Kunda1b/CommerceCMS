export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public statusCode: number = 500,
    public details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }

  static badRequest(message: string, details?: Record<string, unknown>) {
    return new AppError('BAD_REQUEST', message, 400, details);
  }

  static unauthorized(message = 'Unauthorized') {
    return new AppError('UNAUTHORIZED', message, 401);
  }

  static forbidden(message = 'Forbidden') {
    return new AppError('FORBIDDEN', message, 403);
  }

  static notFound(message = 'Resource not found') {
    return new AppError('NOT_FOUND', message, 404);
  }

  static conflict(message: string) {
    return new AppError('CONFLICT', message, 409);
  }

  static validation(details: Record<string, unknown>) {
    return new AppError('VALIDATION_ERROR', 'Validation failed', 422, details);
  }

  static tooMany(message = 'Rate limit exceeded') {
    return new AppError('TOO_MANY_REQUESTS', message, 429);
  }

  static internal(message = 'Internal server error') {
    return new AppError('INTERNAL_ERROR', message, 500);
  }

  static tenantQuotaExceeded(resource: string) {
    return new AppError(
      'QUOTA_EXCEEDED',
      `Tenant quota exceeded for: ${resource}`,
      429,
      { resource },
    );
  }

  static tenantSuspended() {
    return new AppError(
      'TENANT_SUSPENDED',
      'This tenant account has been suspended',
      403,
    );
  }

  static previewExpired() {
    return new AppError('PREVIEW_EXPIRED', 'This preview link has expired', 410);
  }

  static previewExhausted() {
    return new AppError('PREVIEW_EXHAUSTED', 'This preview link has reached its maximum views', 410);
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
