export interface MediaAsset {
  id: string;
  tenant_id: string;
  filename: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  width?: number;
  height?: number;
  duration_secs?: number;
  storage_key: string;
  cdn_url?: string;
  alt_text?: string;
  tags?: string[];
  folder: string;
  checksum?: string;
  is_archived: boolean;
  metadata: Record<string, unknown>;
  uploaded_by: string;
  created_at: string;
}

export interface MediaTransform {
  id: string;
  asset_id: string;
  tenant_id: string;
  params: TransformParams;
  storage_key: string;
  cdn_url?: string;
  size_bytes?: number;
  created_at: string;
}

export interface TransformParams {
  w?: number;
  h?: number;
  fit?: 'clip' | 'crop' | 'scale' | 'fill' | 'fillmax' | 'pad';
  f?: 'webp' | 'avif' | 'jpeg' | 'png';
  q?: number;
  blur?: number;
  sharpen?: number;
  brightness?: number;
  contrast?: number;
  dpr?: number;
}

export interface UploadUrlResponse {
  upload_url: string;
  asset_id: string;
  expires_at: string;
}

export interface ConfirmUploadInput {
  asset_id: string;
  storage_key: string;
  size_bytes: number;
  checksum?: string;
}
