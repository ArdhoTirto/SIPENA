import { useEffect, useMemo, useState } from 'react';
import { Plus, X, Trash2, PackageCheck, Ban, ChevronDown, ChevronUp, Truck, Pencil, Search, Loader2 } from 'lucide-react';
import { useStore, useApi } from '../store';
import { api, type PORes, type POStatus, type SupplierRes } from '../api';
import Portal from '../components/Portal';
import { Loading, ErrorBox } from '../components/Status';
import { angka, rupiah, tglFull, cx } from '../lib/format';

const STATUS: Record<POStatus, { label: string; cls: string }> = {
  ORDERED: { label: 'Dipesan', cls: 'bg-[hsl(var(--accent))] text-[hsl(var(--accent-foreground))]' },
  PARTIAL: { label: 'Diterima sebagian', cls: 'bg-[hsl(var(--warning)/0.12)] text-[hsl(var(--warning))]' },
  RECEIVED: { label: 'Selesai', cls: 'bg-[hsl(var(--success)/0.1)] text-[hsl(var(--success))]' },
  CANCELLED: { label: 'Dibatalkan', cls: 'bg-[hsl(var(--secondary))] text-[hsl(var(--muted-foreground))]' },
};
const inputCls = 'min-h-[44px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3 text-[14px] outline-none focus:border-[hsl(var(--primary))]';
const btnPrimary = 'press flex min-h-[42px] items-center justify-center gap-1.5 rounded-[10px] bg-[hsl(var(--primary))] px-4 text-[13.5px] font-bold text-white hover:bg-[hsl(214_100%_40%)] disabled:opacity-60';
const btnGhost = 'press flex min-h-[40px] items-center justify-center gap-1.5 rounded-[10px] border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3.5 text-[13px] font-semibold hover:bg-black/[0.04] disabled:opacity-50';

function Dialog({ title, sub, onClose, children, wide }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <Portal>
      <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true" aria-label={title}>
        <div className="absolute inset-0 bg-black/40" onClick={onClose} />
        <div className={cx('anim-in relative max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-[18px] bg-[hsl(var(--card))] p-6 shadow-2xl', wide ? 'max-w-[720px]' : 'max-w-[440px]')}>
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[18px] font-bold">{title}</h3>
              {sub && <p className="text-[13px] text-[hsl(var(--muted-foreground))]">{sub}</p>}
            </div>
            <button type="button" onClick={onClose} aria-label="Tutup" className="press grid size-10 shrink-0 place-items-center rounded-[10px] hover:bg-black/[0.05]"><X size={18} /></button>
          </div>
          {children}
        </div>
      </div>
    </Portal>
  );
}

function ErrMsg({ msg }: { msg: string | null }) {
  return msg ? <p role="alert" className="mt-3 rounded-[9px] bg-[hsl(var(--destructive)/0.08)] px-3.5 py-2.5 text-[13px] font-medium text-[hsl(var(--destructive))]">{msg}</p> : null;
}

// ---------------- Buat PO ----------------
interface Line { productId: number; qty: string; cost: string }

