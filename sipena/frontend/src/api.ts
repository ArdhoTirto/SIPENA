/** Klien REST API backend SIPENA. Semua data berasal dari FastAPI, tidak ada data dummy. */

const BASE = import.meta.env.VITE_API_URL ?? '';
const TOKEN_KEY = 'sipena_token';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function getToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}
export function setToken(t: string | null) {
  try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch { /* abaikan */ }
}

function detailMessage(body: unknown, fallback: string): string {
  const d = (body as { detail?: unknown })?.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d)) {
    return d.map((e: { loc?: unknown[]; msg?: string }) => `${(e.loc ?? []).slice(1).join('.')}: ${e.msg}`).join('; ');
  }
  return fallback;
}

function serverDownMessage(status: number): string {
  if (status === 502 || status === 503 || status === 504)
    return 'Server sedang restart atau kehabisan memori (paket gratis). Tunggu 1–2 menit, lalu coba lagi.';
  if (status === 413) return 'File terlalu besar untuk diunggah ke server.';
  return `Server memberi jawaban yang tidak terduga (${status}). Coba lagi sebentar lagi.`;
}

type Params = Record<string, string | number | boolean | null | undefined>;

async function request<T>(method: string, path: string, opts: { params?: Params; json?: unknown; form?: FormData | URLSearchParams } = {}): Promise<T> {
  const url = new URL(BASE + path, window.location.origin);
  for (const [k, v] of Object.entries(opts.params ?? {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (opts.json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opts.json); }
  else if (opts.form) body = opts.form;

  let res: Response;
  try {
    res = await fetch(url, { method, headers, body });
  } catch {
    throw new ApiError(0, 'Tidak dapat terhubung ke server API. Pastikan backend berjalan.');
  }
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      // Jawaban bukan JSON (mis. halaman error HTML dari hosting saat server restart/kehabisan memori)
      throw new ApiError(res.status, serverDownMessage(res.status));
    }
  }
  if (!res.ok) {
    if (res.status === 401 && token) {
      setToken(null);
      window.dispatchEvent(new Event('sipena:logout'));
    }
    throw new ApiError(res.status, detailMessage(data, `Kesalahan server (${res.status})`));
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, params?: Params) => request<T>('GET', path, { params }),
  post: <T>(path: string, json?: unknown) => request<T>('POST', path, { json }),
  patch: <T>(path: string, json: unknown) => request<T>('PATCH', path, { json }),
  put: <T>(path: string, json: unknown) => request<T>('PUT', path, { json }),
  upload: <T>(path: string, form: FormData) => request<T>('POST', path, { form }),
  login: (username: string, password: string) =>
    request<LoginRes>('POST', '/api/auth/login', { form: new URLSearchParams({ username, password }) }),
};

// ---------- Tipe respons backend ----------
export type Role = 'admin' | 'owner' | 'kasir' | 'gudang';

export interface LoginRes { access_token: string; role: Role; full_name: string }
export interface MeRes { id: number; username: string; full_name: string; role: Role; is_active: boolean }
export interface CategoryRes { id: number; name: string }
export interface ProductRes {
  id: number; sku: string; name: string; category_id: number | null; category_name: string | null;
  unit_price: number; cost_price: number; stock: number; lead_time_days: number; is_active: boolean;
}
export interface RestockRes {
  product_id: number; sku: string; product_name: string; current_stock: number; avg_daily_pred: number;
  reorder_point: number; suggested_order_qty: number; days_of_cover: number | null; status: 'Kritis' | 'Perlu restock' | 'Aman';
}
export interface SaleRes {
  id: number; invoice_no: string; sale_date: string; cashier_name: string | null; total_amount: number;
  payment_method: string; source: string;
  items: { product_id: number; product_name: string; quantity: number; unit_price: number; subtotal: number }[];
}
export interface MovementRes {
  id: number; product_id: number; product_name: string; movement_type: 'IN' | 'OUT_SALE' | 'ADJUST';
  quantity: number; stock_after: number; reference: string | null; note: string | null; username: string | null; created_at: string;
}
export interface OverviewRes {
  kpi: {
    revenue: number; transactions: number; items: number; avg_basket: number;
    revenue_prev: number; transactions_prev: number; items_prev: number; avg_basket_prev: number;
    top_product?: string; busiest_day?: string;
  };
  daily: { date: string; qty: number; revenue: number; trx: number }[];
  top_products: { product: string; qty: number; revenue: number }[];
  by_category: { category: string; qty: number; revenue: number }[];
  by_weekday: { day: string; qty: number; revenue: number }[];
  by_hour: { hour: number; transactions: number; revenue: number }[];
}
export interface ForecastRes {
  product_id: number; product_name: string; model_version: string; horizon_days: number;
  history: { date: string; qty: number }[];
  forecast: { date: string; qty: number; lo: number | null; hi: number | null }[];
  total_pred_qty: number; total_pred_revenue: number; avg_daily_pred: number; current_stock: number;
  lead_time_days: number; safety_stock: number; reorder_point: number; suggested_order_qty: number;
  status: string; insight: string; sigma: number; backtest_wape: number | null; backtest_rmse: number | null;
}
export interface ModelMeta {
  version: string; trained_at: string; best_model: string; 'improvement_vs_baseline_%': number;
  evaluation: string; features: string[]; n_products: number; data_start: string; data_end: string;
  results: { model: string; MAE: number; RMSE: number; 'WAPE_%': number; folds: { origin: string; 'WAPE_%': number }[] }[];
  feature_importance: Record<string, number> | null;
}
export interface UserRes { id: number; username: string; full_name: string; role: Role; is_active: boolean; created_at: string }
export interface AuditRes { id: number; time: string; user: string; action: string; entity: string; entity_id: string | null; detail: string | null }
export interface ImportRes {
  rows_in_file: number; rows_valid: number; rows_dropped: number;
  new_products: number; sales_inserted: number; items_inserted: number;
}

// ---------- Pengadaan, pengaturan, laporan ----------
export interface SupplierRes {
  id: number; name: string; contact_person: string | null; phone: string | null;
  email: string | null; address: string | null; is_active: boolean;
}
export type POStatus = 'ORDERED' | 'PARTIAL' | 'RECEIVED' | 'CANCELLED';
export interface PORes {
  id: number; po_number: string; supplier_id: number; supplier_name: string; status: POStatus;
  order_date: string; expected_date: string | null; closed_at: string | null; note: string | null;
  total_amount: number; created_by: string | null;
  items: { id: number; product_id: number; product_name: string; qty_ordered: number; qty_received: number; unit_cost: number; subtotal: number }[];
}
export interface SettingsRes { store_name: string; address: string | null; phone: string | null; receipt_footer: string | null }

/** Unduh file (laporan) dengan token login, lalu simpan lewat browser. */
export async function download(path: string, params: Params, fallbackName: string) {
  const url = new URL(BASE + path, window.location.origin);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch {
    throw new ApiError(0, 'Tidak dapat terhubung ke server API.');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(res.status, body ? detailMessage(body, `Gagal membuat laporan (${res.status})`) : serverDownMessage(res.status));
  }
  const blob = await res.blob();
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? fallbackName;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
