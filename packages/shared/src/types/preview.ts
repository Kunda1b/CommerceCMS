export interface PreviewSession {
  id: string;
  tenant_id: string;
  entry_id?: string;
  token: string;
  password_hash?: string;
  expires_at?: string;
  max_views?: number;
  view_count: number;
  created_by: string;
  created_at: string;
}

export interface CreatePreviewLinkInput {
  entry_id: string;
  password?: string;
  expires_in_hours?: number;
  max_views?: number;
}

export interface PreviewLinkResponse {
  url: string;
  token: string;
  expires_at?: string;
}

export interface PreviewRenderRequest {
  token: string;
  password?: string;
}

export interface PreviewRenderResponse {
  html: string;
  title?: string;
  status: number;
}
