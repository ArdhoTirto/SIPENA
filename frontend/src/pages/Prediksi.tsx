import { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer, ComposedChart, Area, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine,
  BarChart, Bar, Cell,
} from 'recharts';
import { BrainCircuit, RefreshCcw, ShoppingCart, Info, Loader2 } from 'lucide-react';
import { useStore, useApi } from '../store';
import { api, type ForecastRes } from '../api';
import { Loading, ErrorBox } from '../components/Status';
import { angka, rupiahShort, tglShort, tglFull, cx } from '../lib/format';

const STATUS_META = {
  kritis: { label: 'Kritis', cls: 'bg-[hsl(var(--destructive)/0.09)] text-[hsl(var(--destructive))]' },
  perlu: { label: 'Perlu Restock', cls: 'bg-[hsl(var(--warning)/0.12)] text-[hsl(var(--warning))]' },
  aman: { label: 'Aman', cls: 'bg-[hsl(var(--success)/0.1)] text-[hsl(var(--success))]' },
} as const;
const STATUS_KEY: Record<string, keyof typeof STATUS_META> = { 'Kritis': 'kritis', 'Perlu restock': 'perlu', 'Aman': 'aman' };
const HORIZON = 14;

function ForecastTab() {
  const { products } = useStore();
  const [pid, setPid] = useState<number | undefined>(products[0]?.id);
  useEffect(() => { if (pid === undefined && products[0]) setPid(products[0].id); }, [products, pid]);
  const fc = useApi(() => (pid ? api.get<ForecastRes>(`/api/forecast/${pid}`, { horizon: HORIZON }) : Promise.resolve(null)), [pid]);
  const f = fc.data;

  const chartData = useMemo(() => {
    if (!f) return [];
    const hist = f.history.slice(-56).map(h => ({ d: h.date, aktual: h.qty }));
    const pred = f.forecast.map(p => ({ d: p.date, prediksi: p.qty, band: [p.lo ?? p.qty, p.hi ?? p.qty] as [number, number] }));
    if (!hist.length) return pred;
    const lastH = hist[hist.length - 1];
    return [...hist.slice(0, -1), { ...lastH, prediksi: lastH.aktual, band: undefined }, ...pred];
  }, [f]);

  const status = f ? STATUS_KEY[f.status] : 'aman';
  return (
    <>
      <div className="card-surface anim-in p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-[16px] font-bold tracking-tight">Prediksi Permintaan {HORIZON} Hari</h2>
            <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">
              Peramalan rekursif dengan pita interval ±1,28 × RMSE backtest{f ? ` · model ${f.model_version}` : ''}
            </p>
          </div>
          <select value={pid} onChange={e => setPid(Number(e.target.value))} aria-label="Pilih produk"
            className="min-h-[44px] rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3.5 text-[13.5px] font-medium outline-none focus:border-[hsl(var(--primary))] sm:w-72">
            {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        {fc.error ? <ErrorBox msg={fc.error} onRetry={fc.reload} /> : !f ? <Loading text="Menghitung prediksi…" /> : (
          <div className={cx('h-[280px] transition-opacity sm:h-[320px]', fc.loading && 'opacity-50')}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 4, right: 4, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 6" stroke="hsl(45 8% 90%)" vertical={false} />
                <XAxis dataKey="d" tickFormatter={tglShort} tick={{ fontSize: 11, fill: 'hsl(140 2% 44%)' }} tickLine={false} axisLine={false} minTickGap={34} />
                <YAxis tick={{ fontSize: 11, fill: 'hsl(140 2% 44%)' }} tickLine={false} axisLine={false} />
                <Tooltip labelFormatter={(l: string) => tglShort(l)}
                  formatter={(v: number | number[], name: string) => [
                    Array.isArray(v) ? `${v[0].toLocaleString('id-ID', { maximumFractionDigits: 1 })} – ${v[1].toLocaleString('id-ID', { maximumFractionDigits: 1 })} unit`
                      : v === undefined ? '-' : `${Number(v).toLocaleString('id-ID', { maximumFractionDigits: 1 })} unit`,
                    name === 'aktual' ? 'Aktual' : name === 'prediksi' ? 'Prediksi' : 'Interval']}
                  contentStyle={{ borderRadius: 12, border: '1px solid hsl(45 8% 88%)', fontSize: 13 }} />
                <Area dataKey="band" stroke="none" fill="hsl(214 100% 45%)" fillOpacity={0.12} connectNulls />
                <Line dataKey="aktual" stroke="hsl(150 3% 25%)" strokeWidth={1.8} dot={false} connectNulls />
                <Line dataKey="prediksi" stroke="hsl(214 100% 45%)" strokeWidth={2.2} strokeDasharray="6 4" dot={false} connectNulls />
                <ReferenceLine y={f.avg_daily_pred} stroke="hsl(140 2% 60%)" strokeDasharray="3 5"
                  label={{ value: `μ ${f.avg_daily_pred.toLocaleString('id-ID')}`, fontSize: 10, fill: 'hsl(140 2% 44%)', position: 'insideTopRight' }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-[hsl(var(--muted-foreground))]">
          <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-[hsl(150_3%_25%)]" /> Aktual (56 hari)</span>
          <span className="flex items-center gap-1.5"><span className="h-0.5 w-4" style={{ backgroundImage: 'linear-gradient(90deg, hsl(214 100% 45%) 60%, transparent 0)', backgroundSize: '8px 2px' }} /> Prediksi {HORIZON} hari</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-4 rounded-sm bg-[hsl(214_100%_45%/0.15)]" /> Interval ±1,28·RMSE</span>
        </div>
      </div>

      {f && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: 'Stok Saat Ini', value: `${angka(f.current_stock)} unit`, hint: STATUS_META[status].label },
              { label: 'Safety Stock', value: `${angka(f.safety_stock)} unit`, hint: 'z·σ·√L, layanan 95%' },
              { label: 'Titik Pesan Ulang', value: `${angka(f.reorder_point)} unit`, hint: `μ·L + SS · L=${f.lead_time_days} hari` },
              { label: 'Saran Pemesanan', value: `${angka(f.suggested_order_qty)} unit`, hint: 'Σprediksi + SS − stok', accent: f.suggested_order_qty > 0 },
            ].map((s, i) => (
              <div key={s.label} className={cx('card-surface anim-in p-4 sm:p-5', i === 1 && 'anim-in-d1', i === 2 && 'anim-in-d2', i === 3 && 'anim-in-d3')}>
                <p className="micro-label">{s.label}</p>
                <p className={cx('tnum mt-1.5 text-[20px] font-bold sm:text-[24px]', s.accent && 'text-[hsl(var(--warning))]')}>{s.value}</p>
                {s.hint && <p className="mt-0.5 text-[11.5px] text-[hsl(var(--muted-foreground))]">{s.hint}</p>}
              </div>
            ))}
          </div>
          <div className="card-surface anim-in anim-in-d2 flex items-start gap-3 p-4 sm:p-5">
            <Info size={17} className="mt-0.5 shrink-0 text-[hsl(var(--primary))]" />
            <p className="text-[13.5px] leading-relaxed text-[hsl(var(--foreground)/0.8)]">
              {f.insight}{' '}
              Prediksi rata-rata <b className="tnum">{f.avg_daily_pred.toLocaleString('id-ID')} unit/hari</b> (σ {f.sigma.toLocaleString('id-ID')}),
              potensi omzet <b className="tnum">{rupiahShort(f.total_pred_revenue)}</b>.
              {f.backtest_wape !== null && <> WAPE backtest produk ini: <b className="tnum">{f.backtest_wape.toLocaleString('id-ID')}%</b>.</>}
            </p>
          </div>
        </>
      )}
    </>
  );
}

