import { createPortal } from 'react-dom';
import { useStore, type Tx } from '../store';
import { rupiah, tglFull, jamMenit } from '../lib/format';

/** Struk thermal 80 mm. Tidak terlihat di layar; hanya muncul saat window.print(). */
export function ReceiptPrint({ tx, paid, change }: { tx: Tx | null; paid?: number; change?: number }) {
  const { settings } = useStore();
  if (!tx) return null;
  const line = '-'.repeat(42);
  return createPortal(
    <div className="print-root" aria-hidden="true">
      <div className="receipt">
        <p className="r-center r-bold r-lg">{settings.store_name}</p>
        {settings.address && <p className="r-center">{settings.address}</p>}
        {settings.phone && <p className="r-center">Telp. {settings.phone}</p>}
        <p>{line}</p>
        <p className="r-row"><span>No</span><span>{tx.inv}</span></p>
        <p className="r-row"><span>Tanggal</span><span>{tglFull(tx.date)} {jamMenit(tx.date)}</span></p>
        <p className="r-row"><span>Kasir</span><span>{tx.cashier}</span></p>
        <p>{line}</p>
        {tx.detail.map(d => (
          <div key={d.productId} className="r-item">
            <p>{d.name}</p>
            <p className="r-row"><span>{d.qty} x {rupiah(d.price)}</span><span>{rupiah(d.qty * d.price)}</span></p>
          </div>
        ))}
        <p>{line}</p>
        <p className="r-row"><span>Jumlah item</span><span>{tx.items}</span></p>
        <p className="r-row r-bold r-lg"><span>TOTAL</span><span>{rupiah(tx.total)}</span></p>
        <p className="r-row"><span>Bayar ({tx.pay})</span><span>{rupiah(paid && paid > 0 ? paid : tx.total)}</span></p>
        {!!change && change > 0 && <p className="r-row"><span>Kembalian</span><span>{rupiah(change)}</span></p>}
        <p>{line}</p>
        {settings.receipt_footer && <p className="r-center">{settings.receipt_footer}</p>}
        <p className="r-center r-small">Dicetak oleh SIPENA</p>
      </div>
    </div>,
    document.body,
  );
}

/** Cetak struk: tunggu struk ter-render dulu, baru buka dialog cetak browser. */
export function printSoon() {
  setTimeout(() => window.print(), 80);
}
