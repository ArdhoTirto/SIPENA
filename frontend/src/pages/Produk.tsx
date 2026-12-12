import Portal from '../components/Portal';
import { useMemo, useState } from 'react';
import { Search, Plus, Pencil, X } from 'lucide-react';
import { useStore, type Product } from '../store';
import { angka, rupiah, cx } from '../lib/format';

function ProductDialog({ edit, onClose }: { edit: Product | null; onClose: () => void }) {
  const { saveProduct, categories, notify } = useStore();
  const [name, setName] = useState(edit?.name ?? '');
  const [categoryId, setCategoryId] = useState<number | ''>(edit?.categoryId ?? categories[0]?.id ?? '');
  const [active, setActive] = useState(edit?.active ?? true);
  const [saving, setSaving] = useState(false);
  const [price, setPrice] = useState(edit ? String(edit.price) : '');
  const [cost, setCost] = useState(edit ? String(edit.cost) : '');
  const [stock, setStock] = useState(edit ? String(edit.stock) : '0');
  const [lead, setLead] = useState(edit ? String(edit.lead) : '3');
  const [err, setErr] = useState<string | null>(null);

  const num = (s: string) => parseInt(s.replace(/\D/g, ''), 10) || 0;
  const fmt = (s: string) => s.replace(/\D/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setErr('Nama produk wajib diisi.'); return; }
    if (num(price) <= 0) { setErr('Harga jual harus lebih dari 0.'); return; }
    setSaving(true); setErr(null);
    const body = {
      name: name.trim(), category_id: categoryId === '' ? null : categoryId,
      unit_price: num(price), cost_price: num(cost), lead_time_days: num(lead),
      ...(edit ? { is_active: active } : {}),
    };
    try {
      await saveProduct(edit?.id ?? null, body, edit ? undefined : num(stock));
      notify(edit ? 'Perubahan produk tersimpan.' : 'Produk baru ditambahkan.');
      onClose();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Gagal menyimpan produk.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Portal>
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true" aria-label={edit ? 'Ubah produk' : 'Tambah produk'}>
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <form onSubmit={submit} className="anim-in relative max-h-[calc(100dvh-2rem)] w-full max-w-[440px] overflow-y-auto rounded-[18px] bg-[hsl(var(--card))] p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between">
          <h3 className="text-[18px] font-bold">{edit ? 'Ubah Produk' : 'Tambah Produk'}</h3>
          <button type="button" onClick={onClose} aria-label="Tutup" className="press grid size-10 place-items-center rounded-[10px] hover:bg-black/[0.05]"><X size={18} /></button>
        </div>
        <div className="space-y-3">
          <div>
            <label htmlFor="pd-name" className="micro-label mb-1.5 block">Nama produk</label>
            <input id="pd-name" value={name} onChange={e => setName(e.target.value)} placeholder="mis. Kabel HDMI 2m"
              className="min-h-[46px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3.5 text-[14px] outline-none focus:border-[hsl(var(--primary))]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pd-cat" className="micro-label mb-1.5 block">Kategori</label>
              <select id="pd-cat" value={categoryId} onChange={e => setCategoryId(e.target.value === '' ? '' : Number(e.target.value))}
                className="min-h-[46px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3 text-[14px] outline-none focus:border-[hsl(var(--primary))]">
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                <option value="">Tanpa kategori</option>
              </select>
            </div>
            <div>
              <label htmlFor="pd-lead" className="micro-label mb-1.5 block">Lead time (hari)</label>
              <input id="pd-lead" inputMode="numeric" value={lead} onChange={e => setLead(e.target.value.replace(/\D/g, ''))}
                className="tnum min-h-[46px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3.5 text-[14px] outline-none focus:border-[hsl(var(--primary))]" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pd-price" className="micro-label mb-1.5 block">Harga jual (Rp)</label>
              <input id="pd-price" inputMode="numeric" value={price} onChange={e => setPrice(fmt(e.target.value))} placeholder="0"
                className="tnum min-h-[46px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3.5 text-[14px] outline-none focus:border-[hsl(var(--primary))]" />
            </div>
            <div>
              <label htmlFor="pd-cost" className="micro-label mb-1.5 block">Harga beli (Rp)</label>
              <input id="pd-cost" inputMode="numeric" value={cost} onChange={e => setCost(fmt(e.target.value))} placeholder="0"
                className="tnum min-h-[46px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3.5 text-[14px] outline-none focus:border-[hsl(var(--primary))]" />
            </div>
          </div>
          {edit && (
            <label className="flex items-center gap-2.5 text-[13.5px] font-medium">
              <input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} className="size-4 accent-[hsl(var(--primary))]" />
              Produk aktif (tampil di kasir)
            </label>
          )}
          {!edit && (
            <div>
              <label htmlFor="pd-stock" className="micro-label mb-1.5 block">Stok awal</label>
              <input id="pd-stock" inputMode="numeric" value={stock} onChange={e => setStock(e.target.value.replace(/\D/g, ''))}
                className="tnum min-h-[46px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3.5 text-[14px] outline-none focus:border-[hsl(var(--primary))]" />
            </div>
          )}
        </div>
        {err && <p role="alert" className="mt-3 rounded-[9px] bg-[hsl(var(--destructive)/0.08)] px-3.5 py-2.5 text-[13px] font-medium text-[hsl(var(--destructive))]">{err}</p>}
        <button type="submit" disabled={saving} className="press mt-4 min-h-[46px] w-full rounded-[11px] bg-[hsl(var(--primary))] text-[14.5px] font-bold text-white hover:bg-[hsl(214_100%_40%)] disabled:opacity-60">
          {saving ? 'Menyimpan…' : edit ? 'Simpan Perubahan' : 'Tambah Produk'}
        </button>
      </form>
    </div>
    </Portal>
  );
}

