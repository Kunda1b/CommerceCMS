export interface SearchIndex {
  id: string;
  tenant_id: string;
  name: string;
  source_type: 'content_type' | 'shopify' | 'woocommerce' | 'csv' | 'custom';
  source_config: Record<string, unknown>;
  settings: SearchIndexSettings;
  document_count: number;
  last_synced_at?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SearchIndexSettings {
  searchableAttributes?: string[];
  filterableAttributes?: string[];
  sortableAttributes?: string[];
  rankingRules?: string[];
  distinctAttribute?: string;
  typoTolerance?: TypoToleranceConfig;
  pagination?: { maxTotalHits: number };
}

export interface TypoToleranceConfig {
  enabled: boolean;
  minWordSizeForTypos?: { oneTypo: number; twoTypos: number };
  disableOnAttributes?: string[];
  disableOnWords?: string[];
}

export interface SynonymGroup {
  id: string;
  tenant_id: string;
  index_id: string;
  synonyms: string[];
  type: 'one_way' | 'multi_way';
}

export interface SearchQuery {
  q: string;
  index?: string;
  filters?: Record<string, unknown>;
  page?: number;
  hits_per_page?: number;
}

export interface SearchResult<T = Record<string, unknown>> {
  hits: T[];
  total: number;
  page: number;
  hits_per_page: number;
  facets?: Record<string, Record<string, number>>;
  query_time_ms: number;
}

export interface AutocompleteResult {
  suggestions: Array<{
    text: string;
    score: number;
  }>;
}

export interface SearchAnalytics {
  total_queries: number;
  avg_latency_ms: number;
  p95_latency_ms: number;
  zero_result_rate: number;
  ctr: number;
  popular_queries: Array<{ query: string; count: number; ctr: number }>;
  zero_result_queries: Array<{ query: string; count: number }>;
}
