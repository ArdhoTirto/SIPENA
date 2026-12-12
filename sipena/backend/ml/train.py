"""Pelatihan & evaluasi model prediksi permintaan harian per produk.

Jalankan:  python -m ml.train   (dari folder backend/, data diambil dari database)

Perbaikan evaluasi dibanding versi studi independen:
* Validasi berbasis waktu (rolling-origin backtest), bukan train_test_split acak
  yang membocorkan informasi masa depan.
* Peramalan dievaluasi secara rekursif sepanjang horizon (sesuai pemakaian nyata),
  pada beberapa titik awal (origin) di sepanjang tahun.
* Model ML dibandingkan dengan baseline sederhana. Model terpilih = WAPE rata-rata
  terkecil; jika ML tidak lebih baik, sistem memakai baseline.
"""
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error
from xgboost import XGBRegressor

from .features import (FEATURES, MIN_HISTORY_DAYS, MovingAverageModel, add_features,
                       build_daily, recursive_forecast)



def _now() -> datetime:
    """Jam lokal toko (WIB); jatuh ke jam sistem bila modul app tidak tersedia."""
    try:
        from app.timeutil import now
        return now()
    except ImportError:
        return datetime.now()


HORIZON = 14        # hari yang diramalkan per fold
N_FOLDS = 6         # jumlah titik awal backtest
FOLD_GAP = 35       # jarak antar titik awal (hari)
MIN_TRAIN_DAYS = 60


def candidate_models() -> dict:
    return {
        "Baseline MA-28": MovingAverageModel(),
        "Linear Regression": LinearRegression(),
        "Random Forest": RandomForestRegressor(n_estimators=100, max_depth=12, min_samples_leaf=3, n_jobs=-1, random_state=42),
        "XGBoost": XGBRegressor(n_estimators=400, learning_rate=0.05, max_depth=5, subsample=0.9,
                                colsample_bytree=0.9, n_jobs=-1, random_state=42),
    }


def _metrics(y, p) -> dict:
    y, p = np.asarray(y, float), np.asarray(p, float)
    return {"MAE": float(mean_absolute_error(y, p)),
            "RMSE": float(np.sqrt(mean_squared_error(y, p))),
            "WAPE_%": float(np.abs(y - p).sum() / max(y.sum(), 1e-9) * 100)}


def _origins(start: pd.Timestamp, end: pd.Timestamp) -> list[pd.Timestamp]:
    last = end - pd.Timedelta(days=HORIZON - 1)
    out = [last - pd.Timedelta(days=k * FOLD_GAP) for k in range(N_FOLDS)]
    return sorted(o for o in out if o - start >= pd.Timedelta(days=MIN_TRAIN_DAYS))


