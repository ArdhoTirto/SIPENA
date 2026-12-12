import { useRef, useState } from 'react';
import { FileUp, FileSpreadsheet, CheckCircle2, X, Loader2 } from 'lucide-react';
import { useStore } from '../store';
import { api, type ImportRes } from '../api';
import { angka, cx } from '../lib/format';

const FIELDS = [
  { key: 'col_date', label: 'Tanggal', required: true, hints: ['date', 'tgl', 'tanggal', 'time', 'waktu'] },
  { key: 'col_product', label: 'Nama produk', required: true, hints: ['prod', 'item', 'barang', 'nama'] },
  { key: 'col_price', label: 'Harga satuan', required: true, hints: ['price', 'harga'] },
  { key: 'col_qty', label: 'Jumlah', required: true, hints: ['qty', 'quan', 'jumlah', 'jml'] },
  { key: 'col_invoice', label: 'No. transaksi', required: false, hints: ['order id', 'invoice', 'nota', 'no_'] },
  { key: 'col_category', label: 'Kategori', required: false, hints: ['categ', 'kategori'] },
] as const;
type FieldKey = typeof FIELDS[number]['key'];

/** Parser CSV sederhana (mendukung tanda kutip) untuk pratinjau beberapa baris pertama. */
function parseLine(line: string): string[] {
  const out: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (c === ',' && !q) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out.map(s => s.trim());
}

const selCls = 'min-h-[44px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3 text-[13.5px] outline-none focus:border-[hsl(var(--primary))]';

