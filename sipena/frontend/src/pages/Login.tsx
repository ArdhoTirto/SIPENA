import { useState } from 'react';
import { Boxes, Eye, EyeOff, Loader2, User, Lock, ShieldCheck, ShoppingCart, Package, LayoutDashboard, KeyRound } from 'lucide-react';
import { useStore } from '../store';

const ROLES = [
  { icon: LayoutDashboard, name: 'Owner', desc: 'Dashboard & prediksi' },
  { icon: ShoppingCart, name: 'Kasir', desc: 'Transaksi penjualan' },
  { icon: Package, name: 'Gudang', desc: 'Stok & restock' },
  { icon: ShieldCheck, name: 'Admin', desc: 'Pengguna & sistem' },
];

const inputCls = 'min-h-[48px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] pl-11 text-[14.5px] outline-none transition-colors placeholder:text-[hsl(var(--muted-foreground)/0.7)] focus:border-[hsl(var(--primary))]';

export default function Login() {
  const { login } = useStore();
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!u.trim() || !p) { setErr('Isi username dan kata sandi.'); return; }
    setBusy(true); setErr(null);
    setErr(await login(u, p));
    setBusy(false);
  };

  return (
    <div className="grid min-h-[100dvh] lg:grid-cols-[1.05fr_1fr]">
      {/* Panel kiri: identitas */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[hsl(150_4%_10%)] p-10 text-white lg:flex">
        <div className="pointer-events-none absolute inset-0 opacity-[0.14]"
          style={{ backgroundImage: 'radial-gradient(circle at 78% 18%, hsl(214 100% 55%) 0, transparent 46%), radial-gradient(circle at 12% 88%, hsl(214 100% 45%) 0, transparent 40%)' }} />
        <div className="relative flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-[10px] bg-[hsl(var(--primary))]"><Boxes size={18} strokeWidth={2.2} /></span>
          <p className="text-[17px] font-bold tracking-tight">SIPENA</p>
        </div>
        <div className="relative max-w-[520px]">
          <p className="micro-label !text-white/50">Sistem Informasi Penjualan & Prediksi Stok UMKM</p>
          <h1 className="mt-4 text-[40px] font-bold leading-[1.08] tracking-[-0.03em]">
            Jualan tercatat,<br />stok terjaga, <span className="text-[hsl(214_100%_66%)]">restock terprediksi.</span>
          </h1>
          <p className="mt-5 max-w-[440px] text-[15.5px] leading-relaxed text-white/65">
            Kasir, manajemen stok, dashboard analitik, dan prediksi permintaan berbasis machine learning — terhubung dalam satu sistem untuk empat peran pengguna.
          </p>
          <ul className="mt-8 space-y-2.5 text-[14px] text-white/75">
            {['Stok berkurang otomatis setiap transaksi kasir', 'Prediksi 14 hari + safety stock + titik pesan ulang', 'Hak akses per peran dengan log audit lengkap'].map(t => (
              <li key={t} className="flex items-center gap-2.5">
                <span className="size-1.5 rounded-full bg-[hsl(214_100%_60%)]" /> {t}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-[12.5px] text-white/40">
          Data contoh: 178 ribu transaksi dataset Kaggle “Sales Orders” (harga dikonversi, kurs Rp 16.000).
        </p>
      </div>

      {/* Panel kanan: form */}
      <div className="flex flex-col px-5 py-10">
        <div className="flex flex-1 items-center justify-center">
          <div className="anim-in w-full max-w-[420px]">
            <div className="mb-8 flex items-center gap-2.5 lg:hidden">
              <span className="grid size-9 place-items-center rounded-[10px] bg-[hsl(var(--primary))] text-white"><Boxes size={18} strokeWidth={2.2} /></span>
              <div>
                <p className="text-[16px] font-bold tracking-tight">SIPENA</p>
                <p className="text-[11.5px] text-[hsl(var(--muted-foreground))]">Penjualan & Prediksi Stok UMKM</p>
              </div>
            </div>

            <div className="card-surface p-6 sm:p-8">
              <span className="grid size-11 place-items-center rounded-[12px] bg-[hsl(var(--accent))] text-[hsl(var(--primary))]">
                <KeyRound size={20} />
              </span>
              <h2 className="mt-5 text-[24px] font-bold tracking-[-0.02em]">Masuk ke SIPENA</h2>
              <p className="mt-1 text-[14px] text-[hsl(var(--muted-foreground))]">Gunakan akun yang diberikan oleh admin toko.</p>

              <form onSubmit={submit} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="u" className="micro-label mb-1.5 block">Username</label>
                  <div className="relative">
                    <User size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
                    <input id="u" value={u} onChange={e => setU(e.target.value)} autoComplete="username" autoFocus
                      placeholder="Masukkan username" className={`${inputCls} pr-3.5`} />
                  </div>
                </div>
                <div>
                  <label htmlFor="p" className="micro-label mb-1.5 block">Kata sandi</label>
                  <div className="relative">
                    <Lock size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
                    <input id="p" type={show ? 'text' : 'password'} value={p} onChange={e => setP(e.target.value)} autoComplete="current-password"
                      placeholder="Masukkan kata sandi" className={`${inputCls} pr-12`} />
                    <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                      className="press absolute right-1.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-[8px] text-[hsl(var(--muted-foreground))] hover:bg-black/[0.05]">
                      {show ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
                {err && <p role="alert" className="rounded-[9px] bg-[hsl(var(--destructive)/0.08)] px-3.5 py-2.5 text-[13px] font-medium text-[hsl(var(--destructive))]">{err}</p>}
                <button type="submit" disabled={busy}
                  className="press flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[10px] bg-[hsl(var(--primary))] text-[14.5px] font-semibold text-white hover:bg-[hsl(214_100%_40%)] disabled:opacity-60">
                  {busy && <Loader2 size={16} className="animate-spin" />}
                  {busy ? 'Memproses…' : 'Masuk'}
                </button>
              </form>
              <p className="mt-4 text-center text-[12.5px] text-[hsl(var(--muted-foreground))]">
                Lupa kata sandi? Hubungi admin untuk reset.
              </p>
            </div>

            <div className="mt-6">
              <p className="micro-label mb-2.5 text-center">Menu menyesuaikan peran Anda</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {ROLES.map(r => (
                  <div key={r.name} className="flex flex-col items-center gap-1 rounded-[12px] border border-[hsl(var(--border))] px-2 py-3 text-center">
                    <r.icon size={17} className="text-[hsl(var(--primary))]" />
                    <p className="text-[12.5px] font-semibold">{r.name}</p>
                    <p className="text-[11px] leading-tight text-[hsl(var(--muted-foreground))]">{r.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        <p className="mt-8 text-center text-[12px] text-[hsl(var(--muted-foreground))]">
          © {new Date().getFullYear()} SIPENA · Capstone Project S1 Sistem Informasi Unesa
        </p>
      </div>
    </div>
  );
}
