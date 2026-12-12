# Arsitektur SIPENA

Bahan untuk dokumen S1SI-CD-2 (spesifikasi) dan S1SI-CD-3 (perancangan).

## 1. Arsitektur sistem (3-tier + layanan ML)

```mermaid
flowchart LR
    U[Pengguna<br/>admin · owner · kasir · gudang] -->|browser| FE[Frontend SPA<br/>React + TypeScript + Tailwind]
    FE -->|REST + JWT| API[Backend API<br/>FastAPI]
    API --> SVC[Lapisan layanan<br/>inventori · impor · audit · forecast]
    SVC --> DB[(PostgreSQL / SQLite)]
    SVC --> ML[Modul ML<br/>features · train]
    ML --> ART[(Artefak model<br/>model.joblib + metadata.json)]
```

* **Frontend** adalah SPA React yang tidak mengakses database secara langsung. Semua data diambil lewat REST API dengan token JWT (tersimpan di browser, sehingga sesi bertahan saat refresh).
* Saat development, frontend berjalan di Vite (port 5173) dengan proxy `/api` ke backend. Untuk demo/produksi, hasil `npm run build` disajikan langsung oleh FastAPI, jadi cukup satu server di port 8000.
* **RBAC ditegakkan di backend** (`deps.require_roles`). Menu frontend hanya menyesuaikan tampilan.
* **Transaksi kasir bersifat atomik.** Validasi stok, pengurangan stok, mutasi stok, dan audit dikerjakan dalam satu transaksi DB dengan *row lock*.

## 2. Peran & hak akses

| Modul | admin | owner | kasir | gudang |
|---|:-:|:-:|:-:|:-:|
| Login / profil | ✔ | ✔ | ✔ | ✔ |
| Kelola pengguna | ✔ | | | |
| Kelola produk & kategori | ✔ | lihat | lihat | lihat |
| Transaksi kasir (POS) | ✔ | ✔ | ✔ | |
| Riwayat transaksi | semua | semua | milik sendiri | |
| Stok masuk & penyesuaian | ✔ | | | ✔ |
| Mutasi stok | ✔ | ✔ | | ✔ |
| Dashboard analitik | ✔ | ✔ | | |
| Prediksi per produk | ✔ | ✔ | | ✔ |
| Rekomendasi restock | ✔ | ✔ | | ✔ |
| Info model ML | ✔ | ✔ | | |
| Latih ulang model | ✔ | | | |
| Impor CSV | ✔ | ✔ | | |
| Supplier (kelola) | ✔ | lihat | | ✔ |
| Purchase Order: buat, terima, batal | ✔ | lihat | | ✔ |
| Laporan penjualan (Excel/PDF) | ✔ | ✔ | | |
| Laporan persediaan, restock, PO | ✔ | ✔ | | ✔ |
| Cetak struk kasir 80 mm | ✔ | ✔ | ✔ | |
| Pengaturan toko | ✔ | | | |
| Log audit | ✔ | | | |

## 3. ERD

