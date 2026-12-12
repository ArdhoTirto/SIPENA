"""Perbaikan SEKALI JALAN: geser waktu lama yang tercatat dalam UTC menjadi WIB (+7 jam).

Sebelum perbaikan zona waktu, server hosting (Render/Neon) mencatat waktu dalam UTC.
Script ini menggeser data yang dibuat SEBELUM versi baru online.

Pakai (dari folder backend/, DATABASE_URL = database Neon):
    python -m scripts.fix_timezone --until "2026-11-05 15:00"           # cek dulu (tidak mengubah apa pun)
    python -m scripts.fix_timezone --until "2026-11-05 15:00" --apply   # jalankan

--until = jam WIB saat versi baru (dengan perbaikan zona waktu) selesai deploy & Live.
Data penjualan hasil impor/seed (source='import') TIDAK digeser karena tanggalnya berasal dari file CSV.
"""
import argparse
from datetime import datetime, timedelta

from sqlalchemy import inspect, text

from app.database import engine

OFFSET_HOURS = 7
# (tabel, kolom, filter tambahan)
TARGETS = [
    ("sales", "sale_date", "source = 'pos'"),
    ("sales", "created_at", None),
    ("sale_items", None, None),  # tidak punya kolom waktu
    ("stock_movements", "created_at", None),
    ("audit_logs", "created_at", None),
    ("forecast_runs", "created_at", None),
    ("users", "created_at", None),
    ("categories", None, None),
    ("products", "created_at", None),
    ("suppliers", "created_at", None),
    ("purchase_orders", "order_date", None),
    ("purchase_orders", "closed_at", None),
    ("purchase_orders", "created_at", None),
    ("store_settings", "updated_at", None),
]


def main(until_wib: datetime, apply: bool):
    cutoff_utc = until_wib - timedelta(hours=OFFSET_HOURS)  # data lama (UTC) pasti < batas ini
    tables = set(inspect(engine).get_table_names())
    pg = engine.dialect.name == "postgresql"
    shift = (lambda c: f"{c} + interval '{OFFSET_HOURS} hours'") if pg else (lambda c: f"datetime({c}, '+{OFFSET_HOURS} hours')")
    print(f"Batas: data dengan waktu < {cutoff_utc:%Y-%m-%d %H:%M} (UTC) digeser +{OFFSET_HOURS} jam\n")
    with engine.begin() as conn:
        for table, col, extra in TARGETS:
            if not col or table not in tables:
                continue
            where = f"{col} IS NOT NULL AND {col} < :cut" + (f" AND {extra}" if extra else "")
            n = conn.execute(text(f"SELECT COUNT(*) FROM {table} WHERE {where}"), {"cut": cutoff_utc}).scalar()
            print(f"  {table + '.' + col:32s} {n:>8,} baris")
            if apply and n:
                conn.execute(text(f"UPDATE {table} SET {col} = {shift(col)} WHERE {where}"), {"cut": cutoff_utc})
        if not apply:
            conn.rollback()
    print("\nSelesai, waktu lama sudah dalam WIB." if apply else "\nMode cek saja. Tambahkan --apply untuk menjalankan.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--until", required=True, help='jam WIB versi baru Live, mis. "2026-11-05 15:00"')
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    main(datetime.strptime(a.until, "%Y-%m-%d %H:%M"), a.apply)
