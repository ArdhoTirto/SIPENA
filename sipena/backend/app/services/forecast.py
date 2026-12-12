"""Layanan prediksi permintaan & rekomendasi restock."""
from __future__ import annotations

import json
import math
from datetime import date, timedelta

import joblib
import numpy as np
import pandas as pd
from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ml.features import MIN_HISTORY_DAYS, recursive_forecast

from ..config import settings
from ..models import Product, Sale, SaleItem, StockMovement
from ..timeutil import today as local_today

_cache: dict = {"mtime": None, "model": None, "meta": None}


def _id(x: float, dec: int = 0) -> str:
    """Format angka gaya Indonesia: 1.234.567,8"""
    return f"{x:,.{dec}f}".replace(",", "X").replace(".", ",").replace("X", ".")


def _single_thread(model) -> None:
    """Prediksi cukup 1 thread: di server kecil, banyak thread hanya menambah pemakaian RAM."""
    for m in [model, *getattr(model, "named_steps", {}).values()]:
        if hasattr(m, "n_jobs"):
            try:
                m.n_jobs = 1
            except Exception:  # noqa: BLE001
                pass


def load_model():
    meta_path = settings.MODEL_DIR / "metadata.json"
    model_path = settings.MODEL_DIR / "model.joblib"
    if not meta_path.exists() or not model_path.exists():
        raise HTTPException(503, "Model belum dilatih. Admin dapat melatih model di menu Model ML.")
    mtime = meta_path.stat().st_mtime
    if _cache["mtime"] != mtime:
        model = joblib.load(model_path)
        _single_thread(model)
        _cache.update(mtime=mtime, model=model, meta=json.loads(meta_path.read_text()))
    return _cache["model"], _cache["meta"]


def model_metadata() -> dict | None:
    try:
        return load_model()[1]
    except HTTPException:
        return None


def last_sale_date(db: Session) -> date | None:
    """Hari lengkap terakhir yang punya data. Hari ini belum selesai, jadi tidak dipakai
    (penjualan parsial hari ini akan membuat fitur lag terlalu rendah)."""
    d = db.execute(select(func.max(Sale.sale_date))).scalar()
    if not d:
        return None
    return min(pd.Timestamp(d).date(), local_today() - timedelta(days=1))


def daily_history(db: Session, product_ids: list[int] | None, end: date) -> dict[int, pd.Series]:
    """Deret qty harian per produk (hari kosong = 0) sampai tanggal `end`."""
    day = func.date(Sale.sale_date)
    stmt = (select(day, SaleItem.product_id, func.sum(SaleItem.quantity))
            .join(Sale, Sale.id == SaleItem.sale_id).group_by(day, SaleItem.product_id))
    if product_ids:
        stmt = stmt.where(SaleItem.product_id.in_(product_ids))
    df = pd.DataFrame(db.execute(stmt).all(), columns=["date", "product_id", "qty"])
    out = {}
    if df.empty:
        return out
    df["date"] = pd.to_datetime(df["date"])
    df["qty"] = df["qty"].astype(float)
    for pid, g in df.groupby("product_id"):
        idx = pd.date_range(g["date"].min(), pd.Timestamp(end), freq="D")
        out[int(pid)] = g.set_index("date")["qty"].reindex(idx, fill_value=0.0)
    return out


def _restock(pred: list[float], hist: pd.Series, stock: int, lead_time: int) -> dict:
    mu = float(np.mean(pred)) if pred else 0.0
    recent = hist.tail(28).values if len(hist) else np.array([0.0])
    sigma = float(np.std(recent, ddof=1)) if len(recent) > 1 else 0.0
    ss = settings.SERVICE_LEVEL_Z * sigma * math.sqrt(max(lead_time, 1))
    rop = mu * lead_time + ss
    # Kebijakan titik pesan ulang: pesan hanya bila stok <= ROP, sejumlah kebutuhan horizon
    suggested = int(math.ceil(max(0.0, sum(pred) + ss - stock))) if stock <= rop else 0
    if stock <= ss:
        status = "Kritis"
    elif stock <= rop:
        status = "Perlu restock"
    else:
        status = "Aman"
    return {"avg_daily_pred": round(mu, 2), "safety_stock": round(ss, 2), "reorder_point": round(rop, 2),
            "suggested_order_qty": suggested, "status": status,
            "days_of_cover": round(stock / mu, 1) if mu > 0 else None}


def forecast_products(db: Session, products: list[Product], horizon: int):
    model, meta = load_model()
    end = last_sale_date(db)
    if end is None:
        raise HTTPException(400, "Belum ada data penjualan.")
    hist = daily_history(db, [p.id for p in products], end)
    histories = {pid: s.tolist() for pid, s in hist.items()}
    prices = {p.id: float(p.unit_price) for p in products}
    start = pd.Timestamp(end) + pd.Timedelta(days=1)
    preds = recursive_forecast(model, histories, prices, start, horizon)
    # Produk dengan riwayat < 28 hari: pakai rata-rata riwayat yang ada
    for p in products:
        if p.id not in preds:
            s = hist.get(p.id)
            mean = float(s.mean()) if s is not None and len(s) else 0.0
            preds[p.id] = [mean] * horizon
    return preds, hist, start, meta


