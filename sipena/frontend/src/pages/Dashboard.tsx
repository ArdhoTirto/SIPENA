import { useMemo, useState } from 'react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid,
  BarChart, Bar, PieChart, Pie, Cell,
} from 'recharts';
import { TrendingUp, TrendingDown, Receipt, ShoppingBag, Wallet, PackageOpen, ArrowRight } from 'lucide-react';
import { useStore, useApi } from '../store';
import { api, type OverviewRes } from '../api';
import { Loading, ErrorBox } from '../components/Status';
import { rupiahShort, angka, pctChange, tglShort, cx } from '../lib/format';

const PERIODS = [
  { id: 30, label: '30 hari' },
  { id: 90, label: '90 hari' },
  { id: 365, label: '1 tahun' },
] as const;

const CAT_COLORS = ['hsl(214 100% 45%)', 'hsl(152 62% 38%)', 'hsl(32 92% 44%)', 'hsl(280 45% 52%)', 'hsl(190 70% 38%)', 'hsl(4 74% 52%)'];

function KpiCard({ label, value, delta, icon: Icon, delay }: {
  label: string; value: string; delta: number | null; icon: typeof Wallet; delay: string;
}) {
  const up = delta !== null && delta >= 0;
  return (
    <div className={cx('card-surface anim-in p-4 sm:p-5', delay)}>
      <div className="flex items-center justify-between">
        <p className="micro-label">{label}</p>
        <Icon size={16} className="text-[hsl(var(--muted-foreground))]" />
      </div>
      <p className="tnum mt-2 text-[22px] font-bold tracking-[-0.01em] sm:text-[26px]">{value}</p>
      {delta !== null && (
        <p className={cx('tnum mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold',
          up ? 'bg-[hsl(var(--success)/0.1)] text-[hsl(var(--success))]' : 'bg-[hsl(var(--destructive)/0.08)] text-[hsl(var(--destructive))]')}>
          {up ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
          {up ? '+' : ''}{delta.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%
          <span className="hidden font-normal text-[hsl(var(--muted-foreground))] sm:inline">vs periode lalu</span>
        </p>
      )}
    </div>
  );
}

export default function Dashboard() {
  const { products, setPage, session } = useStore();
  const [period, setPeriod] = useState<number>(30);

  const range = useApi(() => api.get<{ min_date: string | null; max_date: string | null }>('/api/analytics/range'), []);
  const end = range.data?.max_date ?? null;
  const start = useMemo(() => {
    if (!end) return null;
    const d = new Date(end + 'T00:00:00');
    d.setDate(d.getDate() - (period - 1));
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return range.data?.min_date && iso < range.data.min_date ? range.data.min_date : iso;
  }, [end, period, range.data?.min_date]);
  const ov = useApi(() => (start && end ? api.get<OverviewRes>('/api/analytics/overview', { start, end }) : Promise.resolve(null)),
    [start, end]);

  const alerts = useMemo(() => products.filter(p => p.status === 'kritis' || p.status === 'perlu'), [products]);
  const canSeePrediksi = session?.role !== 'kasir';

  if (range.error) return <ErrorBox msg={range.error} onRetry={range.reload} />;
  if (range.data && !end) return <ErrorBox msg="Belum ada data penjualan. Lakukan transaksi atau impor data terlebih dahulu." />;
  if (ov.error) return <ErrorBox msg={ov.error} onRetry={ov.reload} />;
  if (!ov.data) return <Loading />;

  const { kpi } = ov.data;
  const data = ov.data.daily.map(r => ({ d: r.date, rev: r.revenue, trx: r.trx }));
  const hourly = Array.from({ length: 24 }, (_, h) => ({ h, trx: ov.data!.by_hour.find(x => x.hour === h)?.transactions ?? 0 }));
  const catshare = ov.data.by_category.map(c => ({ name: c.category, value: c.revenue }));
  const top = ov.data.top_products.slice(0, 5);
  const maxRev = top[0]?.revenue ?? 1;
  const periodLabel = PERIODS.find(p => p.id === period)?.label ?? '';

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* KPI */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Omzet" value={rupiahShort(kpi.revenue)} delta={pctChange(kpi.revenue, kpi.revenue_prev)} icon={Wallet} delay="" />
        <KpiCard label="Transaksi" value={angka(kpi.transactions)} delta={pctChange(kpi.transactions, kpi.transactions_prev)} icon={Receipt} delay="anim-in-d1" />
        <KpiCard label="Item Terjual" value={angka(kpi.items)} delta={pctChange(kpi.items, kpi.items_prev)} icon={ShoppingBag} delay="anim-in-d2" />
        <KpiCard label="Rata-rata / Transaksi" value={rupiahShort(kpi.avg_basket)} delta={pctChange(kpi.avg_basket, kpi.avg_basket_prev)} icon={TrendingUp} delay="anim-in-d3" />
      </div>

      {/* Alert restock */}
      {alerts.length > 0 && canSeePrediksi && (
        <button onClick={() => setPage('restock')}
          className="press anim-in flex w-full items-center gap-3 rounded-[14px] border border-[hsl(var(--warning)/0.35)] bg-[hsl(var(--warning)/0.06)] px-4 py-3 text-left">
          <PackageOpen size={18} className="shrink-0 text-[hsl(var(--warning))]" />
          <p className="flex-1 text-[13.5px]">
            <span className="font-semibold">{alerts.length} produk di bawah titik pesan ulang</span>
            <span className="hidden text-[hsl(var(--muted-foreground))] sm:inline"> — {alerts.slice(0, 3).map(a => a.name).join(', ')}{alerts.length > 3 ? `, +${alerts.length - 3} lagi` : ''}</span>
          </p>
          <span className="flex items-center gap-1 text-[13px] font-semibold text-[hsl(var(--warning))]">
            Restock <ArrowRight size={14} />
          </span>
        </button>
      )}

      {/* Grafik omzet */}
      <div className="card-surface anim-in anim-in-d1 p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-bold tracking-tight">Tren Omzet</h2>
            <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">{tglShort(data[0]?.d ?? '')} – {tglShort(data[data.length - 1]?.d ?? '')}</p>
          </div>
          <div className="flex rounded-[10px] bg-[hsl(var(--secondary))] p-1" role="tablist" aria-label="Periode">
            {PERIODS.map(p => (
              <button key={p.id} role="tab" aria-selected={period === p.id} onClick={() => setPeriod(p.id)}
                className={cx('press min-h-[36px] rounded-[8px] px-3.5 text-[13px] font-semibold',
                  period === p.id ? 'bg-[hsl(var(--card))] shadow-sm' : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]')}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="h-[260px] sm:h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="hsl(214 100% 45%)" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="hsl(214 100% 45%)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 6" stroke="hsl(45 8% 90%)" vertical={false} />
              <XAxis dataKey="d" tickFormatter={tglShort} tick={{ fontSize: 11, fill: 'hsl(140 2% 44%)' }}
                tickLine={false} axisLine={false} minTickGap={40} />
              <YAxis tickFormatter={v => rupiahShort(v)} tick={{ fontSize: 11, fill: 'hsl(140 2% 44%)' }}
                tickLine={false} axisLine={false} width={66} />
              <Tooltip
                formatter={(v: number) => [rupiahShort(v), 'Omzet']}
                labelFormatter={(l: string) => tglShort(l)}
                contentStyle={{ borderRadius: 12, border: '1px solid hsl(45 8% 88%)', fontSize: 13, boxShadow: '0 8px 24px -8px rgb(0 0 0 / 0.15)' }} />
              <Area type="monotone" dataKey="rev" stroke="hsl(214 100% 45%)" strokeWidth={2.2} fill="url(#revFill)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-5">
        {/* Pola jam */}
        <div className="card-surface anim-in anim-in-d2 p-4 sm:p-5 lg:col-span-3">
          <h2 className="text-[16px] font-bold tracking-tight">Pola Transaksi per Jam</h2>
          <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">{periodLabel} terakhir — bantu atur shift kasir</p>
          <div className="mt-4 h-[210px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourly} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 6" stroke="hsl(45 8% 90%)" vertical={false} />
                <XAxis dataKey="h" tickFormatter={h => `${String(h).padStart(2, '0')}`} tick={{ fontSize: 11, fill: 'hsl(140 2% 44%)' }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'hsl(140 2% 44%)' }} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v: number) => [angka(v), 'Transaksi']} labelFormatter={h => `Pukul ${String(h).padStart(2, '0')}.00`}
                  contentStyle={{ borderRadius: 12, border: '1px solid hsl(45 8% 88%)', fontSize: 13 }} />
                <Bar dataKey="trx" radius={[5, 5, 0, 0]} fill="hsl(214 100% 45%)" maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Kategori */}
        <div className="card-surface anim-in anim-in-d2 p-4 sm:p-5 lg:col-span-2">
          <h2 className="text-[16px] font-bold tracking-tight">Omzet per Kategori</h2>
          <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">{periodLabel} terakhir</p>
          <div className="mt-2 h-[150px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={catshare} dataKey="value" nameKey="name" innerRadius={46} outerRadius={68} paddingAngle={2} strokeWidth={0}>
                  {catshare.map((_, i) => <Cell key={i} fill={CAT_COLORS[i % CAT_COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v: number) => rupiahShort(v)}
                  contentStyle={{ borderRadius: 12, border: '1px solid hsl(45 8% 88%)', fontSize: 13 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="mt-1 space-y-1.5">
            {catshare.slice(0, 5).map((c, i) => (
              <li key={c.name} className="flex items-center gap-2 text-[13px]">
                <span className="size-2.5 rounded-[3px]" style={{ background: CAT_COLORS[i % CAT_COLORS.length] }} />
                <span className="flex-1 truncate">{c.name}</span>
                <span className="tnum font-semibold">{rupiahShort(c.value)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Produk terlaris */}
      <div className="card-surface anim-in anim-in-d3 p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-[16px] font-bold tracking-tight">Produk Terlaris</h2>
            <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">Berdasarkan omzet {periodLabel} terakhir</p>
          </div>
          <button onClick={() => setPage('produk')} className="press flex min-h-[40px] items-center gap-1 rounded-[9px] px-3 text-[13px] font-semibold text-[hsl(var(--primary))] hover:bg-[hsl(var(--accent))]">
            Semua produk <ArrowRight size={14} />
          </button>
        </div>
        <ol className="divide-y divide-[hsl(var(--border))]">
          {top.map((p, i) => (
            <li key={p.product} className="flex items-center gap-3 py-2.5">
              <span className="tnum w-5 text-[13px] font-semibold text-[hsl(var(--muted-foreground))]">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="truncate text-[14px] font-medium">{p.product}</p>
                  <p className="tnum shrink-0 text-[13.5px] font-semibold">{rupiahShort(p.revenue)}</p>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[hsl(var(--secondary))]">
                  <div className="h-full rounded-full bg-[hsl(var(--primary))] transition-[width] duration-500"
                    style={{ width: `${Math.max(3, (p.revenue / maxRev) * 100)}%` }} />
                </div>
              </div>
              <span className="tnum hidden w-20 text-right text-[12px] text-[hsl(var(--muted-foreground))] sm:block">{angka(p.qty)} terjual</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