export default function Impor() {
  const { notify, refreshProducts, session } = useStore();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [cols, setCols] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [map, setMap] = useState<Record<FieldKey, string>>({} as Record<FieldKey, string>);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportRes | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const pick = async (f: File | undefined) => {
    setResult(null); setErr(null);
    if (!f) return;
    if (!f.name.toLowerCase().endsWith('.csv')) { setErr('Hanya file .csv yang diterima.'); return; }
    const text = await f.slice(0, 64 * 1024).text();
    const lines = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 6);
    if (lines.length < 2) { setErr('File kosong atau tidak memiliki baris data.'); return; }
    const header = parseLine(lines[0]);
    setFile(f); setCols(header); setRows(lines.slice(1).map(parseLine));
    const guess = {} as Record<FieldKey, string>;
    for (const fd of FIELDS) {
      guess[fd.key] = header.find(h => fd.hints.some(k => h.toLowerCase().includes(k))) ?? (fd.required ? header[0] : '');
    }
    setMap(guess);
  };

  const submit = async () => {
    if (!file) return;
    setBusy(true); setErr(null);
    const form = new FormData();
    form.append('file', file);
    for (const fd of FIELDS) if (map[fd.key]) form.append(fd.key, map[fd.key]);
    try {
      const res = await api.upload<ImportRes>('/api/imports/sales', form);
      setResult(res);
      notify(`${angka(res.sales_inserted)} transaksi berhasil diimpor.`);
      refreshProducts().catch(() => undefined);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Impor gagal.');
    } finally {
      setBusy(false);
    }
  };

  const reset = () => { setFile(null); setCols([]); setRows([]); setResult(null); setErr(null); if (inputRef.current) inputRef.current.value = ''; };

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="card-surface anim-in p-4 sm:p-5">
        <h2 className="text-[16px] font-bold tracking-tight">Impor Riwayat Penjualan (CSV)</h2>
        <p className="mt-0.5 text-[12.5px] text-[hsl(var(--muted-foreground))]">
          Dari aplikasi kasir lain atau spreadsheet. Nama kolom bebas — petakan di bawah. Data impor dipakai untuk analitik &
          pelatihan model, tidak mengubah stok. Produk baru dibuat otomatis.
        </p>

        {!file ? (
          <label
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}
            className="press mt-4 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[14px] border-2 border-dashed border-[hsl(var(--border))] px-4 py-12 text-center hover:border-[hsl(var(--primary)/0.5)] hover:bg-[hsl(var(--accent)/0.4)]">
            <FileUp size={26} className="text-[hsl(var(--primary))]" />
            <span className="text-[14px] font-semibold">Pilih atau seret file CSV ke sini</span>
            <span className="text-[12px] text-[hsl(var(--muted-foreground))]">Maksimal 50 MB · kolom wajib: tanggal, produk, harga, jumlah</span>
            <input ref={inputRef} type="file" accept=".csv,text/csv" className="sr-only" onChange={e => pick(e.target.files?.[0])} />
          </label>
        ) : (
          <div className="mt-4 flex items-center gap-3 rounded-[12px] bg-[hsl(var(--secondary))] px-4 py-3">
            <FileSpreadsheet size={20} className="text-[hsl(var(--primary))]" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-semibold">{file.name}</p>
              <p className="text-[12px] text-[hsl(var(--muted-foreground))]">{file.size < 1024 * 1024 ? `${(file.size / 1024).toLocaleString('id-ID', { maximumFractionDigits: 1 })} KB` : `${(file.size / 1024 / 1024).toLocaleString('id-ID', { maximumFractionDigits: 1 })} MB`} · {cols.length} kolom</p>
            </div>
            <button onClick={reset} aria-label="Ganti file" className="press grid size-9 place-items-center rounded-[9px] hover:bg-black/[0.06]"><X size={16} /></button>
          </div>
        )}
        {err && <p role="alert" className="mt-3 rounded-[9px] bg-[hsl(var(--destructive)/0.08)] px-3.5 py-2.5 text-[13px] font-medium text-[hsl(var(--destructive))]">{err}</p>}
      </div>

      {file && !result && (
        <>
          <div className="card-surface anim-in overflow-hidden">
            <p className="micro-label border-b hairline px-4 py-3 sm:px-5">Pratinjau 5 baris pertama</p>
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead><tr className="border-b hairline text-left">{cols.map(c => <th key={c} className="whitespace-nowrap px-4 py-2.5 font-semibold">{c}</th>)}</tr></thead>
                <tbody className="divide-y divide-[hsl(var(--border))]">
                  {rows.map((r, i) => <tr key={i}>{cols.map((_, j) => <td key={j} className="mono max-w-[200px] truncate whitespace-nowrap px-4 py-2 text-[hsl(var(--muted-foreground))]">{r[j]}</td>)}</tr>)}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card-surface anim-in anim-in-d1 p-4 sm:p-5">
            <h3 className="text-[15px] font-bold">Pemetaan Kolom</h3>
            <p className="mb-4 text-[12.5px] text-[hsl(var(--muted-foreground))]">Sistem menebak otomatis — periksa kembali sebelum impor.</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {FIELDS.map(fd => (
                <div key={fd.key}>
                  <label htmlFor={fd.key} className="micro-label mb-1.5 block">{fd.label}{fd.required ? ' *' : ' (opsional)'}</label>
                  <select id={fd.key} value={map[fd.key] ?? ''} onChange={e => setMap(m => ({ ...m, [fd.key]: e.target.value }))} className={selCls}>
                    {!fd.required && <option value="">— tidak ada —</option>}
                    {cols.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              ))}
            </div>
            <button onClick={submit} disabled={busy}
              className="press mt-5 flex min-h-[46px] items-center justify-center gap-2 rounded-[11px] bg-[hsl(var(--primary))] px-6 text-[14px] font-bold text-white hover:bg-[hsl(214_100%_40%)] disabled:opacity-60">
              {busy ? <><Loader2 size={16} className="animate-spin" /> Memvalidasi & menyimpan…</> : <><FileUp size={16} /> Impor Data</>}
            </button>
          </div>
        </>
      )}

      {result && (
        <div className="card-surface anim-in p-4 sm:p-5">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 size={20} className="text-[hsl(var(--success))]" />
            <h3 className="text-[16px] font-bold">Impor selesai</h3>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Transaksi masuk', result.sales_inserted], ['Item', result.items_inserted],
              ['Produk baru', result.new_products], ['Baris tidak valid', result.rows_dropped],
            ].map(([k, v]) => (
              <div key={k as string} className="rounded-[12px] bg-[hsl(var(--secondary))] p-3.5">
                <p className="micro-label">{k}</p>
                <p className={cx('tnum mt-1 text-[22px] font-bold', k === 'Baris tidak valid' && Number(v) > 0 && 'text-[hsl(var(--warning))]')}>{angka(Number(v))}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[12.5px] text-[hsl(var(--muted-foreground))]">
            {session?.role === 'admin' ? 'Latih ulang model di menu Model ML agar data baru ikut dipelajari.' : 'Minta admin melatih ulang model agar data baru ikut dipelajari.'}
          </p>
          <button onClick={reset} className="press mt-4 min-h-[42px] rounded-[10px] border border-[hsl(var(--border))] px-4 text-[13.5px] font-semibold hover:bg-black/[0.04]">
            Impor file lain
          </button>
        </div>
      )}
    </div>
  );
}