def train_from_frame(raw: pd.DataFrame, out_dir: Path) -> dict:
    """raw: kolom date, product_id, qty, unit_price (per transaksi atau per hari)."""
    daily = build_daily(raw)
    feat = add_features(daily).dropna(subset=FEATURES)
    origins = _origins(daily["date"].min(), daily["date"].max())
    if not origins:
        raise ValueError(f"Data historis terlalu sedikit (butuh > {MIN_TRAIN_DAYS + HORIZON} hari).")

    folds = {name: [] for name in candidate_models()}
    # akumulasi galat per produk: [Σ|e|, Σ aktual, Σ e², n]
    per_pid = {name: {} for name in candidate_models()}
    for origin in origins:
        train = feat[feat["date"] < origin]
        hist_df = daily[daily["date"] < origin]
        histories = {p: g["qty"].tolist() for p, g in hist_df.groupby("product_id")}
        prices = hist_df.groupby("product_id")["unit_price"].last().to_dict()
        window = daily[(daily["date"] >= origin) & (daily["date"] < origin + pd.Timedelta(days=HORIZON))]
        actual = window.pivot_table(index="date", columns="product_id", values="qty")
        for name, model in candidate_models().items():
            model.fit(train[FEATURES], train["qty"])
            fc = recursive_forecast(model, histories, prices, origin, HORIZON)
            ys, ps = [], []
            for pid, preds in fc.items():
                if pid in actual:
                    n = min(len(preds), len(actual))
                    a, pr = actual[pid].values[:n], np.asarray(preds[:n])
                    ys.extend(a)
                    ps.extend(pr)
                    acc = per_pid[name].setdefault(int(pid), [0.0, 0.0, 0.0, 0])
                    acc[0] += float(np.abs(a - pr).sum())
                    acc[1] += float(a.sum())
                    acc[2] += float(((a - pr) ** 2).sum())
                    acc[3] += n
            m = _metrics(ys, ps)
            m["origin"] = str(origin.date())
            folds[name].append(m)

    results = []
    for name, fl in folds.items():
        results.append({
            "model": name,
            "MAE": round(float(np.mean([f["MAE"] for f in fl])), 3),
            "RMSE": round(float(np.mean([f["RMSE"] for f in fl])), 3),
            "WAPE_%": round(float(np.mean([f["WAPE_%"] for f in fl])), 2),
            "folds": [{k: (round(v, 2) if isinstance(v, float) else v) for k, v in f.items()} for f in fl],
        })
    best = min(results, key=lambda r: r["WAPE_%"])
    baseline = next(r for r in results if r["model"] == "Baseline MA-28")

    final_model = candidate_models()[best["model"]]
    final_model.fit(feat[FEATURES], feat["qty"])
    imp = getattr(final_model, "feature_importances_", None)

    meta = {
        "version": _now().strftime("v%Y%m%d-%H%M%S"),
        "trained_at": _now().isoformat(timespec="seconds"),
        "best_model": best["model"],
        "improvement_vs_baseline_%": round(baseline["WAPE_%"] - best["WAPE_%"], 2),
        "selection_metric": "WAPE (%) rata-rata backtest rekursif",
        "evaluation": f"Rolling-origin backtest {len(origins)} fold x {HORIZON} hari",
        "features": FEATURES,
        "n_products": int(daily["product_id"].nunique()),
        "n_rows": int(len(feat)),
        "data_start": str(daily["date"].min().date()),
        "data_end": str(daily["date"].max().date()),
        "origins": [str(o.date()) for o in origins],
        "results": sorted(results, key=lambda r: r["WAPE_%"]),
        # galat backtest per produk untuk model terpilih (dipakai pita interval & info per produk)
        "per_product": {str(pid): {"WAPE_%": round(v[0] / max(v[1], 1e-9) * 100, 2),
                                   "RMSE": round(float(np.sqrt(v[2] / max(v[3], 1))), 3)}
                        for pid, v in per_pid[best["model"]].items()},
        "feature_importance": ({f: round(float(v), 4) for f, v in sorted(zip(FEATURES, imp), key=lambda x: -x[1])}
                               if imp is not None else None),
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(final_model, out_dir / "model.joblib")
    (out_dir / "metadata.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False))
    return meta


def load_frame_from_db(db) -> pd.DataFrame:
    from sqlalchemy import func, select

    from app.models import Sale, SaleItem
    day = func.date(Sale.sale_date)
    today = datetime.combine(_now().date(), datetime.min.time())
    stmt = (select(day.label("date"), SaleItem.product_id, func.sum(SaleItem.quantity).label("qty"),
                   func.avg(SaleItem.unit_price).label("unit_price"))
            .join(Sale, Sale.id == SaleItem.sale_id)
            .where(Sale.sale_date < today)  # hari ini belum lengkap -> tidak ikut dilatih
            .group_by(day, SaleItem.product_id))
    df = pd.DataFrame(db.execute(stmt).all(), columns=["date", "product_id", "qty", "unit_price"])
    df["qty"] = df["qty"].astype(float)
    df["unit_price"] = df["unit_price"].astype(float)
    return df


def train_from_db(db, out_dir: Path) -> dict:
    df = load_frame_from_db(db)
    if df.empty:
        raise ValueError("Belum ada data penjualan di database.")
    return train_from_frame(df, out_dir)


if __name__ == "__main__":
    from app.config import settings
    from app.database import SessionLocal

    with SessionLocal() as s:
        meta = train_from_db(s, settings.MODEL_DIR)
    print(f"Model terpilih: {meta['best_model']} ({meta['version']})")
    for r in meta["results"]:
        print(f"  {r['model']:20s} MAE={r['MAE']:.2f}  RMSE={r['RMSE']:.2f}  WAPE={r['WAPE_%']:.2f}%")
