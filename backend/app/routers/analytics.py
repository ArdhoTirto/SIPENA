from datetime import date, datetime, time, timedelta

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import extract, func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import require_roles
from ..models import Category, Product, Role, Sale, SaleItem, User

router = APIRouter(prefix="/api/analytics", tags=["Analitik"])
VIEWERS = (Role.OWNER, Role.ADMIN)
HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]


def _bounds(start: date, end: date):
    return datetime.combine(start, time.min), datetime.combine(end, time.max)


def _totals(db: Session, start: date, end: date) -> dict:
    s, e = _bounds(start, end)
    rev, ntx = db.execute(select(func.coalesce(func.sum(Sale.total_amount), 0), func.count(Sale.id))
                          .where(Sale.sale_date.between(s, e))).one()
    qty = db.execute(select(func.coalesce(func.sum(SaleItem.quantity), 0)).join(Sale)
                     .where(Sale.sale_date.between(s, e))).scalar()
    return {"revenue": float(rev), "transactions": int(ntx), "items": int(qty)}


@router.get("/range")
def data_range(db: Session = Depends(get_db), _: User = Depends(require_roles(*VIEWERS))):
    lo, hi = db.execute(select(func.min(Sale.sale_date), func.max(Sale.sale_date))).one()
    return {"min_date": lo.date() if lo else None, "max_date": hi.date() if hi else None}


@router.get("/overview")
def overview(start: date, end: date, db: Session = Depends(get_db), _: User = Depends(require_roles(*VIEWERS))):
    if end < start:
        raise HTTPException(400, "Tanggal akhir harus >= tanggal awal")
    s, e = _bounds(start, end)
    cur = _totals(db, start, end)
    span = (end - start).days + 1
    prev = _totals(db, start - timedelta(days=span), start - timedelta(days=1))

    def pct(a, b):
        return round((a - b) / b * 100, 1) if b else None

    avg = lambda t: round(t["revenue"] / t["transactions"], 2) if t["transactions"] else 0  # noqa: E731
    kpi = {**cur, "avg_basket": avg(cur),
           "revenue_prev": prev["revenue"], "transactions_prev": prev["transactions"],
           "items_prev": prev["items"], "avg_basket_prev": avg(prev),
           "revenue_change_%": pct(cur["revenue"], prev["revenue"]),
           "transactions_change_%": pct(cur["transactions"], prev["transactions"])}

    day = func.date(Sale.sale_date)
    rows = db.execute(select(day, Product.name, func.coalesce(Category.name, "Tanpa kategori"),
                             func.sum(SaleItem.quantity), func.sum(SaleItem.subtotal))
                      .join(Sale, Sale.id == SaleItem.sale_id).join(Product, Product.id == SaleItem.product_id)
                      .outerjoin(Category, Category.id == Product.category_id)
                      .where(Sale.sale_date.between(s, e))
                      .group_by(day, Product.name, Category.name)).all()
    df = pd.DataFrame(rows, columns=["date", "product", "category", "qty", "revenue"])
    if df.empty:
        return {"kpi": kpi, "daily": [], "monthly": [], "top_products": [], "by_category": [],
                "by_weekday": [], "by_hour": []}
    df["date"] = pd.to_datetime(df["date"])
    df[["qty", "revenue"]] = df[["qty", "revenue"]].astype(float)

    daily = df.groupby("date")[["qty", "revenue"]].sum()
    trx = db.execute(select(day, func.count(Sale.id)).where(Sale.sale_date.between(s, e)).group_by(day)).all()
    trx_s = pd.Series({pd.Timestamp(d): int(n) for d, n in trx}, dtype="int64")
    daily["trx"] = trx_s.reindex(daily.index).fillna(0).astype(int)
    daily = daily.reset_index()
    monthly = df.groupby(df["date"].dt.to_period("M"))[["qty", "revenue"]].sum().reset_index()
    monthly["date"] = monthly["date"].astype(str)
    top = df.groupby("product")[["qty", "revenue"]].sum().sort_values("revenue", ascending=False).head(10)
    cat = df.groupby("category")[["qty", "revenue"]].sum().sort_values("revenue", ascending=False)
    wd = df.groupby(df["date"].dt.weekday)[["qty", "revenue"]].sum().reindex(range(7), fill_value=0)
    wd.index = HARI

    hour = extract("hour", Sale.sale_date)
    hrows = db.execute(select(hour, func.count(Sale.id), func.sum(Sale.total_amount))
                       .where(Sale.sale_date.between(s, e)).group_by(hour)).all()

    kpi["top_product"] = top.index[0]
    kpi["busiest_day"] = wd["revenue"].idxmax()
    return {
        "kpi": kpi,
        "daily": [{"date": str(r.date.date()), "qty": r.qty, "revenue": r.revenue, "trx": r.trx} for r in daily.itertuples()],
        "monthly": monthly.rename(columns={"date": "month"}).to_dict("records"),
        "top_products": [{"product": k, **v} for k, v in top.to_dict("index").items()],
        "by_category": [{"category": k, **v} for k, v in cat.to_dict("index").items()],
        "by_weekday": [{"day": k, **v} for k, v in wd.to_dict("index").items()],
        "by_hour": [{"hour": int(h), "transactions": int(n), "revenue": float(r or 0)} for h, n, r in hrows],
    }