```mermaid
erDiagram
    USERS ||--o{ SALES : "mencatat (kasir)"
    USERS ||--o{ STOCK_MOVEMENTS : melakukan
    USERS ||--o{ AUDIT_LOGS : memicu
    USERS ||--o{ FORECAST_RUNS : menjalankan
    CATEGORIES ||--o{ PRODUCTS : mengelompokkan
    SALES ||--|{ SALE_ITEMS : berisi
    PRODUCTS ||--o{ SALE_ITEMS : dijual
    PRODUCTS ||--o{ STOCK_MOVEMENTS : mengalami
    PRODUCTS ||--o{ FORECAST_RUNS : diramalkan
    SUPPLIERS ||--o{ PURCHASE_ORDERS : menerima
    USERS ||--o{ PURCHASE_ORDERS : membuat
    PURCHASE_ORDERS ||--|{ PURCHASE_ORDER_ITEMS : berisi
    PRODUCTS ||--o{ PURCHASE_ORDER_ITEMS : dipesan

    USERS {
        int id PK
        string username UK
        string full_name
        string password_hash
        string role
        bool is_active
        datetime created_at
    }
    CATEGORIES {
        int id PK
        string name UK
    }
    PRODUCTS {
        int id PK
        string sku UK
        string name UK
        int category_id FK
        decimal unit_price
        decimal cost_price
        int stock
        int lead_time_days
        bool is_active
    }
    SALES {
        int id PK
        string invoice_no UK
        datetime sale_date
        int cashier_id FK
        decimal total_amount
        string payment_method
        string source
    }
    SALE_ITEMS {
        int id PK
        int sale_id FK
        int product_id FK
        int quantity
        decimal unit_price
        decimal subtotal
    }
    STOCK_MOVEMENTS {
        int id PK
        int product_id FK
        string movement_type
        int quantity
        int stock_after
        string reference
        string note
        int user_id FK
        datetime created_at
    }
    FORECAST_RUNS {
        int id PK
        int product_id FK
        int user_id FK
        string model_version
        int horizon_days
        float total_pred_qty
        float safety_stock
        float reorder_point
        int suggested_order_qty
        json points
    }
    AUDIT_LOGS {
        int id PK
        int user_id FK
        string action
        string entity
        string entity_id
        text detail
        datetime created_at
    }
    SUPPLIERS {
        int id PK
        string name UK
        string contact_person
        string phone
        string email
        string address
        bool is_active
    }
    PURCHASE_ORDERS {
        int id PK
        string po_number UK
        int supplier_id FK
        string status
        datetime order_date
        datetime expected_date
        decimal total_amount
        int created_by FK
        datetime closed_at
    }
    PURCHASE_ORDER_ITEMS {
        int id PK
        int po_id FK
        int product_id FK
        int qty_ordered
        int qty_received
        decimal unit_cost
    }
    STORE_SETTINGS {
        int id PK
        string store_name
        string address
        string phone
        string receipt_footer
    }
```

## 4. Daftar endpoint API

Dokumentasi interaktif lengkap tersedia di `http://localhost:8000/docs` (Swagger).

| Metode | Endpoint | Fungsi |
|---|---|---|
| POST | `/api/auth/login` | Login, menghasilkan token JWT |
| GET | `/api/auth/me` | Profil pengguna aktif |
| GET/POST/PATCH | `/api/users` | Kelola pengguna (admin) |
| GET/POST | `/api/categories` | Kategori |
| GET/POST/PATCH | `/api/products` | Produk |
| POST/GET | `/api/sales` | Transaksi kasir & riwayat |
| POST | `/api/inventory/stock-in` | Stok masuk |
| POST | `/api/inventory/adjust` | Penyesuaian / opname |
| GET | `/api/inventory/movements` | Mutasi stok |
| GET | `/api/analytics/range`, `/overview` | KPI & grafik dashboard |
| GET | `/api/forecast/{product_id}` | Prediksi per produk + insight |
| GET | `/api/forecast/restock` | Rekomendasi restock semua produk |
| GET/POST | `/api/forecast/model`, `/model/retrain` | Info & latih ulang model |
| POST | `/api/imports/sales` | Impor CSV dengan pemetaan kolom |
| GET | `/api/audit-logs` | Log audit |
| GET/POST/PATCH | `/api/suppliers` | Supplier |
| GET/POST | `/api/purchase-orders` | Daftar & buat PO |
| POST | `/api/purchase-orders/{id}/receive` | Terima barang (boleh sebagian), stok bertambah |
| POST | `/api/purchase-orders/{id}/cancel` | Batalkan PO |
| GET | `/api/reports/{sales\|inventory\|restock\|purchase-orders}?format=xlsx\|pdf` | Ekspor laporan |
| GET/PUT | `/api/settings` | Pengaturan toko (struk & kop laporan) |

## 5. Modul ML: perubahan dari versi studi independen