export default function Produk() {
  const { products, session } = useStore();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('Semua');
  const [dialog, setDialog] = useState<false | 'new' | Product>(false);
  const canEdit = session?.role === 'admin';

  const cats = useMemo(() => ['Semua', ...Array.from(new Set(products.map(p => p.category)))], [products]);
  const shown = useMemo(() => products.filter(p =>
    (cat === 'Semua' || p.category === cat) &&
    (p.name.toLowerCase().includes(q.toLowerCase()) || p.sku.toLowerCase().includes(q.toLowerCase()))
  ), [products, q, cat]);

  return (
    <div className="card-surface anim-in overflow-hidden">
      <div className="flex flex-col gap-2.5 border-b hairline p-4 sm:flex-row sm:items-center sm:p-5">
        <div className="flex-1">
          <h2 className="text-[16px] font-bold tracking-tight">Daftar Produk</h2>
          <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">{angka(products.filter(p => p.active).length)} SKU aktif{!canEdit && ' · hanya admin yang dapat mengubah'}</p>
        </div>
        <div className="relative sm:w-60">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cari produk…" aria-label="Cari produk"
            className="min-h-[42px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] pl-9 pr-3 text-[13.5px] outline-none focus:border-[hsl(var(--primary))]" />
        </div>
        {canEdit && (
          <button onClick={() => setDialog('new')}
            className="press flex min-h-[42px] items-center justify-center gap-1.5 rounded-[10px] bg-[hsl(var(--primary))] px-4 text-[13.5px] font-bold text-white hover:bg-[hsl(214_100%_40%)]">
            <Plus size={15} /> Produk
          </button>
        )}
      </div>
      <div className="flex gap-1.5 overflow-x-auto border-b hairline px-4 py-2.5 sm:px-5">
        {cats.map(c => (
          <button key={c} onClick={() => setCat(c)}
            className={cx('press min-h-[36px] shrink-0 rounded-full px-3.5 text-[12.5px] font-semibold',
              cat === c ? 'bg-[hsl(var(--foreground))] text-[hsl(var(--background))]' : 'bg-[hsl(var(--secondary))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]')}>
            {c}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-[13.5px]">
          <thead>
            <tr className="border-b hairline text-left">
              {['SKU', 'Produk', 'Kategori', 'Harga Jual', 'Margin', 'Stok', ...(canEdit ? [''] : [])].map(h => (
                <th key={h} className="micro-label px-4 py-3 sm:px-5">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[hsl(var(--border))]">
            {shown.map(p => {
              const margin = p.price > 0 ? ((p.price - p.cost) / p.price) * 100 : 0;
              const low = p.status === 'kritis' || p.status === 'perlu';
              return (
                <tr key={p.id} className="transition-colors hover:bg-black/[0.025]">
                  <td className="mono px-4 py-3 text-[12px] text-[hsl(var(--muted-foreground))] sm:px-5">{p.sku}</td>
                  <td className="max-w-[240px] truncate px-4 py-3 font-medium sm:px-5">
                    {p.name}{!p.active && <span className="ml-1.5 rounded-full bg-[hsl(var(--secondary))] px-2 py-0.5 text-[11px] font-semibold text-[hsl(var(--muted-foreground))]">nonaktif</span>}
                  </td>
                  <td className="px-4 py-3 sm:px-5"><span className="rounded-full bg-[hsl(var(--secondary))] px-2.5 py-1 text-[11.5px] font-semibold">{p.category}</span></td>
                  <td className="tnum px-4 py-3 font-semibold sm:px-5">{rupiah(p.price)}</td>
                  <td className="tnum px-4 py-3 text-[hsl(var(--muted-foreground))] sm:px-5">{margin.toLocaleString('id-ID', { maximumFractionDigits: 0 })}%</td>
                  <td className={cx('tnum px-4 py-3 font-semibold sm:px-5', p.stock <= 0 ? 'text-[hsl(var(--destructive))]' : low ? 'text-[hsl(var(--warning))]' : '')}>
                    {angka(p.stock)}{low && p.stock > 0 && <span className="ml-1 text-[11px] font-medium">menipis</span>}
                  </td>
                  {canEdit && (
                    <td className="px-4 py-3 text-right sm:px-5">
                      <button onClick={() => setDialog(p)} aria-label={`Ubah ${p.name}`}
                        className="press inline-grid size-9 place-items-center rounded-[9px] text-[hsl(var(--muted-foreground))] hover:bg-black/[0.05] hover:text-[hsl(var(--primary))]">
                        <Pencil size={15} />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr><td colSpan={7} className="px-5 py-12 text-center text-[13.5px] text-[hsl(var(--muted-foreground))]">Tidak ada produk yang cocok.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {dialog !== false && <ProductDialog edit={dialog === 'new' ? null : dialog} onClose={() => setDialog(false)} />}
    </div>
  );
}
