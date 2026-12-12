import Portal from '../components/Portal';
import { useMemo, useState } from 'react';
import { PackagePlus, ClipboardCheck, Search, X, ArrowDownToLine, ArrowUpFromLine, RefreshCcw } from 'lucide-react';
import { useStore, useApi } from '../store';
import { api, type MovementRes } from '../api';
import { Loading, ErrorBox } from '../components/Status';
import { angka, rupiahShort, tglFull, jamMenit, cx } from '../lib/format';

type DialogMode = 'masuk' | 'opname' | null;

function StokDialog({ mode, onClose }: { mode: Exclude<DialogMode, null>; onClose: (saved?: boolean) => void }) {
  const { products, stokMasuk, opname, notify } = useStore();
  const [saving, setSaving] = useState(false);
  const [pid, setPid] = useState(products[0]?.id ?? 0);
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const p = products.find(x => x.id === pid);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = parseInt(qty.replace(/\D/g, ''), 10);
    if (!n && mode === 'masuk') { setErr('Jumlah stok masuk harus lebih dari 0.'); return; }
    if (mode === 'opname' && (qty === '' || isNaN(n))) { setErr('Isi jumlah stok fisik hasil hitung.'); return; }
    if (mode === 'opname' && note.trim().length < 3) { setErr('Isi alasan opname (min. 3 karakter), mis. "opname bulanan".'); return; }
    setSaving(true); setErr(null);
    try {
      if (mode === 'masuk') await stokMasuk(pid, n, note);
      else await opname(pid, n, note);
      notify(mode === 'masuk' ? `Stok masuk ${p?.name} tersimpan.` : `Opname ${p?.name} tersimpan.`);
      onClose(true);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Gagal menyimpan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Portal>
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true"
      aria-label={mode === 'masuk' ? 'Stok masuk' : 'Opname / penyesuaian stok'}>
      <div className="absolute inset-0 bg-black/40" onClick={() => onClose()} />
      <form onSubmit={submit} className="anim-in relative max-h-[calc(100dvh-2rem)] w-full max-w-[420px] overflow-y-auto rounded-[18px] bg-[hsl(var(--card))] p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h3 className="text-[18px] font-bold">{mode === 'masuk' ? 'Stok Masuk' : 'Opname Stok'}</h3>
            <p className="text-[13px] text-[hsl(var(--muted-foreground))]">
              {mode === 'masuk' ? 'Catat barang datang dari pemasok.' : 'Sesuaikan stok sistem dengan hitungan fisik.'}
            </p>
          </div>
          <button type="button" onClick={() => onClose()} aria-label="Tutup" className="press grid size-10 place-items-center rounded-[10px] hover:bg-black/[0.05]"><X size={18} /></button>
        </div>
        <label className="micro-label mb-1.5 block" htmlFor="sd-prod">Produk</label>
        <select id="sd-prod" value={pid} onChange={e => setPid(Number(e.target.value))}
          className="mb-3 min-h-[46px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3.5 text-[14px] outline-none focus:border-[hsl(var(--primary))]">
          {products.map(x => <option key={x.id} value={x.id}>{x.name} — stok {angka(x.stock)}</option>)}
        </select>
        <label className="micro-label mb-1.5 block" htmlFor="sd-qty">{mode === 'masuk' ? 'Jumlah masuk' : 'Stok fisik saat ini'}</label>
        <input id="sd-qty" inputMode="numeric" value={qty} onChange={e => setQty(e.target.value.replace(/\D/g, ''))} placeholder="0"
          className="tnum mb-3 min-h-[46px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3.5 text-[15px] font-semibold outline-none focus:border-[hsl(var(--primary))]" />
        <label className="micro-label mb-1.5 block" htmlFor="sd-note">{mode === 'masuk' ? 'No. referensi (PO / nota pemasok)' : 'Alasan penyesuaian (wajib)'}</label>
        <input id="sd-note" value={note} onChange={e => setNote(e.target.value)} placeholder={mode === 'masuk' ? 'mis. PO-2026-061' : 'mis. opname bulanan / barang rusak'}
          className="mb-3 min-h-[46px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3.5 text-[14px] outline-none focus:border-[hsl(var(--primary))]" />
        {err && <p role="alert" className="mb-3 rounded-[9px] bg-[hsl(var(--destructive)/0.08)] px-3.5 py-2.5 text-[13px] font-medium text-[hsl(var(--destructive))]">{err}</p>}
        {p && qty && (
          <p className="tnum mb-3 rounded-[9px] bg-[hsl(var(--secondary))] px-3.5 py-2.5 text-[13px]">
            Stok {p.name}: <b>{angka(p.stock)}</b> → <b className="text-[hsl(var(--primary))]">{angka(mode === 'masuk' ? p.stock + (parseInt(qty, 10) || 0) : parseInt(qty, 10) || 0)}</b>
          </p>
        )}
        <button type="submit" disabled={saving} className="press min-h-[46px] w-full rounded-[11px] bg-[hsl(var(--primary))] text-[14.5px] font-bold text-white hover:bg-[hsl(214_100%_40%)] disabled:opacity-60">
          {saving ? 'Menyimpan…' : 'Simpan'}
        </button>
      </form>
    </div>
    </Portal>
  );
}

