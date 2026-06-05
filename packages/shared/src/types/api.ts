export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  next_cursor?: string;
  prev_cursor?: string;
}

export interface ApiListParams {
  cursor?: string;
  limit?: number;
  search?: string;
  sort?: string;
  filters?: Record<string, unknown>;
}

export interface AuthHeaders {
  authorization: string;
  'x-tenant-id'?: string;
  'x-idempotency-key'?: string;
}

export interface RequestContext {
  tenant_id: string;
  user_id: string;
  roles: string[];
  permissions: string[];
  is_superadmin: boolean;
}
