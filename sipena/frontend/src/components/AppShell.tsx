import { type ReactNode, useState } from 'react';
import {
  LayoutDashboard, ShoppingCart, Package, TrendingUp, ClipboardList, History,
  Tags, Users, ShieldCheck, LogOut, Menu, X, Boxes, BrainCircuit, FileUp, Truck, FileBarChart, Settings,
} from 'lucide-react';
import { useStore, ROLE_LABEL, type Role } from '../store';
import { cx } from '../lib/format';

interface NavItem { id: string; label: string; icon: typeof LayoutDashboard }

const MENU: Record<Role, { section: string; items: NavItem[] }[]> = {
  admin: [
    { section: 'Ringkasan', items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
    { section: 'Operasional', items: [
      { id: 'kasir', label: 'Kasir', icon: ShoppingCart },
      { id: 'riwayat', label: 'Riwayat Transaksi', icon: History },
      { id: 'stok', label: 'Stok & Gudang', icon: Package },
      { id: 'pembelian', label: 'Pembelian', icon: Truck },
    ]},
    { section: 'Analitik', items: [
      { id: 'prediksi', label: 'Prediksi & Restock', icon: TrendingUp },
      { id: 'model', label: 'Model ML', icon: BrainCircuit },
      { id: 'laporan', label: 'Laporan', icon: FileBarChart },
    ]},
    { section: 'Administrasi', items: [
      { id: 'produk', label: 'Produk', icon: Tags },
      { id: 'impor', label: 'Impor Data', icon: FileUp },
      { id: 'pengaturan', label: 'Pengaturan Toko', icon: Settings },
      { id: 'pengguna', label: 'Pengguna', icon: Users },
      { id: 'audit', label: 'Log Audit', icon: ShieldCheck },
    ]},
  ],
  owner: [
    { section: 'Ringkasan', items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
    { section: 'Analitik', items: [
      { id: 'prediksi', label: 'Prediksi & Restock', icon: TrendingUp },
      { id: 'model', label: 'Model ML', icon: BrainCircuit },
      { id: 'laporan', label: 'Laporan', icon: FileBarChart },
    ]},
    { section: 'Operasional', items: [
      { id: 'riwayat', label: 'Riwayat Transaksi', icon: History },
      { id: 'pembelian', label: 'Pembelian', icon: Truck },
      { id: 'kasir', label: 'Kasir', icon: ShoppingCart },
      { id: 'produk', label: 'Produk', icon: Tags },
      { id: 'impor', label: 'Impor Data', icon: FileUp },
    ]},
  ],
  kasir: [
    { section: 'Penjualan', items: [
      { id: 'kasir', label: 'Kasir', icon: ShoppingCart },
      { id: 'riwayat', label: 'Riwayat Transaksi', icon: History },
      { id: 'produk', label: 'Daftar Produk', icon: Tags },
    ]},
  ],
  gudang: [
    { section: 'Gudang', items: [
      { id: 'stok', label: 'Stok & Gudang', icon: Package },
      { id: 'pembelian', label: 'Pembelian', icon: Truck },
      { id: 'restock', label: 'Rekomendasi Restock', icon: TrendingUp },
      { id: 'laporan', label: 'Laporan', icon: FileBarChart },
      { id: 'produk', label: 'Daftar Produk', icon: Tags },
    ]},
  ],
};

const MOBILE_MAIN: Record<Role, string[]> = {
  admin: ['dashboard', 'kasir', 'stok', 'prediksi'],
  owner: ['dashboard', 'prediksi', 'riwayat', 'produk'],
  kasir: ['kasir', 'riwayat', 'produk'],
  gudang: ['stok', 'pembelian', 'restock'],
};

function findItem(role: Role, id: string): NavItem | undefined {
  for (const sec of MENU[role]) for (const it of sec.items) if (it.id === id) return it;
  return undefined;
}

export default function AppShell({ children }: { children: ReactNode }) {
  const { session, logout, page, setPage, products, model, settings } = useStore();
  const [drawer, setDrawer] = useState(false);
  if (!session) return null;
  const role = session.role;
  const menu = MENU[role];
  const needRestock = products.filter(p => p.status === 'kritis' || p.status === 'perlu').length;
  const today = new Date();
  const tgl = today.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const go = (id: string) => { setPage(id); setDrawer(false); };

  const navContent = (
    <nav className="flex-1 overflow-y-auto px-3 pb-6 pt-2">
      {menu.map(sec => (
        <div key={sec.section} className="mt-4 first:mt-1">
          <p className="micro-label px-3 pb-2">{sec.section}</p>
          <ul className="space-y-0.5">
            {sec.items.map(it => {
              const active = page === it.id || (it.id === 'prediksi' && page === 'restock' && role !== 'gudang');
              const Icon = it.icon;
              return (
                <li key={it.id}>
                  <button
                    onClick={() => go(it.id)}
                    aria-current={active ? 'page' : undefined}
                    className={cx(
                      'press flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 text-[14px] font-medium',
                      active
                        ? 'bg-[hsl(var(--accent))] text-[hsl(var(--accent-foreground))]'
                        : 'text-[hsl(var(--foreground)/0.72)] hover:bg-black/[0.04] hover:text-[hsl(var(--foreground))]'
                    )}
                  >
                    <Icon size={17} strokeWidth={active ? 2.2 : 1.8} />
                    <span className="flex-1 text-left">{it.label}</span>
                    {(it.id === 'prediksi' || (it.id === 'restock' && role === 'gudang')) && needRestock > 0 && (
                      <span className="tnum rounded-full bg-[hsl(var(--warning)/0.12)] px-1.5 py-0.5 text-[11px] font-semibold text-[hsl(var(--warning))]">
                        {needRestock}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-[100dvh]">
      {/* Sidebar desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[240px] flex-col border-r hairline bg-[hsl(var(--card))] lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b hairline px-5">
          <span className="grid size-8 place-items-center rounded-[9px] bg-[hsl(var(--primary))] text-white">
            <Boxes size={17} strokeWidth={2.2} />
          </span>
          <div className="leading-tight">
            <p className="text-[15px] font-bold tracking-tight">SIPENA</p>
            <p className="max-w-[160px] truncate text-[11px] text-[hsl(var(--muted-foreground))]">{settings.store_name}</p>
          </div>
        </div>
        {navContent}
        <div className="border-t hairline p-3">
          <div className="flex items-center gap-3 rounded-[10px] px-2 py-1.5">
            <span className="grid size-9 place-items-center rounded-full bg-[hsl(var(--secondary))] text-[13px] font-bold uppercase">
              {session.name.slice(0, 1)}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[13.5px] font-semibold">{session.name}</p>
              <p className="text-[12px] text-[hsl(var(--muted-foreground))]">{ROLE_LABEL[role]}</p>
            </div>
            <button onClick={logout} title="Keluar" aria-label="Keluar"
              className="press grid size-9 place-items-center rounded-[9px] text-[hsl(var(--muted-foreground))] hover:bg-black/[0.05] hover:text-[hsl(var(--destructive))]">
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      {/* Header mobile */}
      <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b hairline bg-[hsl(var(--card)/0.92)] px-4 backdrop-blur-md lg:hidden"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <span className="grid size-7 place-items-center rounded-[8px] bg-[hsl(var(--primary))] text-white">
          <Boxes size={15} strokeWidth={2.2} />
        </span>
        <p className="flex-1 text-[15px] font-bold tracking-tight">SIPENA</p>
        <span className="rounded-full bg-[hsl(var(--secondary))] px-2.5 py-1 text-[11.5px] font-semibold">{ROLE_LABEL[role]}</span>
        <button onClick={() => setDrawer(true)} aria-label="Buka menu"
          className="press grid size-10 place-items-center rounded-[10px] hover:bg-black/[0.05]">
          <Menu size={19} />
        </button>
      </header>

      {/* Drawer mobile (menu lengkap) */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/35" onClick={() => setDrawer(false)} />
          <div className="anim-in absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col bg-[hsl(var(--card))] shadow-xl">
            <div className="flex h-14 items-center justify-between border-b hairline px-4">
              <p className="text-[14px] font-bold">Menu</p>
              <button onClick={() => setDrawer(false)} aria-label="Tutup menu"
                className="press grid size-10 place-items-center rounded-[10px] hover:bg-black/[0.05]">
                <X size={18} />
              </button>
            </div>
            {navContent}
            <div className="border-t hairline p-3">
              <button onClick={logout}
                className="press flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 text-[14px] font-medium text-[hsl(var(--destructive))] hover:bg-[hsl(var(--destructive)/0.07)]">
                <LogOut size={17} /> Keluar ({session.name})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Kolom utama */}
      <div className="lg:pl-[240px]">
        <div className="mx-auto hidden max-w-[1240px] items-end justify-between px-8 pt-7 lg:flex">
          <div>
            <p className="micro-label">{tgl}</p>
            <h1 className="mt-1 text-[26px] font-bold leading-tight tracking-[-0.02em]">
              {findItem(role, page)?.label ?? (page === 'restock' ? 'Rekomendasi Restock' : 'Dashboard')}
            </h1>
          </div>
          {model && (
            <p className="flex items-center gap-2 text-[13px] text-[hsl(var(--muted-foreground))]">
              <BrainCircuit size={15} />
              Model ML <span className="mono font-medium text-[hsl(var(--foreground))]">{model.version}</span>
            </p>
          )}
        </div>
        <main className="mx-auto max-w-[1240px] px-4 pb-28 pt-4 sm:px-6 lg:px-8 lg:pb-12 lg:pt-5">
          {children}
        </main>
      </div>

      {/* Bottom nav mobile */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t hairline bg-[hsl(var(--card)/0.94)] backdrop-blur-md lg:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} aria-label="Navigasi utama">
        <div className="flex">
          {MOBILE_MAIN[role].map(id => {
            const it = findItem(role, id)!;
            const active = page === id;
            const Icon = it.icon;
            return (
              <button key={id} onClick={() => go(id)} aria-current={active ? 'page' : undefined}
                className={cx('press flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium',
                  active ? 'text-[hsl(var(--primary))]' : 'text-[hsl(var(--muted-foreground))]')}>
                <Icon size={19} strokeWidth={active ? 2.3 : 1.8} />
                {it.label.split(' ')[0]}
              </button>
            );
          })}
          <button onClick={() => setDrawer(true)}
            className="press flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium text-[hsl(var(--muted-foreground))]">
            <ClipboardList size={19} strokeWidth={1.8} />
            Menu
          </button>
        </div>
      </nav>
    </div>
  );
}
