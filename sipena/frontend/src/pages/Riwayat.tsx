import { useMemo, useState } from 'react';
import { Search, ChevronDown, ChevronUp, Printer } from 'lucide-react';
import { useStore, useApi, toTx } from '../store';
import { api, type SaleRes } from '../api';
import { Loading, ErrorBox } from '../components/Status';
import { ReceiptPrint, printSoon } from '../components/Receipt';
import type { Tx } from '../store';
import { rupiah, tglFull, jamMenit, cx } from '../lib/format';

export default function Riwayat() {
  const { session } = useStore();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [source, setSource] = useState<'' | 'pos' | 'import'>('');
  const [printTx, setPrintTx] = useState<Tx | null>(null);

  const mine = session?.role === 'kasir';  // backend hanya mengirim transaksi milik kasir ini
  const res = useApi(() => api.get<SaleRes[]>('/api/sales', { limit: 300, source }), [source]);
  const riwayat = useMemo(() => (res.data ?? []).map(toTx), [res.data]);
  const list = useMemo(() => riwayat.filter(t =>
    t.inv.toLowerCase().includes(q.toLowerCase()) || t.cashier.toLowerCase().includes(q.toLowerCase())
  ), [riwayat, q]);

  const total = list.reduce((s, t) => s + t.total, 0);

  return (
    <div className="card-surface anim-in overflow-hidden">
      <div className="flex flex-col gap-2.5 border-b hairline p-4 sm:flex-row sm:items-center sm:p-5">
        <div className="flex-1">
          <h2 className="text-[16px] font-bold tracking-tight">Riwayat Transaksi</h2>
          <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">
            {mine ? `${list.length} transaksi yang Anda catat` : `${list.length} transaksi terbaru`} · total <b className="tnum text-[hsl(var(--foreground))]">{rupiah(total)}</b>
          </p>
        </div>
        {!mine && (
          <select value={source} onChange={e => setSource(e.target.value as typeof source)} aria-label="Sumber transaksi"
            className="min-h-[42px] rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3 text-[13.5px] outline-none focus:border-[hsl(var(--primary))]">
            <option value="">Semua sumber</option>
            <option value="pos">Kasir</option>
            <option value="import">Impor CSV</option>
          </select>
        )}
        <div className="relative sm:w-64">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cari no. invoice / kasir…" aria-label="Cari transaksi"
            className="min-h-[42px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] pl-9 pr-3 text-[13.5px] outline-none focus:border-[hsl(var(--primary))]" />
        </div>
      </div>
      {res.error && <div className="p-4"><ErrorBox msg={res.error} onRetry={res.reload} /></div>}
      {res.loading && !res.data && <Loading />}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13.5px]">
          <thead>
            <tr className="border-b hairline text-left">
              {['Invoice', 'Waktu', 'Item', 'Pembayaran', 'Kasir', 'Total', ''].map(h => (
                <th key={h} className="micro-label px-4 py-3 sm:px-5">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[hsl(var(--border))]">
            {list.map(t => {
              const isOpen = open === t.inv;
              return [
                <tr key={t.inv} onClick={() => setOpen(isOpen ? null : t.inv)} tabIndex={0}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(isOpen ? null : t.inv); } }}
                  className={cx('cursor-pointer transition-colors hover:bg-black/[0.025]', isOpen && 'bg-[hsl(var(--accent)/0.5)]')}>
                  <td className="mono px-4 py-3 text-[12.5px] font-semibold sm:px-5">{t.inv}</td>
                  <td className="tnum whitespace-nowrap px-4 py-3 text-[12.5px] text-[hsl(var(--muted-foreground))] sm:px-5">{tglFull(t.date)} · {jamMenit(t.date)}</td>
                  <td className="tnum px-4 py-3 sm:px-5">{t.items}</td>
                  <td className="px-4 py-3 sm:px-5">
                    <span className={cx('rounded-full px-2.5 py-1 text-[11.5px] font-semibold',
                      t.pay === 'QRIS' ? 'bg-[hsl(var(--accent))] text-[hsl(var(--accent-foreground))]' : 'bg-[hsl(var(--secondary))]')}>
                      {t.pay}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[12.5px] text-[hsl(var(--muted-foreground))] sm:px-5">{t.cashier}</td>
                  <td className="tnum px-4 py-3 font-bold sm:px-5">{rupiah(t.total)}</td>
                  <td className="px-4 py-3 text-[hsl(var(--muted-foreground))] sm:px-5">{isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</td>
                </tr>,
                isOpen && (
                  <tr key={t.inv + '-detail'}>
                    <td colSpan={7} className="bg-[hsl(var(--accent)/0.35)] px-5 py-3">
                      {t.detail.length ? (<>
                        <ul className="space-y-1">
                          {t.detail.map(d => (
                            <li key={d.productId} className="tnum flex justify-between gap-4 text-[12.5px]">
                              <span>{d.qty}× {d.name}</span>
                              <span className="font-semibold">{rupiah(d.qty * d.price)}</span>
                            </li>
                          ))}
                        </ul>
                        {t.source === 'pos' && (
                          <button onClick={e => { e.stopPropagation(); setPrintTx(t); printSoon(); }}
                            className="press mt-2.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-[9px] border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 text-[12.5px] font-semibold hover:bg-black/[0.04]">
                            <Printer size={14} /> Cetak ulang struk
                          </button>
                        )}
                      </>
                      ) : (
                        <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">
                          Transaksi hasil impor CSV — rincian item tersedia di data sumber ({t.items} item).
                        </p>
                      )}
                    </td>
                  </tr>
                ),
              ];
            })}
            {list.length === 0 && !res.loading && (
              <tr><td colSpan={7} className="px-5 py-12 text-center text-[13.5px] text-[hsl(var(--muted-foreground))]">Tidak ada transaksi yang cocok.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <ReceiptPrint tx={printTx} />
    </div>
  );
}