def product_forecast(db: Session, product: Product, horizon: int) -> dict:
    preds, hist, start, meta = forecast_products(db, [product], horizon)
    pred = preds[product.id]
    h = hist.get(product.id, pd.Series(dtype=float))
    r = _restock(pred, h, product.stock, product.lead_time_days)
    total = float(sum(pred))
    prev = float(h.tail(horizon).sum()) if len(h) else 0.0
    change = ((total - prev) / prev * 100) if prev > 0 else None
    cur = settings.CURRENCY
    if change is None:
        trend = "Belum ada data pembanding periode sebelumnya."
    else:
        arah = "naik" if change >= 0 else "turun"
        trend = (f"Dalam {horizon} hari ke depan, permintaan {product.name} diperkirakan {arah} "
                 f"{_id(abs(change), 1)}% dibanding {horizon} hari terakhir "
                 f"(±{_id(total)} unit, potensi omzet {cur} {_id(total * float(product.unit_price))}).")
    if r["status"] == "Aman":
        aksi = f"Stok saat ini ({product.stock}) masih di atas titik pemesanan ulang ({r['reorder_point']:.0f})."
    else:
        aksi = (f"Status {r['status'].upper()}: stok {product.stock} sudah di bawah titik pemesanan ulang "
                f"({r['reorder_point']:.0f}). Disarankan memesan ±{_id(r['suggested_order_qty'])} unit "
                f"(lead time {product.lead_time_days} hari).")
    perf = meta.get("per_product", {}).get(str(product.id), {})
    rmse = float(perf.get("RMSE") or (np.std(h.tail(28).values, ddof=1) if len(h) > 1 else 0.0))
    band = 1.28 * rmse  # pita ±1,28·RMSE backtest (≈ interval 80%)
    sigma = float(np.std(h.tail(28).values, ddof=1)) if len(h) > 1 else 0.0
    hist_tail = h.tail(90)
    return {
        "product_id": product.id, "product_name": product.name, "model_version": meta["version"],
        "horizon_days": horizon,
        "history": [{"date": str(d.date()), "qty": float(v)} for d, v in hist_tail.items()],
        "forecast": [{"date": str((start + timedelta(days=i)).date()), "qty": round(v, 2),
                      "lo": round(max(0.0, v - band), 2), "hi": round(v + band, 2)} for i, v in enumerate(pred)],
        "sigma": round(sigma, 2), "backtest_wape": perf.get("WAPE_%"), "backtest_rmse": perf.get("RMSE"),
        "total_pred_qty": round(total, 2), "total_pred_revenue": round(total * float(product.unit_price), 2),
        "current_stock": product.stock, "lead_time_days": product.lead_time_days,
        "insight": f"{trend} {aksi}",
        **{k: v for k, v in r.items() if k != "days_of_cover"},
    }


_restock_cache: dict = {}


def _data_version(db: Session, horizon: int) -> tuple:
    """Penanda perubahan data: hasil restock dihitung ulang hanya bila ada transaksi,
    mutasi stok, perubahan produk, model baru, atau pergantian hari."""
    sale = db.execute(select(func.max(Sale.id), func.count(Sale.id))).one()
    mv = db.execute(select(func.max(StockMovement.id))).scalar()
    prod = db.execute(select(func.count(Product.id), func.sum(Product.lead_time_days),
                             func.sum(Product.unit_price), func.count(Product.is_active).filter(Product.is_active.is_(True)))).one()
    return (horizon, _cache["mtime"], tuple(sale), mv, tuple(float(x or 0) for x in prod), local_today())


def restock_table(db: Session, horizon: int) -> list[dict]:
    load_model()
    key = _data_version(db, horizon)
    hit = _restock_cache.get(horizon)
    if hit and hit[0] == key:
        return hit[1]
    rows = _compute_restock(db, horizon)
    _restock_cache[horizon] = (key, rows)
    return rows


def warm_up(db: Session) -> None:
    """Dipanggil saat server menyala: muat model & hitung restock agar request pertama ringan."""
    try:
        restock_table(db, 14)
    except Exception:  # noqa: BLE001 - model/data belum ada: abaikan
        pass


def _compute_restock(db: Session, horizon: int) -> list[dict]:
    products = db.query(Product).filter(Product.is_active.is_(True)).all()
    if not products:
        return []
    preds, hist, _, _ = forecast_products(db, products, horizon)
    rows = []
    for p in products:
        r = _restock(preds[p.id], hist.get(p.id, pd.Series(dtype=float)), p.stock, p.lead_time_days)
        rows.append({"product_id": p.id, "sku": p.sku, "product_name": p.name, "current_stock": p.stock,
                     "avg_daily_pred": r["avg_daily_pred"], "reorder_point": r["reorder_point"],
                     "suggested_order_qty": r["suggested_order_qty"], "days_of_cover": r["days_of_cover"],
                     "status": r["status"]})
    order = {"Kritis": 0, "Perlu restock": 1, "Aman": 2}
    return sorted(rows, key=lambda x: (order[x["status"]], x["days_of_cover"] or 0))
