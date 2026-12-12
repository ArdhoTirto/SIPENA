"""Isi database awal: pengguna demo, master produk, riwayat penjualan, stok awal, model ML.

Jalankan dari folder backend/:
    python -m scripts.seed                 # data Kaggle digeser agar berakhir kemarin
    python -m scripts.seed --no-shift      # tanggal asli 2019
    python -m scripts.seed --reset         # hapus database lalu isi ulang

Catatan data:
* Sumber: Kaggle "Sales Orders" (ritel elektronik AS, 2019) -- sama dengan studi independen.
* Harga dikonversi ke Rupiah dengan kurs tetap USD_TO_IDR (asumsi, untuk konteks UMKM).
* Tanggal digeser agar riwayat berakhir kemarin dan bersambung dengan transaksi kasir
  hari ini. Akibatnya label bulan/hari bergeser dari data asli (pola musiman tetap).
"""
import argparse
import math
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

from app.config import BASE_DIR, settings
from app.database import Base, SessionLocal, engine, init_db
from app.models import MovementType, Product, Role, StoreSetting, Supplier, User
from app.security import hash_password
from app.timeutil import today as local_today
from app.services.importer import clean_frame, import_sales
from app.services.inventory import apply_movement
from ml.train import train_from_db

CSV = BASE_DIR.parent / "data" / "sales_data.csv"
USD_TO_IDR = 16_000

DEMO_USERS = [
    ("admin", "Administrator Sistem", "admin123", Role.ADMIN),
    ("owner", "Pemilik Toko", "owner123", Role.OWNER),
    ("kasir", "Kasir Utama", "kasir123", Role.KASIR),
    ("gudang", "Petugas Gudang", "gudang123", Role.GUDANG),
]

CATEGORY_MAP = {
    "Monitor & TV": ["Monitor", "TV"],
    "Smartphone": ["iPhone", "Phone"],
    "Laptop": ["Laptop"],
    "Audio": ["Headphones"],
    "Aksesoris": ["Cable", "Batteries"],
    "Peralatan Rumah Tangga": ["Washing", "Dryer"],
}
LEAD_TIME = {"Peralatan Rumah Tangga": 7, "Laptop": 5, "Smartphone": 5, "Monitor & TV": 5}


SAMPLE_SUPPLIERS = [  # data fiksi
    ("PT Sumber Elektronik Nusantara", "Budi Santoso", "031-7788 2211", "sales@sumberelektronik.co.id", "Jl. Kenjeran 120, Surabaya"),
    ("CV Gadget Prima Mandiri", "Rina Kartika", "0812-3456-7788", "order@gadgetprima.id", "Jl. Darmo Permai II/5, Surabaya"),
    ("PT Mitra Rumah Tangga Sejahtera", "Hendra Wijaya", "031-8899 4433", "cs@mitrarumahtangga.co.id", "Jl. Rungkut Industri 3, Surabaya"),
]


def ensure_extras(db) -> None:
    """Data pelengkap fitur pengadaan & struk. Aman dijalankan berulang (idempoten)."""
    from app.routers.purchasing import DEFAULT_SETTINGS
    if db.get(StoreSetting, 1) is None:
        db.add(StoreSetting(id=1, **DEFAULT_SETTINGS))
    if db.query(Supplier).count() == 0:
        for n, cp, ph, em, ad in SAMPLE_SUPPLIERS:
            db.add(Supplier(name=n, contact_person=cp, phone=ph, email=em, address=ad))
    db.commit()


def category_of(name: str) -> str:
    for cat, keys in CATEGORY_MAP.items():
        if any(k.lower() in name.lower() for k in keys):
            return cat
    return "Lainnya"


def main(shift: bool, reset: bool, csv: Path):
    if reset:
        Base.metadata.drop_all(bind=engine)
    init_db()
    db = SessionLocal()
    try:
        if db.query(User).count():
            ensure_extras(db)  # tabel baru (supplier, pengaturan) tetap diisi pada database lama
            print("Database sudah berisi data. Gunakan --reset untuk mengisi ulang.")
            return
        for u, n, p, r in DEMO_USERS:
            db.add(User(username=u, full_name=n, password_hash=hash_password(p), role=r))
        db.commit()
        admin = db.query(User).filter_by(username="admin").one()

        print(f"Membaca {csv.name} ...")
        raw = pd.read_csv(csv)
        df, report = clean_frame(raw, {"date": "Order Date", "product": "Product", "price": "Price Each",
                                       "qty": "Quantity Ordered", "invoice": "Order ID"})
        df = df[df["date"] < "2020-01-01"]  # buang potongan 1 hari di 2020
        df["price"] = (df["price"] * USD_TO_IDR / 1000).round() * 1000
        df["category"] = df["product"].map(category_of)
        if shift:
            last = df["date"].max().normalize()
            target = pd.Timestamp(local_today() - timedelta(days=1))
            days = (target - last).days
            df["date"] = df["date"] + pd.Timedelta(days=days)
            print(f"Tanggal digeser {days} hari -> {df['date'].min().date()} s.d. {df['date'].max().date()}")
        res = import_sales(db, df, admin)
        print(f"Impor: {report} {res}")

        # Lead time & harga pokok (asumsi margin 30%) + stok awal ~ 2-6 minggu permintaan
        daily = df.groupby("product")["qty"].sum() / df["date"].dt.normalize().nunique()
        for i, p in enumerate(db.query(Product).order_by(Product.id)):
            p.cost_price = round(float(p.unit_price) * 0.7, -2)
            p.lead_time_days = LEAD_TIME.get(category_of(p.name), settings.DEFAULT_LEAD_TIME_DAYS)
            weeks = [1, 2, 4, 6][i % 4]  # variasi agar sebagian produk perlu restock
            apply_movement(db, p, max(5, math.ceil(daily.get(p.name, 1) * 7 * weeks)),
                           MovementType.IN, admin, "STOK-AWAL", "Stok awal sistem")
        db.commit()
        ensure_extras(db)

        print("Melatih model prediksi ...")
        meta = train_from_db(db, settings.MODEL_DIR)
        print(f"Model terpilih: {meta['best_model']} ({meta['version']})")
        for r in meta["results"]:
            print(f"  {r['model']:20s} WAPE={r['WAPE_%']:.2f}%  MAE={r['MAE']:.2f}")
        print("\nAkun demo: " + ", ".join(f"{u}/{p}" for u, _, p, _ in DEMO_USERS))
    finally:
        db.close()


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-shift", action="store_true")
    ap.add_argument("--reset", action="store_true")
    ap.add_argument("--csv", type=Path, default=CSV)
    a = ap.parse_args()
    main(shift=not a.no_shift, reset=a.reset, csv=a.csv)