function CreatePODialog({ suppliers, onClose }: { suppliers: SupplierRes[]; onClose: (saved?: boolean) => void }) {
  const { products, poDraft, setPoDraft, notify } = useStore();
  const active = suppliers.filter(s => s.is_active);
  const [supplierId, setSupplierId] = useState<number | ''>(active[0]?.id ?? '');
  const [expected, setExpected] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const costOf = (id: number) => String(Math.round(products.find(p => p.id === id)?.cost ?? 0));
  const [lines, setLines] = useState<Line[]>(() => {
    const init = poDraft?.items.length
      ? poDraft.items.map(i => ({ productId: i.productId, qty: String(i.qty), cost: costOf(i.productId) }))
      : [{ productId: products[0]?.id ?? 0, qty: '', cost: costOf(products[0]?.id ?? 0) }];
    return init;
  });
  useEffect(() => () => setPoDraft(null), [setPoDraft]);

  const num = (s: string) => parseInt(s.replace(/\D/g, ''), 10) || 0;
  const total = lines.reduce((t, l) => t + num(l.qty) * num(l.cost), 0);
  const set = (i: number, patch: Partial<Line>) => setLines(ls => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId) { setErr('Pilih supplier. Tambahkan dulu di tab Supplier bila belum ada.'); return; }
    const items = lines.filter(l => num(l.qty) > 0).map(l => ({ product_id: l.productId, qty: num(l.qty), unit_cost: num(l.cost) }));
    if (!items.length) { setErr('Isi jumlah minimal satu produk.'); return; }
    setSaving(true); setErr(null);
    try {
      const po = await api.post<PORes>('/api/purchase-orders', {
        supplier_id: supplierId, items, note: note || null, expected_date: expected ? `${expected}T00:00:00` : null,
      });
      notify(`${po.po_number} dibuat — stok bertambah saat barang diterima.`);
      onClose(true);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Gagal membuat PO.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog title="Buat Purchase Order" sub="Pesanan ke supplier. Stok baru bertambah saat barang diterima." onClose={() => onClose()} wide>
      <form onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="po-sup" className="micro-label mb-1.5 block">Supplier</label>
            <select id="po-sup" value={supplierId} onChange={e => setSupplierId(Number(e.target.value) || '')} className={inputCls}>
              {!active.length && <option value="">— belum ada supplier aktif —</option>}
              {active.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="po-exp" className="micro-label mb-1.5 block">Perkiraan tiba (opsional)</label>
            <input id="po-exp" type="date" value={expected} onChange={e => setExpected(e.target.value)} className={inputCls} />
          </div>
        </div>

        <p className="micro-label mb-1.5 mt-4">Barang dipesan</p>
        <div className="mb-1 hidden grid-cols-[1fr_84px_120px_40px] gap-2 text-[11.5px] font-semibold text-[hsl(var(--muted-foreground))] sm:grid">
          <span>Produk</span><span>Qty</span><span>Harga satuan (Rp)</span><span />
        </div>
        <div className="space-y-3 sm:space-y-2">
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_40px] items-center gap-2 border-b border-dashed border-[hsl(var(--border))] pb-3 sm:grid-cols-[1fr_84px_120px_40px] sm:border-0 sm:pb-0">
              <select aria-label="Produk" value={l.productId} onChange={e => set(i, { productId: Number(e.target.value), cost: costOf(Number(e.target.value)) })} className={cx(inputCls, 'col-span-3 sm:col-span-1')}>
                {products.map(p => <option key={p.id} value={p.id}>{p.name} (stok {angka(p.stock)})</option>)}
              </select>
              <input aria-label="Jumlah" inputMode="numeric" placeholder="Qty" value={l.qty} onChange={e => set(i, { qty: e.target.value.replace(/\D/g, '') })} className={cx(inputCls, 'tnum')} />
              <input aria-label="Harga satuan" inputMode="numeric" placeholder="Harga satuan" value={l.cost ? Number(l.cost).toLocaleString('id-ID') : ''}
                onChange={e => set(i, { cost: e.target.value.replace(/\D/g, '') })} className={cx(inputCls, 'tnum')} />
              <button type="button" aria-label="Hapus baris" disabled={lines.length === 1} onClick={() => setLines(ls => ls.filter((_, j) => j !== i))}
                className="press grid size-10 place-items-center rounded-[9px] text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--destructive)/0.08)] hover:text-[hsl(var(--destructive))] disabled:opacity-30">
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setLines(ls => [...ls, { productId: products[0]?.id ?? 0, qty: '', cost: costOf(products[0]?.id ?? 0) }])}
          className="press mt-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-[9px] px-2 text-[13px] font-semibold text-[hsl(var(--primary))] hover:bg-[hsl(var(--accent))]">
          <Plus size={14} /> Tambah barang
        </button>

        <label htmlFor="po-note" className="micro-label mb-1.5 mt-3 block">Catatan (opsional)</label>
        <input id="po-note" value={note} onChange={e => setNote(e.target.value)} placeholder="mis. kirim via ekspedisi" className={inputCls} />

        <ErrMsg msg={err} />
        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="text-[13px] text-[hsl(var(--muted-foreground))]">Total <b className="tnum text-[16px] text-[hsl(var(--foreground))]">{rupiah(total)}</b></p>
          <button type="submit" disabled={saving} className={btnPrimary}>{saving ? 'Menyimpan…' : 'Buat PO'}</button>
        </div>
      </form>
    </Dialog>
  );
}