function RestockTab() {
  const { products, session, restockLoading, setPoDraft, setPage } = useStore();
  const role = session?.role;
  const canOrder = role === 'admin' || role === 'gudang';
  const order = { kritis: 0, perlu: 1, aman: 2 } as const;
  const rows = useMemo(() => products.filter(p => p.status)
    .sort((a, b) => order[a.status!] - order[b.status!] || (a.daysLeft ?? 0) - (b.daysLeft ?? 0)), [products]); // eslint-disable-line react-hooks/exhaustive-deps
  const toOrder = rows.filter(p => p.suggested > 0);

  /** Buka form PO di halaman Pembelian dengan barang & jumlah terisi dari rekomendasi. */
  const buatPO = (items: { productId: number; qty: number }[]) => {
    setPoDraft({ items });
    setPage('pembelian');
  };

  if (!rows.length) return restockLoading ? <Loading text="Menghitung rekomendasi…" /> :
    <ErrorBox msg="Rekomendasi belum tersedia. Pastikan model ML sudah dilatih (menu Model ML, peran admin)." />;

  return (
    <div className="card-surface anim-in overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b hairline p-4 sm:p-5">
        <div>
          <h2 className="text-[16px] font-bold tracking-tight">Rekomendasi Restock</h2>
          <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">
            Bila stok ≤ titik pesan ulang: saran pesan = Σ prediksi {HORIZON} hari + safety stock − stok. “Buat PO” membuka form purchase order.
          </p>
        </div>
        {restockLoading && <Loader2 size={16} className="mt-1 shrink-0 animate-spin text-[hsl(var(--muted-foreground))]" />}
        {canOrder && toOrder.length > 1 && (
          <button onClick={() => buatPO(toOrder.map(p => ({ productId: p.id, qty: p.suggested })))}
            className="press inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-[10px] bg-[hsl(var(--primary))] px-3.5 text-[13px] font-bold text-white hover:bg-[hsl(214_100%_40%)]">
            <ShoppingCart size={14} /> PO untuk {toOrder.length} produk
          </button>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-[13.5px]">
          <thead>
            <tr className="border-b hairline text-left">
              {['Produk', 'Status', 'Stok', 'ROP', 'Prediksi/hari', 'Cukup (hari)', 'Saran Pesan', 'Aksi'].map(h => (
                <th key={h} className="micro-label px-4 py-3 sm:px-5">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[hsl(var(--border))]">
            {rows.map(p => {
              const meta = STATUS_META[p.status!];
              return (
                <tr key={p.id} className="transition-colors hover:bg-black/[0.025]">
                  <td className="max-w-[220px] truncate px-4 py-3 font-medium sm:px-5">{p.name}</td>
                  <td className="px-4 py-3 sm:px-5"><span className={cx('inline-flex rounded-full px-2.5 py-1 text-[11.5px] font-semibold', meta.cls)}>{meta.label}</span></td>
                  <td className="tnum px-4 py-3 sm:px-5">{angka(p.stock)}</td>
                  <td className="tnum px-4 py-3 text-[hsl(var(--muted-foreground))] sm:px-5">{angka(p.rop)}</td>
                  <td className="tnum px-4 py-3 sm:px-5">{p.mu.toLocaleString('id-ID', { maximumFractionDigits: 1 })}</td>
                  <td className="tnum px-4 py-3 sm:px-5">{p.daysLeft !== null ? p.daysLeft.toLocaleString('id-ID') : '—'}</td>
                  <td className={cx('tnum px-4 py-3 font-bold sm:px-5', p.suggested > 0 ? 'text-[hsl(var(--warning))]' : 'text-[hsl(var(--muted-foreground))]')}>
                    {p.suggested > 0 ? angka(p.suggested) : '—'}
                  </td>
                  <td className="px-4 py-3 sm:px-5">
                    {p.suggested > 0 && canOrder ? (
                      <button onClick={() => buatPO([{ productId: p.id, qty: p.suggested }])}
                        className="press inline-flex min-h-[38px] items-center gap-1.5 rounded-[9px] border border-[hsl(var(--primary)/0.4)] px-3 text-[12.5px] font-bold text-[hsl(var(--primary))] hover:bg-[hsl(var(--accent))]">
                        <ShoppingCart size={13} /> Buat PO
                      </button>
                    ) : <span className="text-[12.5px] text-[hsl(var(--muted-foreground))]">—</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ModelTab() {
  const { model, session, retrain, notify } = useStore();
  const [retraining, setRetraining] = useState(false);
  const doRetrain = async () => {
    setRetraining(true);
    try {
      await retrain();
      notify('Model dilatih ulang dan langsung dipakai.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Gagal melatih model.', 'err');
    } finally {
      setRetraining(false);
    }
  };
  if (!model) return <ErrorBox msg="Model belum dilatih." />;
  const compare = model.results.map(r => ({ m: r.model, w: r['WAPE_%'] }));
  const ws = compare.map(c => c.w);
  const lo = Math.floor(Math.min(...ws) - 1), hi = Math.ceil(Math.max(...ws) + 0.5);
  const diff = model['improvement_vs_baseline_%'];

  return (
    <div className="grid gap-4 sm:gap-5 lg:grid-cols-5">
      <div className="card-surface anim-in p-4 sm:p-5 lg:col-span-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-bold tracking-tight">Info Model</h2>
            <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">{model.evaluation}, peramalan rekursif</p>
          </div>
          <span className="mono rounded-[8px] bg-[hsl(var(--secondary))] px-2.5 py-1 text-[12px] font-semibold">{model.version}</span>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[13.5px]">
          {[
            ['Algoritme terpilih', model.best_model],
            ['WAPE (terbaik)', `${compare[0]?.w.toLocaleString('id-ID')}%`],
            ['Fitur', 'harga · kalender · lag 1/7/14 · rolling mean/std'],
            ['Data latih', `${tglFull(model.data_start)} – ${tglFull(model.data_end)}`],
            [diff >= 0 ? 'Lebih baik dari baseline' : 'Lebih buruk dari baseline', `${Math.abs(diff).toLocaleString('id-ID')} poin WAPE`],
            ['Jumlah produk', angka(model.n_products)],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="micro-label">{k}</dt>
              <dd className="mt-1 font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        {session?.role === 'admin' && (
          <button onClick={doRetrain} disabled={retraining}
            className="press mt-5 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[11px] bg-[hsl(var(--primary))] text-[14px] font-bold text-white hover:bg-[hsl(214_100%_40%)] disabled:opacity-60 sm:w-auto sm:px-6">
            <RefreshCcw size={16} className={retraining ? 'animate-spin' : ''} />
            {retraining ? 'Melatih ulang model (± 30 detik)…' : 'Latih Ulang Model'}
          </button>
        )}
        <p className="mt-4 flex items-start gap-2 rounded-[10px] bg-[hsl(var(--secondary))] p-3 text-[12.5px] leading-relaxed text-[hsl(var(--foreground)/0.75)]">
          <BrainCircuit size={15} className="mt-0.5 shrink-0 text-[hsl(var(--primary))]" />
          Model dipilih otomatis berdasarkan WAPE terkecil; bila model ML tidak lebih baik, sistem memakai baseline rata-rata 28 hari.
        </p>
      </div>
      <div className="card-surface anim-in anim-in-d1 p-4 sm:p-5 lg:col-span-2">
        <h2 className="text-[16px] font-bold tracking-tight">Perbandingan Model</h2>
        <p className="mb-3 text-[12.5px] text-[hsl(var(--muted-foreground))]">WAPE % — makin kecil makin baik</p>
        <div className="h-[240px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={compare} layout="vertical" margin={{ left: 8, right: 16 }}>
              <CartesianGrid strokeDasharray="3 6" stroke="hsl(45 8% 90%)" horizontal={false} />
              <XAxis type="number" domain={[lo, hi]} tick={{ fontSize: 11, fill: 'hsl(140 2% 44%)' }} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="m" width={118} tick={{ fontSize: 11.5, fill: 'hsl(150 3% 20%)' }} tickLine={false} axisLine={false} />
              <Tooltip formatter={(v: number) => [`${v}%`, 'WAPE']} contentStyle={{ borderRadius: 12, border: '1px solid hsl(45 8% 88%)', fontSize: 13 }} />
              <Bar dataKey="w" radius={[0, 6, 6, 0]} maxBarSize={22}>
                {compare.map((c, i) => (
                  <Cell key={i} fill={i === 0 ? 'hsl(214 100% 45%)' : c.m.startsWith('Baseline') ? 'hsl(140 2% 70%)' : 'hsl(214 60% 72%)'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

export default function Prediksi({ initialTab }: { initialTab?: string }) {
  const { session } = useStore();
  const role = session?.role;
  const [tab, setTab] = useState(initialTab ?? (role === 'gudang' ? 'restock' : 'prediksi'));
  useEffect(() => { if (initialTab) setTab(initialTab); }, [initialTab]);

  const tabs = [
    { id: 'prediksi', label: 'Prediksi per Produk' },
    { id: 'restock', label: 'Rekomendasi Restock' },
    ...(role === 'admin' || role === 'owner' ? [{ id: 'model', label: 'Model ML' }] : []),
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="anim-in flex gap-1.5 overflow-x-auto rounded-[12px] bg-[hsl(var(--secondary))] p-1 sm:inline-flex" role="tablist" aria-label="Analitik">
        {tabs.map(t => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={cx('press min-h-[40px] shrink-0 rounded-[9px] px-4 text-[13.5px] font-semibold',
              tab === t.id ? 'bg-[hsl(var(--card))] shadow-sm' : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]')}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'prediksi' && <ForecastTab />}
      {tab === 'restock' && <RestockTab />}
      {tab === 'model' && <ModelTab />}
    </div>
  );
}
