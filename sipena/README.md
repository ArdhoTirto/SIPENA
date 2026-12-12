# SIPENA: Sistem Informasi Penjualan & Prediksi Stok UMKM

Pengembangan dari studi independen *"Implementasi Machine Learning untuk Prediksi Penjualan Barang dalam Aplikasi Interaktif Berbasis Streamlit"* (Devina Maharani dkk., Celerates 2025). Aplikasi dashboard prediksi itu dikembangkan menjadi sistem informasi utuh:

* **Kasir (POS)** dengan stok otomatis berkurang
* **Manajemen stok**: stok masuk, opname, dan mutasi
* **Dashboard analitik** penjualan
* **Prediksi permintaan** per produk dan **rekomendasi restock**
* **Pembelian**: supplier dan purchase order dengan penerimaan barang bertahap (stok bertambah otomatis)
* **Laporan Excel & PDF**: penjualan, persediaan, rekomendasi restock, purchase order
* **Struk kasir thermal 80 mm** (cetak & cetak ulang) dengan identitas toko yang bisa diatur admin
* **Login + 4 peran (RBAC)**, log audit, dan impor CSV

Arsitektur, ERD, daftar API, dan perubahan model ML dijelaskan di [`docs/ARSITEKTUR.md`](docs/ARSITEKTUR.md).

## Struktur

```
sipena/
├── backend/            FastAPI + SQLAlchemy (REST API + model ML)
│   ├── app/            main, models (skema DB), schemas, security, routers/, services/
│   ├── ml/             features.py (rekayasa fitur), train.py (latih + evaluasi)
│   ├── scripts/seed.py data awal + akun demo + latih model
│   └── tests/          pytest (35 test)
├── frontend/           React + TypeScript + Tailwind (Vite)
│   └── src/            api.ts (klien API), store.tsx (state), pages/, components/
├── data/sales_data.csv dataset Kaggle "Sales Orders"
├── docs/ARSITEKTUR.md
├── Dockerfile          build frontend + backend dalam satu image
└── docker-compose.yml  PostgreSQL + aplikasi
```

## Kebutuhan

* **Python 3.11–3.13** (Anaconda boleh)
* **Node.js 20 LTS atau lebih baru**, dari https://nodejs.org (pilih versi LTS). Setelah install, cek dengan `node -v`.

## Persiapan (sekali saja)

Contoh di bawah memakai **Anaconda Prompt**. Ganti `D:\SIPENA\sipena` dengan lokasi folder Anda.

```bat
:: 1. Backend
cd /d D:\SIPENA\sipena
conda create -n sipena python=3.12 -y
conda activate sipena
pip install -r backend\requirements.txt
cd backend
python -m scripts.seed          :: ±30-60 detik: impor 178 rb transaksi + latih model

:: 2. Frontend
cd ..\frontend
npm install                     :: ±1-2 menit
```

## Menjalankan

### Cara A: development (2 jendela, perubahan kode langsung terlihat)

**Jendela 1, backend:**
```bat
conda activate sipena
cd /d D:\SIPENA\sipena\backend
uvicorn app.main:app --reload
```

**Jendela 2, frontend:**
```bat
cd /d D:\SIPENA\sipena\frontend
npm run dev
```

Lalu buka **http://localhost:5173**.

### Cara B: demo / presentasi (1 server)

```bat
cd /d D:\SIPENA\sipena\frontend
npm run build                   :: sekali, ulangi bila kode frontend berubah
conda activate sipena
cd ..\backend
uvicorn app.main:app
```

Lalu buka **http://localhost:8000**. Dokumentasi API tersedia di **http://localhost:8000/docs**.

### Cara C: Docker (PostgreSQL)

```bash
docker compose up --build       # http://localhost:8000
```

### Deploy online gratis

Gunakan Render (aplikasi) + Neon (database). Panduan langkah demi langkah ada di [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Akun demo

Masukkan username dan kata sandi secara manual di halaman login. Akun dibuat oleh seed; segera ganti kata sandinya lewat menu Pengguna bila dipakai di luar demo.

| Peran | Username / password | Akses utama |
|---|---|---|
| Admin | `admin` / `admin123` | Semua menu, termasuk pengguna, model ML, impor, pengaturan toko, dan audit |
| Owner | `owner` / `owner123` | Dashboard, prediksi, model ML, laporan, riwayat, kasir, impor, lihat pembelian |
| Kasir | `kasir` / `kasir123` | Kasir, riwayat transaksi sendiri, daftar produk |
| Gudang | `gudang` / `gudang123` | Stok masuk, opname, pembelian (supplier & PO), rekomendasi restock, laporan stok |

## Pengujian

```bat
cd backend
python -m pytest -q
```

## Catatan data

* Harga dalam dataset dikonversi dari USD ke Rupiah dengan kurs asumsi **Rp 16.000**.
* Tanggal digeser supaya riwayat berakhir kemarin dan bersambung dengan transaksi kasir hari ini. Jika ingin tanggal asli 2019, jalankan `python -m scripts.seed --reset --no-shift`.
* Transaksi hari berjalan (hari ini) tidak dipakai untuk prediksi dan pelatihan, karena harinya belum lengkap.
* Untuk mengulang database dari awal: `python -m scripts.seed --reset`.
