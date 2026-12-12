import { useState } from 'react';
import { Store } from 'lucide-react';
import { useStore } from '../store';
import { api, type SettingsRes } from '../api';
import { rupiah } from '../lib/format';

const inputCls = 'min-h-[46px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3.5 text-[14px] outline-none focus:border-[hsl(var(--primary))]';

export default function Pengaturan() {
  const { settings, setSettings, notify } = useStore();
  const [f, setF] = useState({
    store_name: settings.store_name, address: settings.address ?? '', phone: settings.phone ?? '', receipt_footer: settings.receipt_footer ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.store_name.trim().length < 2) { setErr('Nama toko wajib diisi.'); return; }
    setSaving(true); setErr(null);
    try {
      const res = await api.put<SettingsRes>('/api/settings', {
        store_name: f.store_name.trim(), address: f.address.trim() || null, phone: f.phone.trim() || null,
        receipt_footer: f.receipt_footer.trim() || null,
      });
      setSettings(res);
      notify('Pengaturan toko tersimpan.');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Gagal menyimpan.');
    } finally {
      setSaving(false);
    }
  };

  const field = (k: keyof typeof f, label: string, ph: string, area = false) => (
    <div>
      <label htmlFor={`st-${k}`} className="micro-label mb-1.5 block">{label}</label>
      {area
        ? <textarea id={`st-${k}`} rows={3} value={f[k]} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} placeholder={ph} className={`${inputCls} py-3`} />
        : <input id={`st-${k}`} value={f[k]} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} placeholder={ph} className={inputCls} />}
    </div>
  );

  return (
    <div className="grid gap-4 sm:gap-5 lg:grid-cols-[1fr_360px]">
      <form onSubmit={submit} className="card-surface anim-in space-y-4 p-4 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-[11px] bg-[hsl(var(--accent))] text-[hsl(var(--primary))]"><Store size={19} /></span>
          <div>
            <h2 className="text-[16px] font-bold tracking-tight">Identitas Toko</h2>
            <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">Tampil di struk kasir dan kop laporan PDF/Excel</p>
          </div>
        </div>
        {field('store_name', 'Nama toko', 'mis. Toko Elektronik Sinar Jaya')}
        {field('address', 'Alamat', 'mis. Jl. Raya Ketintang No. 18, Surabaya')}
        {field('phone', 'Telepon', 'mis. 031-5678 1234')}
        {field('receipt_footer', 'Catatan kaki struk', 'mis. Terima kasih telah berbelanja.', true)}
        {err && <p role="alert" className="rounded-[9px] bg-[hsl(var(--destructive)/0.08)] px-3.5 py-2.5 text-[13px] font-medium text-[hsl(var(--destructive))]">{err}</p>}
        <button type="submit" disabled={saving}
          className="press min-h-[46px] rounded-[11px] bg-[hsl(var(--primary))] px-6 text-[14px] font-bold text-white hover:bg-[hsl(214_100%_40%)] disabled:opacity-60">
          {saving ? 'Menyimpan…' : 'Simpan Pengaturan'}
        </button>
      </form>

      <div className="card-surface anim-in anim-in-d1 p-4 sm:p-5">
        <p className="micro-label mb-3">Pratinjau struk (80 mm)</p>
        <div className="mono mx-auto w-full max-w-[300px] rounded-[6px] border border-dashed border-[hsl(var(--border))] bg-white p-4 text-[11.5px] leading-[1.45] text-black">
          <p className="text-center text-[13px] font-bold">{f.store_name || 'Nama Toko'}</p>
          {f.address && <p className="text-center">{f.address}</p>}
          {f.phone && <p className="text-center">Telp. {f.phone}</p>}
          <p className="my-1 overflow-hidden whitespace-nowrap">{'-'.repeat(60)}</p>
          <p className="flex justify-between"><span>No</span><span>INV-20261105-…</span></p>
          <p className="flex justify-between"><span>Kasir</span><span>Kasir Utama</span></p>
          <p className="my-1 overflow-hidden whitespace-nowrap">{'-'.repeat(60)}</p>
          <p>Wired Headphones</p>
          <p className="flex justify-between"><span>2 x {rupiah(192000)}</span><span>{rupiah(384000)}</span></p>
          <p className="my-1 overflow-hidden whitespace-nowrap">{'-'.repeat(60)}</p>
          <p className="flex justify-between text-[13px] font-bold"><span>TOTAL</span><span>{rupiah(384000)}</span></p>
          <p className="my-1 overflow-hidden whitespace-nowrap">{'-'.repeat(60)}</p>
          {f.receipt_footer && <p className="text-center">{f.receipt_footer}</p>}
        </div>
      </div>
    </div>
  );
}
