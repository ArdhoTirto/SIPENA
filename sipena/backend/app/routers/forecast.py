from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..deps import require_roles
from ..models import ForecastRun, Product, Role, User
from ..schemas import ForecastOut, RestockRow
from ..services import forecast as svc
from ..services.audit import log

router = APIRouter(prefix="/api/forecast", tags=["Prediksi & Restock"])
PLANNERS = (Role.OWNER, Role.ADMIN, Role.GUDANG)


@router.get("/model")
def model_info(_: User = Depends(require_roles(Role.OWNER, Role.ADMIN))):
    meta = svc.model_metadata()
    if meta is None:
        raise HTTPException(404, "Model belum dilatih")
    return meta


@router.post("/model/retrain")
def retrain(db: Session = Depends(get_db), user: User = Depends(require_roles(Role.ADMIN))):
    if not settings.ALLOW_WEB_RETRAIN:
        raise HTTPException(400, "Latih ulang lewat web dimatikan di server ini (RAM terbatas). "
                                 "Jalankan dari laptop: python -m ml.train dengan DATABASE_URL server, lalu push model.joblib.")
    from ml.train import train_from_db
    try:
        meta = train_from_db(db, settings.MODEL_DIR)
    except ValueError as e:
        raise HTTPException(400, str(e))
    log(db, user, "RETRAIN", "model", meta["version"], f"best={meta['best_model']}")
    db.commit()
    return meta


@router.get("/restock", response_model=list[RestockRow])
def restock(horizon: int = Query(14, ge=7, le=90), db: Session = Depends(get_db),
            _: User = Depends(require_roles(*PLANNERS))):
    return svc.restock_table(db, horizon)


@router.get("/{product_id}", response_model=ForecastOut)
def product_forecast(product_id: int, horizon: int = Query(30, ge=7, le=90), db: Session = Depends(get_db),
                     user: User = Depends(require_roles(*PLANNERS))):
    p = db.get(Product, product_id)
    if not p:
        raise HTTPException(404, "Produk tidak ditemukan")
    res = svc.product_forecast(db, p, horizon)
    db.add(ForecastRun(product_id=p.id, user_id=user.id, model_version=res["model_version"], horizon_days=horizon,
                       total_pred_qty=res["total_pred_qty"], safety_stock=res["safety_stock"],
                       reorder_point=res["reorder_point"], suggested_order_qty=res["suggested_order_qty"],
                       points=res["forecast"]))
    db.commit()
    return res
