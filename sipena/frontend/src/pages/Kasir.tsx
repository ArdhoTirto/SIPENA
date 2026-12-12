import Portal from '../components/Portal';
import { ReceiptPrint, printSoon } from '../components/Receipt';
import { useMemo, useState } from 'react';
import { Search, Plus, Minus, Trash2, ShoppingCart, CheckCircle2, Printer, X } from 'lucide-react';
import { useStore, PAY_LABEL, type Tx, type TxItem } from '../store';
import { rupiah, angka, cx } from '../lib/format';

const PAY_METHODS = ['tunai', 'qris', 'debit', 'transfer'];  // nilai sesuai API

export default function Kasir() {
  const { products, checkout, session, notify } = useStore();
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('Semua');
  const [cart, setCart] = useState<TxItem[]>([]);
  const [pay, setPay] = useState('tunai');
  const [tunai, setTunai] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [receipt, setReceipt] = useState<Tx | null>(null);
  const [change, setChange] = useState(0);
  const [paid, setPaid] = useState(0);

  const cats = useMemo(() => ['Semua', ...Array.from(new Set(products.map(p => p.category)))], [products]);
  const shown = useMemo(() => products.filter(p =>
    (cat === 'Semua' || p.category === cat) &&
    (p.name.toLowerCase().includes(q.toLowerCase()) || p.sku.toLowerCase().includes(q.toLowerCase()))
  ), [products, q, cat]);

  const total = cart.reduce((s, c) => s + c.qty * c.price, 0);
  const itemCount = cart.reduce((s, c) => s + c.qty, 0);
  const tunaiNum = parseInt(tunai.replace(/\D/g, ''), 10) || 0;
  const kembalian = tunaiNum - total;

  const add = (id: number) => {
    const p = products.find(x => x.id === id)!;
    if (p.stock <= 0) return;
    setCart(c => {
      const ex = c.find(x => x.productId === id);
      const inCart = ex?.qty ?? 0;
      if (inCart >= p.stock) return c;
      return ex
        ? c.map(x => x.productId === id ? { ...x, qty: x.qty + 1 } : x)
        : [...c, { productId: id, name: p.name, qty: 1, price: p.price }];
    });
  };
  const dec = (id: number) => setCart(c => c.map(x => x.productId === id ? { ...x, qty: x.qty - 1 } : x).filter(x => x.qty > 0));
  const removeItem = (id: number) => setCart(c => c.filter(x => x.productId !== id));

  const doCheckout = async () => {
    if (!cart.length || saving) return;
    if (pay === 'tunai' && tunaiNum < total) return;
    setSaving(true);
    try {
      const tx = await checkout(cart, pay);
      setChange(pay === 'tunai' ? tunaiNum - tx.total : 0);
      setPaid(pay === 'tunai' ? tunaiNum : tx.total);
      setReceipt(tx);
      setCart([]);
      setTunai('');
      setCartOpen(false);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Transaksi gagal disimpan.', 'err');
    } finally {
      setSaving(false);
    }
  };

  const cartBody = (
    <>
      <ul className="flex-1 divide-y divide-[hsl(var(--border))] overflow-y-auto">
        {cart.length === 0 && (
          <li className="flex h-full flex-col items-center justify-center gap-2 py-10 text-center">
            <ShoppingCart size={26} className="text-[hsl(var(--muted-foreground))]" />
            <p className="text-[13px] text-[hsl(var(--muted-foreground))]">Keranjang kosong.<br />Ketuk produk untuk menambahkan.</p>
          </li>
        )}
        {cart.map(c => {
          const p = products.find(x => x.id === c.productId)!;
          return (
            <li key={c.productId} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-medium">{c.name}</p>
                <p className="tnum text-[12px] text-[hsl(var(--muted-foreground))]">{rupiah(c.price)} · stok {angka(p.stock)}</p>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => dec(c.productId)} aria-label={`Kurangi ${c.name}`}
                  className="press grid size-9 place-items-center rounded-[8px] border border-[hsl(var(--border))] hover:bg-black/[0.04]"><Minus size={14} /></button>
                <span className="tnum w-7 text-center text-[14px] font-semibold">{c.qty}</span>
                <button onClick={() => add(c.productId)} disabled={c.qty >= p.stock} aria-label={`Tambah ${c.name}`}
                  className="press grid size-9 place-items-center rounded-[8px] border border-[hsl(var(--border))] hover:bg-black/[0.04] disabled:opacity-35"><Plus size={14} /></button>
              </div>
              <p className="tnum w-24 text-right text-[13.5px] font-semibold">{rupiah(c.qty * c.price)}</p>
              <button onClick={() => removeItem(c.productId)} aria-label={`Hapus ${c.name}`}
                className="press grid size-9 place-items-center rounded-[8px] text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--destructive)/0.08)] hover:text-[hsl(var(--destructive))]"><Trash2 size={15} /></button>
            </li>
          );
        })}
      </ul>

      <div className="border-t hairline pt-3">
        <p className="micro-label mb-2">Pembayaran</p>
        <div className="mb-3 grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Metode pembayaran">
          {PAY_METHODS.map(m => (
            <button key={m} role="radio" aria-checked={pay === m} onClick={() => setPay(m)}
              className={cx('press min-h-[40px] rounded-[9px] border text-[12px] font-semibold',
                pay === m ? 'border-[hsl(var(--primary))] bg-[hsl(var(--accent))] text-[hsl(var(--accent-foreground))]' : 'border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] hover:bg-black/[0.04]')}>
              {PAY_LABEL[m]}
            </button>
          ))}
        </div>
        {pay === 'tunai' && (
          <div className="mb-3">
            <label htmlFor="tunai" className="micro-label mb-1 block">Uang diterima</label>
            <input id="tunai" inputMode="numeric" value={tunai} onChange={e => setTunai(e.target.value.replace(/\D/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.'))}
              placeholder="0"
              className="tnum min-h-[44px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3.5 text-[15px] font-semibold outline-none focus:border-[hsl(var(--primary))]" />
            {tunaiNum > 0 && (
              <p className={cx('tnum mt-1.5 text-[13px] font-semibold', kembalian >= 0 ? 'text-[hsl(var(--success))]' : 'text-[hsl(var(--destructive))]')}>
                {kembalian >= 0 ? `Kembalian ${rupiah(kembalian)}` : `Kurang ${rupiah(-kembalian)}`}
              </p>
            )}
          </div>
        )}
        <div className="flex items-center justify-between py-1.5">
          <p className="text-[13px] text-[hsl(var(--muted-foreground))]">{itemCount} item</p>
          <p className="tnum text-[20px] font-bold">{rupiah(total)}</p>
        </div>
        <button onClick={doCheckout} disabled={saving || !cart.length || (pay === 'tunai' && tunaiNum < total)}
          className="press mt-1 min-h-[48px] w-full rounded-[11px] bg-[hsl(var(--primary))] text-[15px] font-bold text-white hover:bg-[hsl(214_100%_40%)] disabled:cursor-not-allowed disabled:opacity-40">
          {saving ? 'Menyimpan…' : `Bayar ${total > 0 ? `· ${rupiah(total)}` : ''}`}
        </button>
      </div>
    </>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      {/* Daftar produk */}
      <div className="min-w-0">
        <div className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cari produk atau SKU…" aria-label="Cari produk"
              className="min-h-[46px] w-full rounded-[11px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] pl-10 pr-4 text-[14.5px] outline-none focus:border-[hsl(var(--primary))]" />
          </div>
        </div>
        <div className="mb-4 flex min-w-0 max-w-full gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Kategori">
          {cats.map(c => (
            <button key={c} role="tab" aria-selected={cat === c} onClick={() => setCat(c)}
              className={cx('press min-h-[38px] shrink-0 rounded-full border px-3.5 text-[13px] font-semibold',
                cat === c ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-white' : 'border-[hsl(var(--border))] bg-[hsl(var(--card))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]')}>
              {c}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
          {shown.map((p, i) => {
            const habis = p.stock <= 0;
            const menipis = !habis && (p.status === 'kritis' || p.status === 'perlu');
            return (
              <button key={p.id} onClick={() => add(p.id)} disabled={habis}
                className={cx('card-surface press anim-in p-3.5 text-left disabled:cursor-not-allowed disabled:opacity-50',
                  i < 4 ? '' : i < 8 ? 'anim-in-d1' : 'anim-in-d2',
                  !habis && 'hover:border-[hsl(var(--primary)/0.5)] hover:shadow-[0_6px_20px_-8px_hsl(214_100%_45%/0.3)]')}>
                <p className="micro-label !text-[10px]">{p.sku}</p>
                <p className="mt-1 line-clamp-2 min-h-[40px] text-[13.5px] font-semibold leading-snug">{p.name}</p>
                <p className="tnum mt-1.5 text-[15px] font-bold text-[hsl(var(--primary))]">{rupiah(p.price)}</p>
                <p className={cx('tnum mt-1 text-[11.5px] font-medium',
                  habis ? 'text-[hsl(var(--destructive))]' : menipis ? 'text-[hsl(var(--warning))]' : 'text-[hsl(var(--muted-foreground))]')}>
                  {habis ? 'Stok habis' : `Stok ${angka(p.stock)}${menipis ? ' · menipis' : ''}`}
                </p>
              </button>
            );
          })}
          {shown.length === 0 && (
            <div className="col-span-full rounded-[14px] border border-dashed border-[hsl(var(--border))] py-14 text-center text-[13.5px] text-[hsl(var(--muted-foreground))]">
              Tidak ada produk yang cocok dengan “{q}”.
            </div>
          )}
        </div>
      </div>

      {/* Keranjang desktop */}
      <aside className="card-surface sticky top-6 hidden h-[calc(100dvh-140px)] flex-col p-4 lg:flex">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-[16px] font-bold tracking-tight">Keranjang</h2>
          <span className="tnum rounded-full bg-[hsl(var(--secondary))] px-2.5 py-0.5 text-[12px] font-semibold">{itemCount} item</span>
        </div>
        {cartBody}
      </aside>

      {/* Tombol keranjang mobile */}
      <button onClick={() => setCartOpen(true)}
        className="press fixed bottom-[76px] right-4 z-40 flex min-h-[52px] items-center gap-2.5 rounded-full bg-[hsl(var(--primary))] pl-4 pr-5 text-[14.5px] font-bold text-white shadow-[0_10px_28px_-8px_hsl(214_100%_45%/0.6)] lg:hidden"
        style={{ marginBottom: 'env(safe-area-inset-bottom)' }} aria-label={`Buka keranjang, ${itemCount} item`}>
        <ShoppingCart size={18} />
        {itemCount > 0 ? `${itemCount} · ${rupiah(total)}` : 'Keranjang'}
      </button>

      {/* Sheet keranjang mobile */}
      {cartOpen && (
        <Portal>
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Keranjang">
          <div className="absolute inset-0 bg-black/35" onClick={() => setCartOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-[20px] bg-[hsl(var(--card))] p-4 shadow-2xl anim-in"
            style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[16px] font-bold">Keranjang · {itemCount} item</h2>
              <button onClick={() => setCartOpen(false)} aria-label="Tutup keranjang"
                className="press grid size-10 place-items-center rounded-[10px] hover:bg-black/[0.05]"><X size={18} /></button>
            </div>
            {cartBody}
          </div>
        </div>
        </Portal>
      )}

      {/* Struk */}
      {receipt && (
        <Portal>
        <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true" aria-label="Struk pembayaran">
          <div className="absolute inset-0 bg-black/40" onClick={() => setReceipt(null)} />
          <div className="anim-in relative max-h-[calc(100dvh-2rem)] w-full max-w-[380px] overflow-y-auto rounded-[18px] bg-[hsl(var(--card))] p-6 shadow-2xl">
            <div className="mb-4 flex flex-col items-center text-center">
              <span className="grid size-12 place-items-center rounded-full bg-[hsl(var(--success)/0.12)] text-[hsl(var(--success))]"><CheckCircle2 size={26} /></span>
              <h3 className="mt-3 text-[18px] font-bold">Transaksi Berhasil</h3>
              <p className="mono mt-0.5 text-[12.5px] text-[hsl(var(--muted-foreground))]">{receipt.inv}</p>
            </div>
            <ul className="max-h-44 space-y-1.5 overflow-y-auto border-y border-dashed border-[hsl(var(--border))] py-3">
              {receipt.detail?.map(d => (
                <li key={d.productId} className="flex justify-between gap-3 text-[13px]">
                  <span className="min-w-0 flex-1 truncate">{d.qty}× {d.name}</span>
                  <span className="tnum font-medium">{rupiah(d.qty * d.price)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 space-y-1 text-[13.5px]">
              <p className="flex justify-between"><span className="text-[hsl(var(--muted-foreground))]">Metode</span><span className="font-medium">{receipt.pay}</span></p>
              <p className="flex justify-between"><span className="text-[hsl(var(--muted-foreground))]">Kasir</span><span className="font-medium">{session?.name}</span></p>
              <p className="flex justify-between text-[16px] font-bold"><span>Total</span><span className="tnum">{rupiah(receipt.total)}</span></p>
              {receipt.pay === 'Tunai' && change > 0 && (
                <p className="tnum flex justify-between text-[hsl(var(--success))]"><span>Kembalian</span><span className="font-semibold">{rupiah(change)}</span></p>
              )}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button onClick={printSoon} className="press flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border border-[hsl(var(--border))] text-[13.5px] font-semibold hover:bg-black/[0.04]">
                <Printer size={15} /> Cetak
              </button>
              <button onClick={() => setReceipt(null)} className="press min-h-[44px] rounded-[10px] bg-[hsl(var(--primary))] text-[13.5px] font-bold text-white hover:bg-[hsl(214_100%_40%)]">
                Transaksi Baru
              </button>
            </div>
          </div>
        </div>
        </Portal>
      )}
      <ReceiptPrint tx={receipt} paid={paid} change={change} />
    </div>
  );
}
