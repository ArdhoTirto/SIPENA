import io

import pandas as pd
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from sqlalchemy.orm import Session, joinedload

from ..config import settings
from ..database import get_db
from ..deps import require_roles
from ..models import AuditLog, Role, User
from ..services.importer import clean_frame, import_sales

router = APIRouter(prefix="/api", tags=["Impor & Audit"])


@router.post("/imports/sales")
def import_sales_csv(file: UploadFile = File(...), col_date: str = Form(...), col_product: str = Form(...),
                           col_price: str = Form(...), col_qty: str = Form(...),
                           col_invoice: str | None = Form(None), col_category: str | None = Form(None),
                           db: Session = Depends(get_db), user: User = Depends(require_roles(Role.ADMIN, Role.OWNER))):
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(400, "Hanya file CSV yang diterima")
    # Endpoint sengaja SINKRON (bukan async): proses berat dijalankan di thread pool,
    # sehingga server tetap bisa menjawab request lain (termasuk health check) selama impor.
    content = file.file.read()
    limit = settings.MAX_UPLOAD_MB
    if len(content) > limit * 1024 * 1024:
        raise HTTPException(413, f"Ukuran file maksimal {limit} MB di server ini. File lebih besar: impor dari laptop.")
    try:
        raw = pd.read_csv(io.BytesIO(content))
        df, report = clean_frame(raw, {"date": col_date, "product": col_product, "price": col_price,
                                       "qty": col_qty, "invoice": col_invoice or None,
                                       "category": col_category or None})
    except (ValueError, pd.errors.ParserError) as e:
        raise HTTPException(400, str(e))
    try:
        result = import_sales(db, df, user)
    except ValueError as e:
        db.rollback()
        raise HTTPException(400, str(e))
    return {**report, **result}


@router.get("/audit-logs")
def audit_logs(limit: int = Query(200, le=2000), action: str | None = None, db: Session = Depends(get_db),
               _: User = Depends(require_roles(Role.ADMIN))):
    q = db.query(AuditLog).options(joinedload(AuditLog.user))
    if action:
        q = q.filter(AuditLog.action == action)
    return [{"id": a.id, "time": a.created_at, "user": a.user.username if a.user else "-", "action": a.action,
             "entity": a.entity, "entity_id": a.entity_id, "detail": a.detail}
            for a in q.order_by(AuditLog.id.desc()).limit(limit).all()]
