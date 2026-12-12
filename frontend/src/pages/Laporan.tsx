import { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Receipt, Boxes, PackageSearch, Truck, Loader2 } from 'lucide-react';
import { useStore } from '../store';
import { download, type Role } from '../api';
import { cx } from '../lib/format';

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const REPORTS: {
  id: string; title: string; desc: string; icon: typeof Receipt; period: boolean; roles: Role[];
}[] = [
  { id: 'sales', title: 'Laporan Penjualan', desc: 'Ringkasan omzet, penjualan per produk, dan penjualan harian.', icon: Receipt, period: true, roles: ['admin', 'owner'] },
  { id: 'inventory', title: 'Stok & Nilai Persediaan', desc: 'Stok setiap produk beserta nilainya (harga pokok & harga jual).', icon: Boxes, period: false, roles: ['admin', 'owner', 'gudang'] },
  { id: 'restock', title: 'Rekomendasi Restock', desc: 'Status stok, titik pesan ulang, saran pesan, dan estimasi biaya 14 hari.', icon: PackageSearch, period: false, roles: ['admin', 'owner', 'gudang'] },
  { id: 'purchase-orders', title: 'Purchase Order', desc: 'Daftar PO, status penerimaan, dan rincian item per PO.', icon: Truck, period: true, roles: ['admin', 'owner', 'gudang'] },
];

const PRESETS = [
  { id: 7, label: '7 hari' }, { id: 30, label: '30 hari' }, { id: 90, label: '90 hari' }, { id: 0, label: 'Kustom' },
];

export default function Laporan() {
  const { session, notify } = useStore();
  const role = session!.role;
  const today = useMemo(() => new Date(), []);
  const [preset, setPreset] = useState(30);
  const [start, setStart] = useState(() => { const d = new Date(); d.setDate(d.getDate() - 29); return iso(d); });
  const [end, setEnd] = useState(iso(today));
  const [busy, setBusy] = useState<string | null>(null);

  const pick = (days: number) => {
    setPreset(days);
    if (days) {
      const d = new Date(); d.setDate(d.getDate() - (days - 1));
      setStart(iso(d)); setEnd(iso(new Date()));
    }
  };

  const get = async (id: string, fmt: 'xlsx' | 'pdf', period: boolean) => {
    if (period && end < start) { notify('Tanggal akhir harus setelah tanggal awal.', 'err'); return; }
    setBusy(`${id}-${fmt}`);
    try {
      await download(`/api/reports/${id}`, { format: fmt, ...(period ? { start, end } : {}) }, `laporan-${id}.${fmt}`);
      notify('Laporan berhasil diunduh.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Gagal mengunduh laporan.', 'err');
    } finally {
      setBusy(null);
    }
  };

  const mine = REPORTS.filter(r => r.roles.includes(role));
  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="card-surface anim-in flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:p-5">
        <div className="flex-1">
          <h2 className="text-[16px] font-bold tracking-tight">Periode Laporan</h2>
          <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">Berlaku untuk laporan penjualan dan purchase order</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {PRESETS.map(p => (
              <button key={p.id} onClick={() => pick(p.id)}
                className={cx('press min-h-[36px] rounded-full px-3.5 text-[12.5px] font-semibold',
                  preset === p.id ? 'bg-[hsl(var(--foreground))] text-[hsl(var(--background))]' : 'bg-[hsl(var(--secondary))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]')}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:w-[340px]">
          {([['Dari', start, setStart], ['Sampai', end, setEnd]] as const).map(([label, val, set]) => (
            <label key={label} className="block">
              <span className="micro-label mb-1.5 block">{label}</span>
              <input type="date" value={val} max={iso(today)} onChange={e => { set(e.target.value); setPreset(0); }}
                className="min-h-[44px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3 text-[13.5px] outline-none focus:border-[hsl(var(--primary))]" />
            </label>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:gap-4 md:grid-cols-2">
        {mine.map((r, i) => (
          <div key={r.id} className={cx('card-surface anim-in flex flex-col p-4 sm:p-5', i % 2 === 1 && 'anim-in-d1')}>
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-[11px] bg-[hsl(var(--accent))] text-[hsl(var(--primary))]"><r.icon size={19} /></span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[15px] font-bold">{r.title}</h3>
                <p className="mt-0.5 text-[12.5px] leading-snug text-[hsl(var(--muted-foreground))]">{r.desc}</p>
                <p className="mt-1.5 text-[11.5px] font-medium text-[hsl(var(--muted-foreground))]">{r.period ? `Periode: ${start} s.d. ${end}` : 'Kondisi saat ini'}</p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {([['xlsx', 'Excel', FileSpreadsheet], ['pdf', 'PDF', FileText]] as const).map(([fmt, label, Icon]) => (
                <button key={fmt} onClick={() => get(r.id, fmt, r.period)} disabled={busy !== null}
                  className={cx('press flex min-h-[42px] items-center justify-center gap-2 rounded-[10px] text-[13.5px] font-semibold disabled:opacity-60',
                    fmt === 'xlsx' ? 'border border-[hsl(var(--border))] hover:bg-black/[0.04]' : 'bg-[hsl(var(--primary))] font-bold text-white hover:bg-[hsl(214_100%_40%)]')}>
                  {busy === `${r.id}-${fmt}` ? <Loader2 size={15} className="animate-spin" /> : <Icon size={15} />} {label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
