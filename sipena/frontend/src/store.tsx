/** State global aplikasi: sesi login, produk (+ status restock), model ML, navigasi, notifikasi.
 *  Data halaman yang lain (transaksi, mutasi, dsb.) diambil per halaman lewat hook useApi. */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  api, ApiError, getToken, setToken,
  type MeRes, type ModelMeta, type ProductRes, type RestockRes, type Role, type SaleRes, type CategoryRes, type SettingsRes,
} from './api';

export type { Role };

export interface Product {
  id: number; sku: string; name: string; category: string; categoryId: number | null;
  price: number; cost: number; stock: number; lead: number; active: boolean;
  // dari rekomendasi restock (hanya untuk peran yang berhak; 0/null bila tidak tersedia)
  rop: number; mu: number; suggested: number; daysLeft: number | null;
  status: 'kritis' | 'perlu' | 'aman' | null;
}
export interface TxItem { productId: number; name: string; qty: number; price: number }
export interface Tx {
  id: number; inv: string; date: string; items: number; total: number;
  cashier: string; pay: string; source: string; detail: TxItem[];
}

export const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', owner: 'Owner', kasir: 'Kasir', gudang: 'Gudang' };

export const PAY_LABEL: Record<string, string> = { tunai: 'Tunai', qris: 'QRIS', debit: 'Kartu Debit', transfer: 'Transfer' };
const PLANNERS: Role[] = ['admin', 'owner', 'gudang'];
const STATUS: Record<RestockRes['status'], Product['status']> = { 'Kritis': 'kritis', 'Perlu restock': 'perlu', 'Aman': 'aman' };

export function toTx(s: SaleRes): Tx {
  return {
    id: s.id, inv: s.invoice_no, date: s.sale_date, total: s.total_amount,
    items: s.items.reduce((n, i) => n + i.quantity, 0),
    cashier: s.cashier_name ?? (s.source === 'import' ? 'impor' : '-'),
    pay: PAY_LABEL[s.payment_method] ?? s.payment_method, source: s.source,
    detail: s.items.map(i => ({ productId: i.product_id, name: i.product_name, qty: i.quantity, price: i.unit_price })),
  };
}

interface Session { username: string; name: string; role: Role }
/** Draf PO yang dikirim dari halaman restock ke halaman Pembelian. */
export interface PODraft { items: { productId: number; qty: number }[] }
const DEFAULT_SETTINGS: SettingsRes = { store_name: 'SIPENA', address: null, phone: null, receipt_footer: null };
interface Toast { id: number; msg: string; kind: 'ok' | 'err' }

interface StoreState {
  booting: boolean;
  session: Session | null;
  login: (u: string, p: string) => Promise<string | null>;
  logout: () => void;
  products: Product[];
  categories: CategoryRes[];
  restockLoading: boolean;
  refreshProducts: () => Promise<void>;
  checkout: (cart: TxItem[], pay: string) => Promise<Tx>;
  stokMasuk: (productId: number, qty: number, ref: string) => Promise<void>;
  opname: (productId: number, newStock: number, note: string) => Promise<void>;
  saveProduct: (id: number | null, body: Record<string, unknown>, initialStock?: number) => Promise<void>;
  model: ModelMeta | null;
  retrain: () => Promise<void>;
  settings: SettingsRes;
  setSettings: (s: SettingsRes) => void;
  poDraft: PODraft | null;
  setPoDraft: (d: PODraft | null) => void;
  page: string;
  setPage: (p: string) => void;
  notify: (msg: string, kind?: Toast['kind']) => void;
  toasts: Toast[];
}

const StoreCtx = createContext<StoreState | null>(null);
const homeOf = (r: Role) => (r === 'kasir' ? 'kasir' : r === 'gudang' ? 'stok' : 'dashboard');