// ---------------- Terima barang ----------------
function ReceiveDialog({ po, onClose }: { po: PORes; onClose: (saved?: boolean) => void }) {
  const { refreshProducts, notify } = useStore();
  const open = po.items.filter(i => i.qty_received < i.qty_ordered);
  const [qty, setQty] = useState<Record<number, string>>(() => Object.fromEntries(open.map(i => [i.id, String(i.qty_ordered - i.qty_received)])));
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const items = open.map(i => ({ item_id: i.id, qty: parseInt(qty[i.id] || '0', 10) || 0 })).filter(x => x.qty > 0);
    if (!items.length) { setErr('Isi jumlah barang yang diterima.'); return; }
    setSaving(true); setErr(null);
    try {
      const res = await api.post<PORes>(`/api/purchase-orders/${po.id}/receive`, { items, note: note || null });
      notify(res.status === 'RECEIVED' ? `${po.po_number} selesai diterima. Stok diperbarui.` : `Penerimaan sebagian ${po.po_number} tercatat.`);
      refreshProducts().catch(() => undefined);
      onClose(true);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Gagal menyimpan penerimaan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog title={`Terima Barang · ${po.po_number}`} sub={`${po.supplier_name} — isi jumlah yang benar-benar datang. Boleh sebagian.`} onClose={() => onClose()} wide>
      <form onSubmit={submit}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-[13.5px]">
            <thead>
              <tr className="border-b hairline text-left">
                {['Produk', 'Dipesan', 'Sudah diterima', 'Sisa', 'Diterima sekarang'].map(h => <th key={h} className="micro-label py-2.5 pr-3">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {open.map(i => {
                const sisa = i.qty_ordered - i.qty_received;
                const v = parseInt(qty[i.id] || '0', 10) || 0;
                return (
                  <tr key={i.id}>
                    <td className="max-w-[200px] truncate py-2.5 pr-3 font-medium">{i.product_name}</td>
                    <td className="tnum py-2.5 pr-3">{angka(i.qty_ordered)}</td>
                    <td className="tnum py-2.5 pr-3 text-[hsl(var(--muted-foreground))]">{angka(i.qty_received)}</td>
                    <td className="tnum py-2.5 pr-3">{angka(sisa)}</td>
                    <td className="py-2 pr-1">
                      <input aria-label={`Diterima ${i.product_name}`} inputMode="numeric" value={qty[i.id] ?? ''}
                        onChange={e => setQty(q => ({ ...q, [i.id]: e.target.value.replace(/\D/g, '') }))}
                        className={cx(inputCls, 'tnum w-28', v > sisa && 'border-[hsl(var(--destructive))]')} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <label htmlFor="rc-note" className="micro-label mb-1.5 mt-3 block">No. surat jalan / catatan (opsional)</label>
        <input id="rc-note" value={note} onChange={e => setNote(e.target.value)} placeholder="mis. SJ-0912" className={inputCls} />
        <ErrMsg msg={err} />
        <div className="mt-4 flex justify-end">
          <button type="submit" disabled={saving} className={btnPrimary}><PackageCheck size={16} /> {saving ? 'Menyimpan…' : 'Simpan Penerimaan'}</button>
        </div>
      </form>
    </Dialog>
  );
}

function CancelDialog({ po, onClose }: { po: PORes; onClose: (saved?: boolean) => void }) {
  const { notify } = useStore();
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const received = po.items.some(i => i.qty_received > 0);
  const go = async () => {
    setSaving(true);
    try {
      await api.post(`/api/purchase-orders/${po.id}/cancel`);
      notify(`${po.po_number} dibatalkan.`);
      onClose(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal membatalkan.');
      setSaving(false);
    }
  };
  return (
    <Dialog title={`Batalkan ${po.po_number}?`} onClose={() => onClose()}>
      <p className="text-[14px] leading-relaxed text-[hsl(var(--foreground)/0.8)]">
        {received ? 'Barang yang sudah diterima tetap tercatat di stok. Sisa pesanan yang belum datang tidak akan ditunggu lagi.'
          : 'Belum ada barang yang diterima dari PO ini. Pesanan akan ditandai dibatalkan.'}
      </p>
      <ErrMsg msg={err} />
      <div className="mt-5 grid grid-cols-2 gap-2">
        <button onClick={() => onClose()} className={btnGhost}>Kembali</button>
        <button onClick={go} disabled={saving} className="press min-h-[42px] rounded-[10px] bg-[hsl(var(--destructive))] text-[13.5px] font-bold text-white disabled:opacity-60">
          {saving ? 'Memproses…' : 'Ya, batalkan'}
        </button>
      </div>
    </Dialog>
  );
}

// ---------------- Supplier ----------------
function SupplierDialog({ edit, onClose }: { edit: SupplierRes | null; onClose: (saved?: boolean) => void }) {
  const { notify } = useStore();
  const [f, setF] = useState({ name: edit?.name ?? '', contact_person: edit?.contact_person ?? '', phone: edit?.phone ?? '', email: edit?.email ?? '', address: edit?.address ?? '' });
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.name.trim().length < 2) { setErr('Nama supplier wajib diisi.'); return; }
    setSaving(true); setErr(null);
    const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || null]));
    try {
      if (edit) await api.patch(`/api/suppliers/${edit.id}`, body);
      else await api.post('/api/suppliers', body);
      notify(edit ? 'Data supplier diperbarui.' : 'Supplier ditambahkan.');
      onClose(true);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Gagal menyimpan.');
    } finally {
      setSaving(false);
    }
  };
  const field = (k: keyof typeof f, label: string, ph = '') => (
    <div>
      <label htmlFor={`sp-${k}`} className="micro-label mb-1.5 block">{label}</label>
      <input id={`sp-${k}`} value={f[k]} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} placeholder={ph} className={inputCls} />
    </div>
  );
  return (
    <Dialog title={edit ? 'Ubah Supplier' : 'Tambah Supplier'} onClose={() => onClose()}>
      <form onSubmit={submit} className="space-y-3">
        {field('name', 'Nama supplier', 'mis. PT Sumber Elektronik')}
        <div className="grid grid-cols-2 gap-3">{field('contact_person', 'Kontak')}{field('phone', 'Telepon')}</div>
        {field('email', 'Email')}
        {field('address', 'Alamat')}
        <ErrMsg msg={err} />
        <button type="submit" disabled={saving} className={cx(btnPrimary, 'w-full')}>{saving ? 'Menyimpan…' : 'Simpan'}</button>
      </form>
    </Dialog>
  );
}

function SupplierTab({ sup, canEdit }: { sup: ReturnType<typeof useApi<SupplierRes[]>>; canEdit: boolean }) {
  const { notify } = useStore();
  const [dialog, setDialog] = useState<false | 'new' | SupplierRes>(false);
  const toggle = async (s: SupplierRes) => {
    try {
      await api.patch(`/api/suppliers/${s.id}`, { is_active: !s.is_active });
      sup.reload();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Gagal mengubah status.', 'err');
    }
  };
  return (
    <div className="card-surface anim-in overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b hairline p-4 sm:p-5">
        <div>
          <h2 className="text-[16px] font-bold tracking-tight">Supplier</h2>
          <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">Pemasok barang untuk purchase order</p>
        </div>
        {canEdit && <button onClick={() => setDialog('new')} className={btnPrimary}><Plus size={15} /> Supplier</button>}
      </div>
      {sup.error && <div className="p-4"><ErrorBox msg={sup.error} onRetry={sup.reload} /></div>}
      {!sup.data && !sup.error && <Loading />}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13.5px]">
          <thead>
            <tr className="border-b hairline text-left">
              {['Supplier', 'Kontak', 'Telepon', 'Alamat', 'Status', ''].map(h => <th key={h} className="micro-label px-4 py-3 sm:px-5">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-[hsl(var(--border))]">
            {(sup.data ?? []).map(s => (
              <tr key={s.id} className="transition-colors hover:bg-black/[0.025]">
                <td className="px-4 py-3 font-medium sm:px-5">{s.name}{s.email && <span className="block text-[12px] font-normal text-[hsl(var(--muted-foreground))]">{s.email}</span>}</td>
                <td className="px-4 py-3 text-[hsl(var(--muted-foreground))] sm:px-5">{s.contact_person ?? '—'}</td>
                <td className="tnum px-4 py-3 text-[hsl(var(--muted-foreground))] sm:px-5">{s.phone ?? '—'}</td>
                <td className="max-w-[220px] truncate px-4 py-3 text-[hsl(var(--muted-foreground))] sm:px-5" title={s.address ?? ''}>{s.address ?? '—'}</td>
                <td className="px-4 py-3 sm:px-5">
                  <span className={cx('rounded-full px-2.5 py-1 text-[11.5px] font-semibold', s.is_active ? 'bg-[hsl(var(--success)/0.1)] text-[hsl(var(--success))]' : 'bg-[hsl(var(--secondary))] text-[hsl(var(--muted-foreground))]')}>
                    {s.is_active ? 'Aktif' : 'Nonaktif'}
                  </span>
                </td>
                <td className="px-4 py-3 sm:px-5">
                  {canEdit && (
                    <span className="flex items-center justify-end gap-2">
                      <button onClick={() => setDialog(s)} aria-label={`Ubah ${s.name}`} className="press grid size-9 place-items-center rounded-[9px] text-[hsl(var(--muted-foreground))] hover:bg-black/[0.05] hover:text-[hsl(var(--primary))]"><Pencil size={15} /></button>
                      <button onClick={() => toggle(s)} role="switch" aria-checked={s.is_active} aria-label={`${s.is_active ? 'Nonaktifkan' : 'Aktifkan'} ${s.name}`}
                        className={cx('press relative h-6 w-11 rounded-full transition-colors', s.is_active ? 'bg-[hsl(var(--success))]' : 'bg-[hsl(140_2%_75%)]')}>
                        <span className={cx('absolute top-0.5 size-5 rounded-full bg-white shadow transition-all', s.is_active ? 'left-[22px]' : 'left-0.5')} />
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {sup.data && !sup.data.length && <tr><td colSpan={6} className="px-5 py-12 text-center text-[13.5px] text-[hsl(var(--muted-foreground))]">Belum ada supplier.</td></tr>}
          </tbody>
        </table>
      </div>
      {dialog !== false && <SupplierDialog edit={dialog === 'new' ? null : dialog} onClose={saved => { setDialog(false); if (saved) sup.reload(); }} />}
    </div>
  );
}

// ---------------- Halaman ----------------
const FILTERS: [POStatus | '', string][] = [['', 'Semua'], ['ORDERED', 'Dipesan'], ['PARTIAL', 'Sebagian'], ['RECEIVED', 'Selesai'], ['CANCELLED', 'Dibatalkan']];

export default function Pembelian() {
  const { session, poDraft } = useStore();
  const canEdit = session?.role === 'admin' || session?.role === 'gudang';
  const [tab, setTab] = useState<'po' | 'supplier'>('po');
  const [status, setStatus] = useState<POStatus | ''>('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [dialog, setDialog] = useState<null | { kind: 'create' } | { kind: 'receive' | 'cancel'; po: PORes }>(null);
  const pos = useApi(() => api.get<PORes[]>('/api/purchase-orders', { status }), [status]);
  const sup = useApi(() => api.get<SupplierRes[]>('/api/suppliers'), []);

  // datang dari tombol "Buat PO" di rekomendasi restock
  useEffect(() => { if (poDraft && canEdit && sup.data) setDialog({ kind: 'create' }); }, [poDraft, canEdit, sup.data]);

  const list = useMemo(() => (pos.data ?? []).filter(p =>
    p.po_number.toLowerCase().includes(q.toLowerCase()) || p.supplier_name.toLowerCase().includes(q.toLowerCase())), [pos.data, q]);
  const running = (pos.data ?? []).filter(p => p.status === 'ORDERED' || p.status === 'PARTIAL');
  const close = (saved?: boolean) => { setDialog(null); if (saved) pos.reload(); };

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="anim-in flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5 rounded-[12px] bg-[hsl(var(--secondary))] p-1" role="tablist" aria-label="Pembelian">
          {([['po', 'Purchase Order'], ['supplier', 'Supplier']] as const).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className={cx('press min-h-[40px] rounded-[9px] px-4 text-[13.5px] font-semibold', tab === id ? 'bg-[hsl(var(--card))] shadow-sm' : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]')}>
              {label}
            </button>
          ))}
        </div>
        {tab === 'po' && canEdit && (
          <button onClick={() => setDialog({ kind: 'create' })} disabled={!sup.data} className={btnPrimary}><Plus size={15} /> Buat PO</button>
        )}
      </div>

      {tab === 'supplier' ? <SupplierTab sup={sup} canEdit={canEdit} /> : (
        <>
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'PO berjalan', value: angka(running.length) },
              { label: 'Menunggu barang', value: `${angka(running.reduce((t, p) => t + p.items.reduce((s, i) => s + i.qty_ordered - i.qty_received, 0), 0))} unit` },
              { label: 'Nilai PO berjalan', value: rupiah(running.reduce((t, p) => t + p.total_amount, 0)), small: true },
            ].map((s, i) => (
              <div key={s.label} className={cx('card-surface anim-in min-w-0 p-4', i === 1 && 'anim-in-d1', i === 2 && 'anim-in-d2')}>
                <p className="micro-label truncate">{s.label}</p>
                <p className={cx('tnum mt-1.5 truncate font-bold tracking-tight', s.small ? 'text-[15px] sm:text-[20px]' : 'text-[22px] sm:text-[26px]')} title={s.value}>{s.value}</p>
              </div>
            ))}
          </div>

          <div className="card-surface anim-in anim-in-d1 overflow-hidden">
            <div className="flex flex-col gap-2.5 border-b hairline p-4 sm:flex-row sm:items-center sm:p-5">
              <div className="flex-1">
                <h2 className="text-[16px] font-bold tracking-tight">Purchase Order</h2>
                <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">Stok bertambah otomatis saat barang diterima — boleh bertahap</p>
              </div>
              <div className="relative sm:w-64">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
                <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cari no. PO / supplier…" aria-label="Cari PO"
                  className="min-h-[42px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] pl-9 pr-3 text-[13.5px] outline-none focus:border-[hsl(var(--primary))]" />
              </div>
            </div>
            <div className="flex gap-1.5 overflow-x-auto border-b hairline px-4 py-2.5 sm:px-5">
              {FILTERS.map(([id, label]) => (
                <button key={id} onClick={() => setStatus(id)}
                  className={cx('press min-h-[36px] shrink-0 rounded-full px-3.5 text-[12.5px] font-semibold',
                    status === id ? 'bg-[hsl(var(--foreground))] text-[hsl(var(--background))]' : 'bg-[hsl(var(--secondary))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]')}>
                  {label}
                </button>
              ))}
            </div>
            {pos.error && <div className="p-4"><ErrorBox msg={pos.error} onRetry={pos.reload} /></div>}
            {!pos.data && !pos.error && <Loading />}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-[13.5px]">
                <thead>
                  <tr className="border-b hairline text-left">
                    {['No. PO', 'Tanggal', 'Supplier', 'Status', 'Diterima', 'Nilai', ''].map(h => <th key={h} className="micro-label px-4 py-3 sm:px-5">{h}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border))]">
                  {list.map(p => {
                    const ord = p.items.reduce((s, i) => s + i.qty_ordered, 0);
                    const rec = p.items.reduce((s, i) => s + i.qty_received, 0);
                    const isOpen = open === p.id;
                    const actionable = p.status === 'ORDERED' || p.status === 'PARTIAL';
                    return [
                      <tr key={p.id} onClick={() => setOpen(isOpen ? null : p.id)} className={cx('cursor-pointer transition-colors hover:bg-black/[0.025]', isOpen && 'bg-[hsl(var(--accent)/0.5)]')}>
                        <td className="mono px-4 py-3 text-[12.5px] font-semibold sm:px-5">{p.po_number}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-[12.5px] text-[hsl(var(--muted-foreground))] sm:px-5">{tglFull(p.order_date)}</td>
                        <td className="max-w-[200px] truncate px-4 py-3 font-medium sm:px-5">{p.supplier_name}</td>
                        <td className="px-4 py-3 sm:px-5"><span className={cx('inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-semibold', STATUS[p.status].cls)}>{STATUS[p.status].label}</span></td>
                        <td className="px-4 py-3 sm:px-5">
                          <span className="tnum text-[12.5px]">{angka(rec)}/{angka(ord)}</span>
                          <span className="mt-1 block h-1.5 w-20 overflow-hidden rounded-full bg-[hsl(var(--secondary))]">
                            <span className="block h-full rounded-full bg-[hsl(var(--success))]" style={{ width: `${ord ? (rec / ord) * 100 : 0}%` }} />
                          </span>
                        </td>
                        <td className="tnum px-4 py-3 font-semibold sm:px-5">{rupiah(p.total_amount)}</td>
                        <td className="px-4 py-3 text-[hsl(var(--muted-foreground))] sm:px-5">{isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</td>
                      </tr>,
                      isOpen && (
                        <tr key={p.id + '-d'}>
                          <td colSpan={7} className="bg-[hsl(var(--accent)/0.35)] px-5 py-4">
                            <table className="w-full max-w-[640px] text-[12.5px]">
                              <thead><tr className="text-left text-[hsl(var(--muted-foreground))]"><th className="pb-1.5 font-semibold">Produk</th><th className="pb-1.5 text-right font-semibold">Dipesan</th><th className="pb-1.5 text-right font-semibold">Diterima</th><th className="pb-1.5 text-right font-semibold">Harga</th><th className="pb-1.5 text-right font-semibold">Subtotal</th></tr></thead>
                              <tbody>
                                {p.items.map(i => (
                                  <tr key={i.id} className="tnum">
                                    <td className="py-1 pr-3">{i.product_name}</td>
                                    <td className="py-1 text-right">{angka(i.qty_ordered)}</td>
                                    <td className={cx('py-1 text-right font-semibold', i.qty_received >= i.qty_ordered ? 'text-[hsl(var(--success))]' : '')}>{angka(i.qty_received)}</td>
                                    <td className="py-1 text-right">{rupiah(i.unit_cost)}</td>
                                    <td className="py-1 text-right">{rupiah(i.subtotal)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                            <p className="mt-2 text-[12px] text-[hsl(var(--muted-foreground))]">
                              Dibuat oleh {p.created_by ?? '—'}{p.expected_date && ` · perkiraan tiba ${tglFull(p.expected_date)}`}{p.closed_at && ` · ditutup ${tglFull(p.closed_at)}`}{p.note && ` · ${p.note}`}
                            </p>
                            {canEdit && actionable && (
                              <div className="mt-3 flex flex-wrap gap-2">
                                <button onClick={e => { e.stopPropagation(); setDialog({ kind: 'receive', po: p }); }} className={btnPrimary}><Truck size={15} /> Terima Barang</button>
                                <button onClick={e => { e.stopPropagation(); setDialog({ kind: 'cancel', po: p }); }} className={btnGhost}><Ban size={14} /> Batalkan</button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ),
                    ];
                  })}
                  {pos.data && !list.length && (
                    <tr><td colSpan={7} className="px-5 py-12 text-center text-[13.5px] text-[hsl(var(--muted-foreground))]">
                      {pos.loading ? <Loader2 size={16} className="mx-auto animate-spin" /> : 'Belum ada purchase order.'}
                    </td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {dialog?.kind === 'create' && sup.data && <CreatePODialog suppliers={sup.data} onClose={close} />}
      {dialog?.kind === 'receive' && <ReceiveDialog po={dialog.po} onClose={close} />}
      {dialog?.kind === 'cancel' && <CancelDialog po={dialog.po} onClose={close} />}
    </div>
  );
}
