import { StoreProvider, useStore } from './store';
import AppShell from './components/AppShell';
import { Loading, Toasts } from './components/Status';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Kasir from './pages/Kasir';
import Stok from './pages/Stok';
import Prediksi from './pages/Prediksi';
import Produk from './pages/Produk';
import Riwayat from './pages/Riwayat';
import Impor from './pages/Impor';
import Pembelian from './pages/Pembelian';
import Laporan from './pages/Laporan';
import Pengaturan from './pages/Pengaturan';
import { Pengguna, Audit } from './pages/Admin';

function Main() {
  const { booting, session, page } = useStore();
  if (booting) return <Loading text="Menyiapkan SIPENA…" className="min-h-[100dvh]" />;
  if (!session) return <Login />;
  const role = session.role;
  const isAdmin = role === 'admin';
  const canManage = role === 'admin' || role === 'owner';

  const renderPage = () => {
    switch (page) {
      case 'kasir': return role !== 'gudang' ? <Kasir key="kasir" /> : <Stok key="stok" />;
      case 'riwayat': return <Riwayat key="riwayat" />;
      case 'stok': return <Stok key="stok" />;
      case 'prediksi': return <Prediksi key="prediksi" />;
      case 'restock': return <Prediksi key="restock" initialTab="restock" />;
      case 'model': return canManage ? <Prediksi key="model" initialTab="model" /> : <Dashboard key="dash" />;
      case 'produk': return <Produk key="produk" />;
      case 'impor': return canManage ? <Impor key="impor" /> : <Dashboard key="dash" />;
      case 'pembelian': return role !== 'kasir' ? <Pembelian key="pembelian" /> : <Kasir key="kasir" />;
      case 'laporan': return role !== 'kasir' ? <Laporan key="laporan" /> : <Kasir key="kasir" />;
      case 'pengaturan': return isAdmin ? <Pengaturan key="pengaturan" /> : <Dashboard key="dash" />;
      case 'pengguna': return isAdmin ? <Pengguna key="pengguna" /> : <Dashboard key="dash" />;
      case 'audit': return isAdmin ? <Audit key="audit" /> : <Dashboard key="dash" />;
      default: return role === 'kasir' ? <Kasir key="kasir" /> : role === 'gudang' ? <Stok key="stok" /> : <Dashboard key="dash" />;
    }
  };
  return <AppShell>{renderPage()}</AppShell>;
}

export default function App() {
  return (
    <StoreProvider>
      <Main />
      <Toasts />
    </StoreProvider>
  );
}