const TYPE_OF: Record<MovementRes['movement_type'], keyof typeof TYPE_META> = {
  OUT_SALE: 'penjualan', IN: 'stok_masuk', ADJUST: 'opname',
};

const TYPE_META = {
  penjualan: { label: 'Penjualan', icon: ArrowUpFromLine, cls: 'text-[hsl(var(--destructive))] bg-[hsl(var(--destructive)/0.07)]' },
  stok_masuk: { label: 'Stok Masuk', icon: ArrowDownToLine, cls: 'text-[hsl(var(--success))] bg-[hsl(var(--success)/0.09)]' },
  opname: { label: 'Opname', icon: RefreshCcw, cls: 'text-[hsl(var(--primary))] bg-[hsl(var(--accent))]' },
} as const;

export default function Stok() {
  const { products, session } = useStore();
  const mv = useApi(() => api.get<MovementRes[]>('/api/inventory/movements', { limit: 300 }), []);
  const mutasi = useMemo(() => (mv.data ?? []).map(m => ({
    id: m.id, date: m.created_at, product: m.product_name, type: TYPE_OF[m.movement_type],
    qty: m.quantity, after: m.stock_after, ref: m.reference ?? m.note ?? '—', user: m.username ?? '-',
  })), [mv.data]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'semua' | 'penjualan' | 'stok_masuk' | 'opname'>('semua');
  const [dialog, setDialog] = useState<DialogMode>(null);
  const canEdit = session?.role === 'admin' || session?.role === 'gudang';

  const low = useMemo(() => products.filter(p => p.status === 'kritis' || p.status === 'perlu').sort((a, b) => a.stock / (a.rop || 1) - b.stock / (b.rop || 1)), [products]);
  const shown = useMemo(() => mutasi.filter(m =>
    (filter === 'semua' || m.type === filter) &&
    (m.product.toLowerCase().includes(q.toLowerCase()) || m.ref.toLowerCase().includes(q.toLowerCase()))
  ), [mutasi, q, filter]);

  const totalNilai = products.reduce((s, p) => s + p.stock * p.cost, 0);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Ringkasan */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Total SKU', value: angka(products.length) },
          { label: 'Stok Menipis', value: angka(low.length), warn: low.length > 0 },
          { label: 'Nilai Persediaan', value: rupiahShort(totalNilai), small: true },
        ].map((s, i) => (
          <div key={s.label} className={cx('card-surface anim-in min-w-0 p-4', i === 1 && 'anim-in-d1', i === 2 && 'anim-in-d2')}>
            <p className="micro-label truncate">{s.label}</p>
            <p className={cx('tnum mt-1.5 truncate font-bold tracking-tight', s.small ? 'text-[15px] sm:text-[22px]' : 'text-[22px] sm:text-[26px]',
              s.warn && 'text-[hsl(var(--warning))]')} title={s.value}>{s.value}</p>
          </div>
        ))}
      </div>

      {canEdit && (
        <div className="anim-in grid grid-cols-2 gap-2.5 sm:max-w-md">
          <button onClick={() => setDialog('masuk')}
            className="press flex min-h-[48px] items-center justify-center gap-2 rounded-[11px] bg-[hsl(var(--primary))] text-[14px] font-bold text-white hover:bg-[hsl(214_100%_40%)]">
            <PackagePlus size={17} /> Stok Masuk
          </button>
          <button onClick={() => setDialog('opname')}
            className="press flex min-h-[48px] items-center justify-center gap-2 rounded-[11px] border border-[hsl(var(--border))] bg-[hsl(var(--card))] text-[14px] font-bold hover:bg-black/[0.04]">
            <ClipboardCheck size={17} /> Opname
          </button>
        </div>
      )}

      {/* Stok menipis */}
      {low.length > 0 && (
        <div className="card-surface anim-in anim-in-d1 p-4 sm:p-5">
          <h2 className="text-[16px] font-bold tracking-tight">Stok Menipis</h2>
          <p className="mb-3 text-[12.5px] text-[hsl(var(--muted-foreground))]">Di bawah titik pesan ulang (ROP) — segera restock</p>
          <ul className="space-y-2.5">
            {low.slice(0, 6).map(p => {
              const ratio = Math.min(1, p.stock / (p.rop || 1));
              return (
                <li key={p.id} className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate text-[13.5px] font-medium">{p.name}</p>
                      <p className="tnum text-[12.5px]"><b className="text-[hsl(var(--warning))]">{angka(p.stock)}</b><span className="text-[hsl(var(--muted-foreground))]"> / ROP {angka(p.rop)}</span></p>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[hsl(var(--secondary))]">
                      <div className={cx('h-full rounded-full', ratio < 0.4 ? 'bg-[hsl(var(--destructive))]' : 'bg-[hsl(var(--warning))]')} style={{ width: `${Math.max(4, ratio * 100)}%` }} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Mutasi */}
      <div className="card-surface anim-in anim-in-d2">
        <div className="flex flex-col gap-2.5 border-b hairline p-4 sm:flex-row sm:items-center sm:p-5">
          <div className="flex-1">
            <h2 className="text-[16px] font-bold tracking-tight">Mutasi Stok</h2>
            <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">Semua perubahan stok tercatat otomatis</p>
          </div>
          <div className="relative sm:w-64">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cari produk / referensi…" aria-label="Cari mutasi"
              className="min-h-[42px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] pl-9 pr-3 text-[13.5px] outline-none focus:border-[hsl(var(--primary))]" />
          </div>
        </div>
        <div className="flex gap-1.5 overflow-x-auto border-b hairline px-4 py-2.5 sm:px-5">
          {([['semua', 'Semua'], ['penjualan', 'Penjualan'], ['stok_masuk', 'Stok Masuk'], ['opname', 'Opname']] as const).map(([id, label]) => (
            <button key={id} onClick={() => setFilter(id)}
              className={cx('press min-h-[36px] shrink-0 rounded-full px-3.5 text-[12.5px] font-semibold',
                filter === id ? 'bg-[hsl(var(--foreground))] text-[hsl(var(--background))]' : 'bg-[hsl(var(--secondary))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]')}>
              {label}
            </button>
          ))}
        </div>
        {mv.error && <div className="p-4"><ErrorBox msg={mv.error} onRetry={mv.reload} /></div>}
        {mv.loading && !mv.data && <Loading />}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[13.5px]">
            <thead>
              <tr className="border-b hairline text-left">
                {['Waktu', 'Produk', 'Jenis', 'Jumlah', 'Stok Akhir', 'Referensi', 'Oleh'].map(h => (
                  <th key={h} className="micro-label px-4 py-3 font-semibold sm:px-5">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {shown.map(m => {
                const meta = TYPE_META[m.type];
                const Icon = meta.icon;
                return (
                  <tr key={m.id} className="transition-colors hover:bg-black/[0.025]">
                    <td className="tnum whitespace-nowrap px-4 py-3 text-[12.5px] text-[hsl(var(--muted-foreground))] sm:px-5">{tglFull(m.date)} · {jamMenit(m.date)}</td>
                    <td className="max-w-[200px] truncate px-4 py-3 font-medium sm:px-5">{m.product}</td>
                    <td className="px-4 py-3 sm:px-5">
                      <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold', meta.cls)}>
                        <Icon size={12} /> {meta.label}
                      </span>
                    </td>
                    <td className={cx('tnum px-4 py-3 font-semibold sm:px-5', m.qty >= 0 ? 'text-[hsl(var(--success))]' : 'text-[hsl(var(--destructive))]')}>
                      {m.qty >= 0 ? '+' : ''}{angka(m.qty)}
                    </td>
                    <td className="tnum px-4 py-3 sm:px-5">{angka(m.after)}</td>
                    <td className="mono px-4 py-3 text-[12px] text-[hsl(var(--muted-foreground))] sm:px-5">{m.ref}</td>
                    <td className="px-4 py-3 text-[12.5px] text-[hsl(var(--muted-foreground))] sm:px-5">{m.user}</td>
                  </tr>
                );
              })}
              {shown.length === 0 && !mv.loading && (
                <tr><td colSpan={7} className="px-5 py-12 text-center text-[13.5px] text-[hsl(var(--muted-foreground))]">Tidak ada mutasi yang cocok.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {dialog && <StokDialog mode={dialog} onClose={saved => { setDialog(null); if (saved) mv.reload(); }} />}
    </div>
  );
}
