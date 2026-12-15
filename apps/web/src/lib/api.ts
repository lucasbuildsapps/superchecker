export class ApiError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const res = await fetch(path, {
    credentials: 'same-origin',
    ...rest,
    headers: { ...(json !== undefined ? { 'content-type': 'application/json' } : {}), ...(rest.headers ?? {}) },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? 'error');
  return data as T;
}

// ---- types mirrored from the API ----
export interface Offer { retailer_id: string; price_cents: number; observed_at: string }
export interface ProductSummary {
  id: number; name: string; size_text: string | null; own_brand: string | null; image_url: string | null; nutriscore: string | null;
  price_cents: number | null; max_price_cents: number | null; unit_price_cents: number | null; unit_basis: string | null; retailer_count: number;
  offers: Offer[]; nutrition?: { energy_kcal: number | null; protein: number | null; sugars: number | null };
}
export interface SearchResult {
  query: string; total: number; relaxed: boolean; retailers: string[];
  parsed: { keywords: string[]; interpretation: { kind: string; value: string }[] };
  items: ProductSummary[];
}
export interface Retailer { id: string; name: string; website: string; coverage_status: string; coverage_note: string | null; price_source_note: string | null; offer_count: number }
export interface DataSource { id: string; name: string; url: string; license: string; description: string; data_as_of: string | null; last_import_at: string | null; record_count: number | null }
export interface Meta { retailers: Retailer[]; sources: DataSource[]; assistant: 'local' | 'claude' }
export interface FullOffer {
  id: number; retailer_id: string; retailer_name: string; name: string; url: string | null; size_text: string | null; price_cents: number;
  promo_price_cents: number | null; loyalty_price_cents: number | null; unit_price_cents: number | null; unit_basis: string | null;
  verification: string; observed_at: string; source_name: string; price_source_note: string | null; match_method: string;
}
export interface Facts {
  code: string; name: string; brands: string | null; quantity: string | null; ingredients: string | null; allergens: string | null; traces: string | null;
  nutriscore: string | null; nova: number | null; image_url: string | null; energy_kcal: number | null; fat: number | null; saturated_fat: number | null;
  carbs: number | null; sugars: number | null; fiber: number | null; protein: number | null; salt: number | null; labels_tags: string | null;
  match_method: string; match_confidence: number; last_modified: string | null;
}
export interface ProductDetail {
  product: { id: number; name: string; size_text: string | null; own_brand: string | null; min_price_cents: number | null; min_unit_price_cents?: number | null; retailer_count: number; unit_basis: string | null };
  offers: FullOffer[];
  facts: Facts | null;
  history: { retailer_id: string; observed_on: string; price_cents: number }[];
  pack_sizes?: { id: number; name: string; size_text: string | null; size_value: number; price_cents: number | null; unit_price_cents: number; unit_basis: string | null; retailer_count: number }[];
  retailers_without_data: { id: string; name: string; coverage_note: string | null }[];
}
export interface Alternative extends ProductSummary { reasons: { code: string; detail?: string }[] }
export interface ListSummary { id: string; name: string; item_count: number; checked_count: number; updated_at: string }
export interface ListItem { id: string; product_id: number | null; free_text: string | null; quantity: number; checked: number; product_name: string | null; size_text: string | null; min_price_cents: number | null; retailer_count: number | null; image_url: string | null }
export interface ListDetail { id: string; name: string; items: ListItem[] }
export interface User { id: string; email: string | null; display_name: string | null; lang: 'nl' | 'en'; prefs: { retailers?: string[]; store_id?: string | null; extra_trip_cents?: number; diet?: string[] } }