export function StoreProvider({ children }: { children: ReactNode }) {
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CategoryRes[]>([]);
  const [restockLoading, setRestockLoading] = useState(false);
  const [model, setModel] = useState<ModelMeta | null>(null);
  const [page, setPage] = useState('dashboard');
  const [settings, setSettings] = useState<SettingsRes>(DEFAULT_SETTINGS);
  const [poDraft, setPoDraft] = useState<PODraft | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const roleRef = useRef<Role | null>(null);

  const notify = useCallback((msg: string, kind: Toast['kind'] = 'ok') => {
    const id = ++toastId.current;
    setToasts(t => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4500);
  }, []);

  const refreshProducts = useCallback(async () => {
    const role = roleRef.current;
    if (!role) return;
    const list = await api.get<ProductRes[]>('/api/products', { active_only: role !== 'admin' });
    const base = (p: ProductRes, r?: RestockRes): Product => ({
      id: p.id, sku: p.sku, name: p.name, category: p.category_name ?? 'Tanpa kategori', categoryId: p.category_id,
      price: p.unit_price, cost: p.cost_price, stock: p.stock, lead: p.lead_time_days, active: p.is_active,
      rop: r?.reorder_point ?? 0, mu: r?.avg_daily_pred ?? 0, suggested: r?.suggested_order_qty ?? 0,
      daysLeft: r?.days_of_cover ?? null, status: r ? STATUS[r.status] : null,
    });
    setProducts(prev => list.map(p => {  // tampilkan stok terbaru dulu, status restock menyusul
      const old = prev.find(x => x.id === p.id);
      return old ? { ...base(p), rop: old.rop, mu: old.mu, suggested: old.suggested, daysLeft: old.daysLeft, status: old.status } : base(p);
    }));
    if (!PLANNERS.includes(role)) return;
    setRestockLoading(true);
    try {
      const rs = await api.get<RestockRes[]>('/api/forecast/restock', { horizon: 14 });
      const byId = new Map(rs.map(r => [r.product_id, r]));
      setProducts(list.map(p => base(p, byId.get(p.id))));
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 503)) throw e;  // 503 = model belum dilatih
    } finally {
      setRestockLoading(false);
    }
  }, []);

  const loadSession = useCallback(async () => {
    const me = await api.get<MeRes>('/api/auth/me');
    roleRef.current = me.role;
    setSession({ username: me.username, name: me.full_name, role: me.role });
    const [cats] = await Promise.all([
      api.get<CategoryRes[]>('/api/categories'),
      api.get<SettingsRes>('/api/settings').then(setSettings).catch(() => undefined),
      refreshProducts(),
      me.role === 'admin' || me.role === 'owner'
        ? api.get<ModelMeta>('/api/forecast/model').then(setModel).catch(() => setModel(null))
        : Promise.resolve(),
    ]);
    setCategories(cats);
    return me.role;
  }, [refreshProducts]);

  const clear = useCallback(() => {
    setToken(null); roleRef.current = null;
    setSession(null); setProducts([]); setModel(null); setPage('dashboard');
  }, []);

  // Pulihkan sesi dari token tersimpan (refresh browser tidak logout)
  useEffect(() => {
    if (!getToken()) { setBooting(false); return; }
    loadSession().then(r => setPage(homeOf(r))).catch(clear).finally(() => setBooting(false));
  }, [loadSession, clear]);

  useEffect(() => {
    const onLogout = () => { clear(); notify('Sesi berakhir, silakan masuk kembali.', 'err'); };
    window.addEventListener('sipena:logout', onLogout);
    return () => window.removeEventListener('sipena:logout', onLogout);
  }, [clear, notify]);

  const value = useMemo<StoreState>(() => ({
    booting, session, products, categories, restockLoading, refreshProducts, model, page, setPage, notify, toasts,
    settings, setSettings, poDraft, setPoDraft,

    login: async (u, p) => {
      try {
        const res = await api.login(u.trim().toLowerCase(), p);
        setToken(res.access_token);
        const role = await loadSession();
        setPage(homeOf(role));
        return null;
      } catch (e) {
        setToken(null);
        return e instanceof Error ? e.message : 'Gagal masuk.';
      }
    },
    logout: clear,

    checkout: async (cart, pay) => {
      const sale = await api.post<SaleRes>('/api/sales', {
        payment_method: pay, items: cart.map(c => ({ product_id: c.productId, quantity: c.qty })),
      });
      refreshProducts().catch(() => undefined);
      return toTx(sale);
    },
    stokMasuk: async (productId, qty, ref) => {
      await api.post('/api/inventory/stock-in', { product_id: productId, quantity: qty, reference: ref || null });
      await refreshProducts();
    },
    opname: async (productId, newStock, note) => {
      await api.post('/api/inventory/adjust', { product_id: productId, new_stock: newStock, note: note || 'Stok opname' });
      await refreshProducts();
    },
    saveProduct: async (id, body, initialStock) => {
      if (id) await api.patch(`/api/products/${id}`, body);
      else {
        const p = await api.post<ProductRes>('/api/products', body);
        if (initialStock && initialStock > 0) {
          await api.post('/api/inventory/stock-in', { product_id: p.id, quantity: initialStock, reference: 'STOK-AWAL' });
        }
      }
      await refreshProducts();
    },
    retrain: async () => {
      const meta = await api.post<ModelMeta>('/api/forecast/model/retrain');
      setModel(meta);
      await refreshProducts();
    },
  }), [booting, session, products, categories, restockLoading, refreshProducts, model, page, notify, toasts, loadSession, clear,
    settings, poDraft]);

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): StoreState {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error('useStore di luar provider');
  return ctx;
}

/** Ambil data dari API untuk satu halaman. */
export function useApi<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    fn().then(d => { if (alive) { setData(d); setError(null); } })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: () => setTick(t => t + 1) };
}