| Aspek | Versi lama | Versi SIPENA |
|---|---|---|
| Unit data | Agregasi per (tanggal, harga) | Deret harian per produk; hari tanpa penjualan = 0 |
| Fitur | Harga + kalender | Harga + kalender + lag (1, 7, 14) + rolling mean/std |
| Validasi | `train_test_split` acak (bocor waktu) | *Rolling-origin backtest*: 6 fold × 14 hari |
| Evaluasi | Prediksi 1 langkah | Peramalan **rekursif** 14 hari (sesuai pemakaian nyata) |
| Pembanding | Antar model ML saja | Ditambah baseline rata-rata 28 hari |
| Penyesuaian skala | *Auto-calibration* manual | Tidak diperlukan, karena fitur lag sudah mengikuti skala data |
| Hari berjalan | — | Hari ini (belum lengkap) tidak dipakai untuk latih/prediksi agar lag tidak jatuh |
| Ketidakpastian | Tidak ada | Pita interval ±1,28 × RMSE backtest per produk |
| Konsistensi | Fitur latih ≠ fitur aplikasi | Satu modul `ml/features.py` dipakai untuk latih dan inferensi |
| Keluaran | Grafik prediksi | Prediksi + safety stock + titik pesan ulang + saran pesan |

**Hasil pada data Kaggle (WAPE, makin kecil makin baik):** Linear Regression 17,86% · XGBoost 17,91% · Random Forest 18,04% · Baseline MA-28 18,36%. Model ML hanya sedikit lebih baik daripada baseline, karena permintaan harian per produk pada data ini didominasi fluktuasi acak. Temuan ini menjadi bahan analisis di CD-5.

**Rumus restock:** SS = z·σ·√L (z = 1,65 untuk tingkat layanan 95%; σ = simpangan baku permintaan 28 hari; L = lead time). ROP = μ·L + SS. Jika stok ≤ ROP, saran pesan = Σprediksi(horizon) + SS − stok.

## 6. Pemetaan ke kriteria *Complex Information System Problem*

* **Poin 1 (wajib):** arsitektur 3-tier, basis data relasional, rekayasa perangkat lunak, dan proses bisnis penjualan-stok.
* **Multi-stakeholder (poin 6):** 4 peran dengan kebutuhan yang berbeda.
* **Integrasi tinggi (poin 7):** transaksi → stok → analitik → prediksi → rekomendasi restock → purchase order → penerimaan barang → stok, membentuk satu siklus.
* **Pemodelan abstraksi (poin 3):** pemilihan model ML berbasis evaluasi, ditambah alternatif arsitektur di bawah.

## 7. Alternatif arsitektur untuk *decision matrix* CD-3

| Alternatif | Ringkasan |
|---|---|
| **A. React (SPA) + FastAPI + PostgreSQL** (terpilih) | Frontend & backend terpisah lewat REST API; UI responsif (desktop & mobile); ML Python terintegrasi di backend |
| B. Streamlit + FastAPI + PostgreSQL | Satu bahasa (Python) dan cepat dibuat, tetapi tata letak kaku, kurang cocok untuk kasir di ponsel, sesi hilang saat refresh |
| C. Django monolit (template + ORM) | Admin & auth bawaan, tetapi UI interaktif dan integrasi ML kurang fleksibel |
| D. Laravel (PHP) + layanan ML Python terpisah | Umum untuk web, tetapi 2 bahasa backend dan integrasi antarlayanan lebih rumit |

Catatan: versi awal SIPENA memakai Streamlit (alternatif B), lalu diganti React karena keterbatasan di atas. Perbandingan ini bisa menjadi bahan *decision matrix* yang nyata.

Kriteria yang bisa dipakai: kemudahan integrasi ML, waktu pengembangan, keamanan (auth/RBAC), performa, biaya hosting, dan kesesuaian dengan keahlian tim.

## 8. Alur pengadaan (Purchase Order)

```mermaid
stateDiagram-v2
    [*] --> ORDERED: Buat PO (manual / dari rekomendasi restock)
    ORDERED --> PARTIAL: Terima sebagian
    ORDERED --> RECEIVED: Terima semua
    PARTIAL --> PARTIAL: Terima lagi (masih ada sisa)
    PARTIAL --> RECEIVED: Sisa diterima
    ORDERED --> CANCELLED: Batalkan
    PARTIAL --> CANCELLED: Batalkan sisa
    RECEIVED --> [*]
    CANCELLED --> [*]
```

Setiap penerimaan menambah stok dan tercatat di `stock_movements` (jenis `IN`, referensi = nomor PO), sehingga stok selalu bisa ditelusuri ke dokumen pembeliannya.
