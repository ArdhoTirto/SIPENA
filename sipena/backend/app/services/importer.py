"""Impor data penjualan historis dari CSV (fitur pemetaan kolom dari versi lama).

Data impor masuk sebagai riwayat penjualan (source='import') untuk analitik dan
pelatihan model; tidak mengurangi stok berjalan.
"""
from __future__ import annotations

import pandas as pd
from sqlalchemy import func, insert, select, text
from sqlalchemy.orm import Session

from ..memory import release_memory
from ..models import Category, Product, Sale, SaleItem, User
from .audit import log

REQUIRED = ("date", "product", "price", "qty")
# Pengaman salah pemetaan kolom: impor wajar hanya menambah sedikit produk baru
MAX_NEW_PRODUCTS = 200


def clean_frame(raw: pd.DataFrame, mapping: dict[str, str | None]) -> tuple[pd.DataFrame, dict]:
    missing = [k for k in REQUIRED if not mapping.get(k)]
    if missing:
        raise ValueError(f"Pemetaan kolom wajib belum lengkap: {missing}")
    chosen = [mapping[k] for k in (*REQUIRED, "invoice", "category") if mapping.get(k)]
    dup = sorted({c for c in chosen if chosen.count(c) > 1})
    if dup:
        raise ValueError(f"Kolom {dup} dipilih untuk lebih dari satu isian. Setiap isian harus memakai kolom yang berbeda.")
    cols = {mapping[k]: k for k in (*REQUIRED, "invoice", "category") if mapping.get(k)}
    unknown = [c for c in cols if c not in raw.columns]
    if unknown:
        raise ValueError(f"Kolom tidak ada di file: {unknown}")
    df = raw[list(cols)].rename(columns=cols).copy()
    n0 = len(df)
    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    df["price"] = pd.to_numeric(df["price"], errors="coerce")
    df["qty"] = pd.to_numeric(df["qty"], errors="coerce")
    # sel kosong -> "" (pandas 3 mempertahankan NaN walau di-astype(str))
    df["product"] = df["product"].where(df["product"].notna(), "").astype(str).str.strip()
    df = df.dropna(subset=["date", "price", "qty"])
    df = df[(df["qty"] > 0) & (df["price"] > 0) & (df["product"] != "") & (df["product"].str.lower() != "nan")]
    df = df.drop_duplicates()
    df["qty"] = df["qty"].round().astype(int)
    report = {"rows_in_file": n0, "rows_valid": len(df), "rows_dropped": n0 - len(df)}
    return df, report


def import_sales(db: Session, df: pd.DataFrame, user: User | None, lead_time_days: int = 3) -> dict:
    """df hasil clean_frame. Membuat kategori/produk baru bila belum ada."""
    # --- kategori & produk ---
    cats = {c.name: c.id for c in db.query(Category).all()}
    if "category" in df:
        for name in df["category"].dropna().astype(str).unique():
            if name not in cats:
                c = Category(name=name)
                db.add(c)
                db.flush()
                cats[name] = c.id
    products = {p.name: p for p in db.query(Product).all()}
    price_ref = df.groupby("product")["price"].median()
    cat_ref = df.groupby("product")["category"].first() if "category" in df else {}
    new_names = [n for n in price_ref.index if n not in products]
    if len(new_names) > MAX_NEW_PRODUCTS:
        n = f"{len(new_names):,}".replace(",", ".")
        raise ValueError(f"File ini akan membuat {n} produk baru (contoh: {', '.join(map(str, new_names[:3]))}). "
                         f"Batas {MAX_NEW_PRODUCTS} produk baru per impor. Periksa pemetaan kolom 'Nama Barang': "
                         "kemungkinan yang dipilih kolom No Nota/tanggal/ID, bukan nama produk.")
    new_products = 0
    next_no = (db.execute(select(func.max(Product.id))).scalar() or 0) + 1
    for name, price in price_ref.items():
        if name not in products:
            p = Product(sku=f"PRD-{next_no:04d}", name=name, unit_price=float(price), cost_price=0, stock=0,
                        lead_time_days=lead_time_days,
                        category_id=cats.get(str(cat_ref[name])) if "category" in df else None)
            db.add(p)
            db.flush()
            products[name] = p
            next_no += 1
            new_products += 1
    df = df.assign(product_id=df["product"].map(lambda n: products[n].id))

    # --- kelompokkan baris menjadi transaksi ---
    if "invoice" in df:
        df["invoice"] = df["invoice"].astype(str)
    else:
        df["invoice"] = df.index.astype(str)
    df["invoice_no"] = "IMP-" + df["invoice"]
    # Cek duplikat hanya untuk nomor nota yang ada di file (hemat memori di server RAM kecil)
    existing: set[str] = set()
    uniq = df["invoice_no"].unique().tolist()
    for i in range(0, len(uniq), 1000):
        existing.update(db.execute(select(Sale.invoice_no).where(Sale.invoice_no.in_(uniq[i:i + 1000]))).scalars())
    df = df[~df["invoice_no"].isin(existing)]
    if df.empty:
        return {"new_products": new_products, "sales_inserted": 0, "items_inserted": 0}

    df["subtotal"] = df["price"] * df["qty"]
    head = df.groupby("invoice_no").agg(sale_date=("date", "min"), total_amount=("subtotal", "sum")).reset_index()
    start_id = (db.execute(select(func.max(Sale.id))).scalar() or 0) + 1
    head["id"] = range(start_id, start_id + len(head))
    sale_ids = dict(zip(head["invoice_no"], head["id"]))
    sale_rows = [{"id": int(r.id), "invoice_no": r.invoice_no, "sale_date": r.sale_date.to_pydatetime(),
                  "cashier_id": None, "total_amount": float(r.total_amount), "payment_method": "tunai",
                  "source": "import"} for r in head.itertuples()]
    item_rows = [{"sale_id": int(sale_ids[r.invoice_no]), "product_id": int(r.product_id), "quantity": int(r.qty),
                  "unit_price": float(r.price), "subtotal": float(r.subtotal)} for r in df.itertuples()]
    chunk = 20000
    for i in range(0, len(sale_rows), chunk):
        db.execute(insert(Sale), sale_rows[i:i + chunk])
    for i in range(0, len(item_rows), chunk):
        db.execute(insert(SaleItem), item_rows[i:i + chunk])
    if db.bind.dialect.name == "postgresql":  # sinkronkan sequence setelah id eksplisit
        db.execute(text("SELECT setval(pg_get_serial_sequence('sales','id'), (SELECT MAX(id) FROM sales))"))
    log(db, user, "IMPORT", "sale", None, f"{len(sale_rows)} transaksi, {len(item_rows)} item")
    db.commit()
    n_sales, n_items = len(sale_rows), len(item_rows)
    del sale_rows, item_rows, head, df
    release_memory()
    return {"new_products": new_products, "sales_inserted": n_sales, "items_inserted": n_items}
