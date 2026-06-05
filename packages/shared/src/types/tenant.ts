export interface Tenant {
  id: string;
  slug: string;
  name: string;
  plan: 'starter' | 'growth' | 'business' | 'enterprise';
  status: 'active' | 'suspended' | 'trial' | 'cancelled';
  settings: Record<string, unknown>;
  domains: string[];
  branding: BrandingConfig;
  quota_media: number;
  quota_bandwidth: number;
  quota_search: number;
  quota_users: number;
  quota_transforms: number;
  features: string[];
  created_at: string;
  updated_at: string;
}

export interface BrandingConfig {
  colors?: {
    primary?: string;
    secondary?: string;
    accent?: string;
    background?: string;
    text?: string;
  };
  logo?: {
    url?: string;
    favicon?: string;
    og_image?: string;
  };
  login?: {
    title?: string;
    subtitle?: string;
    background_image?: string;
  };
  emails?: {
    from_name?: string;
    from_email?: string;
    logo_url?: string;
    footer_text?: string;
  };
  admin?: {
    panel_title?: string;
    sidebar_logo?: string;
    custom_css?: string;
  };
}

export interface TenantBilling {
  id: string;
  tenant_id: string;
  stripe_customer_id?: string;
  stripe_subscription_id?: string;
  plan: string;
  status: string;
  current_period_start?: string;
  current_period_end?: string;
  trial_end?: string;
}

export interface TenantUsage {
  id: string;
  tenant_id: string;
  date: string;
  media_storage: number;
  bandwidth_bytes: number;
  search_queries: number;
  api_requests: number;
  transforms: number;
}

export interface CreateTenantInput {
  slug: string;
  name: string;
  plan?: Tenant['plan'];
}

export interface UpdateTenantInput {
  name?: string;
  settings?: Record<string, unknown>;
  branding?: BrandingConfig;
  features?: string[];
}
