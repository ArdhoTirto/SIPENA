"""Rekayasa fitur bersama untuk training dan inferensi.

Perbaikan dari versi studi independen:
* Data dibentuk sebagai deret harian per produk (hari tanpa penjualan = 0),
  bukan agregasi per (tanggal, harga).
* Ditambah fitur lag & rolling (permintaan masa lalu produk itu sendiri).
  Fitur ini otomatis menyesuaikan skala bisnis pengguna, sehingga
  "auto-calibration" manual tidak diperlukan lagi.
* Semua lag dihitung dengan shift(1) -> tidak ada kebocoran data masa depan.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

LAGS = (1, 7, 14)
FEATURES = [
    "log_price", "day", "month", "weekday", "is_weekend", "quarter",
    "lag_1", "lag_7", "lag_14", "roll_mean_7", "roll_mean_28", "roll_std_7",
]
MIN_HISTORY_DAYS = 28


def build_daily(df: pd.DataFrame, end_date: pd.Timestamp | None = None) -> pd.DataFrame:
    """df: kolom date, product_id, qty, unit_price -> grid harian lengkap per produk."""
    df = df.copy()
    df["date"] = pd.to_datetime(df["date"]).dt.normalize()
    agg = df.groupby(["product_id", "date"]).agg(qty=("qty", "sum"), unit_price=("unit_price", "mean")).reset_index()
    end = pd.Timestamp(end_date).normalize() if end_date is not None else agg["date"].max()
    frames = []
    for pid, g in agg.groupby("product_id"):
        idx = pd.date_range(g["date"].min(), end, freq="D")
        g = g.set_index("date").reindex(idx)
        g["product_id"] = pid
        g["qty"] = g["qty"].fillna(0.0)
        g["unit_price"] = g["unit_price"].ffill().bfill()
        frames.append(g.rename_axis("date").reset_index())
    return pd.concat(frames, ignore_index=True)


def add_features(daily: pd.DataFrame) -> pd.DataFrame:
    d = daily.sort_values(["product_id", "date"]).copy()
    grp = d.groupby("product_id")["qty"]
    for lag in LAGS:
        d[f"lag_{lag}"] = grp.shift(lag)
    shifted = grp.shift(1)
    by = d["product_id"]
    d["roll_mean_7"] = shifted.groupby(by).transform(lambda s: s.rolling(7).mean())
    d["roll_mean_28"] = shifted.groupby(by).transform(lambda s: s.rolling(28).mean())
    d["roll_std_7"] = shifted.groupby(by).transform(lambda s: s.rolling(7).std())
    return add_calendar(d)


def add_calendar(d: pd.DataFrame) -> pd.DataFrame:
    dt = pd.to_datetime(d["date"])
    d["day"] = dt.dt.day
    d["month"] = dt.dt.month
    d["weekday"] = dt.dt.weekday
    d["is_weekend"] = (d["weekday"] >= 5).astype(int)
    d["quarter"] = dt.dt.quarter
    d["log_price"] = np.log1p(d["unit_price"].astype(float))
    return d


def _row_features(hist: list[float], date: pd.Timestamp, price: float) -> dict:
    h = np.asarray(hist, dtype=float)
    return {
        "date": date, "unit_price": price,
        "lag_1": h[-1], "lag_7": h[-7], "lag_14": h[-14],
        "roll_mean_7": h[-7:].mean(), "roll_mean_28": h[-28:].mean(),
        "roll_std_7": h[-7:].std(ddof=1),
    }


def recursive_forecast(model, histories: dict[int, list[float]], prices: dict[int, float],
                       start_date: pd.Timestamp, horizon: int) -> dict[int, list[float]]:
    """Peramalan multi-langkah: prediksi hari ke-t dipakai sebagai lag hari ke-t+1.

    histories: product_id -> list qty harian (minimal 28 hari terakhir).
    Mengembalikan product_id -> list prediksi sepanjang horizon.
    """
    hist = {pid: list(h) for pid, h in histories.items() if len(h) >= MIN_HISTORY_DAYS}
    out = {pid: [] for pid in hist}
    if not hist:
        return out
    pids = list(hist)
    for step in range(horizon):
        date = pd.Timestamp(start_date) + pd.Timedelta(days=step)
        rows = pd.DataFrame([_row_features(hist[p], date, prices[p]) for p in pids])
        X = add_calendar(rows)[FEATURES]
        preds = np.clip(model.predict(X), 0, None)
        for p, v in zip(pids, preds):
            hist[p].append(float(v))
            out[p].append(float(v))
    return out



class MovingAverageModel:
    """Baseline: prediksi = rata-rata permintaan 28 hari terakhir."""

    feature_importances_ = None

    def fit(self, X, y):
        return self

    def predict(self, X):
        return np.asarray(X["roll_mean_28"], dtype=float)
