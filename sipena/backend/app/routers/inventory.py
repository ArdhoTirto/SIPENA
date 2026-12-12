from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session, joinedload

from ..database import get_db
from ..deps import require_roles
from ..models import MovementType, Role, StockMovement, User
from ..schemas import StockAdjustRequest, StockInRequest, StockMovementOut
from ..services.audit import log
from ..services.inventory import apply_movement, lock_product

router = APIRouter(prefix="/api/inventory", tags=["Inventori"])
STOCK_ROLES = (Role.GUDANG, Role.ADMIN)


def to_out(m: StockMovement) -> StockMovementOut:
    return StockMovementOut(id=m.id, product_id=m.product_id, product_name=m.product.name,
                            movement_type=m.movement_type, quantity=m.quantity, stock_after=m.stock_after,
                            reference=m.reference, note=m.note, username=m.user.username if m.user else None,
                            created_at=m.created_at)


@router.post("/stock-in", response_model=StockMovementOut, status_code=201)
def stock_in(data: StockInRequest, db: Session = Depends(get_db), user: User = Depends(require_roles(*STOCK_ROLES))):
    p = lock_product(db, data.product_id)
    mv = apply_movement(db, p, data.quantity, MovementType.IN, user, data.reference, data.note)
    log(db, user, "STOCK_IN", "product", p.id, f"+{data.quantity} -> {p.stock}")
    db.commit()
    db.refresh(mv)
    return to_out(mv)


@router.post("/adjust", response_model=StockMovementOut, status_code=201)
def adjust(data: StockAdjustRequest, db: Session = Depends(get_db), user: User = Depends(require_roles(*STOCK_ROLES))):
    p = lock_product(db, data.product_id)
    diff = data.new_stock - p.stock
    mv = apply_movement(db, p, diff, MovementType.ADJUST, user, "OPNAME", data.note)
    log(db, user, "ADJUST", "product", p.id, f"{diff:+d} -> {p.stock} ({data.note})")
    db.commit()
    db.refresh(mv)
    return to_out(mv)


@router.get("/movements", response_model=list[StockMovementOut])
def movements(product_id: int | None = None, movement_type: MovementType | None = None,
              limit: int = Query(200, le=2000), db: Session = Depends(get_db),
              _: User = Depends(require_roles(Role.GUDANG, Role.ADMIN, Role.OWNER))):
    q = db.query(StockMovement).options(joinedload(StockMovement.product), joinedload(StockMovement.user))
    if product_id:
        q = q.filter(StockMovement.product_id == product_id)
    if movement_type:
        q = q.filter(StockMovement.movement_type == movement_type)
    return [to_out(m) for m in q.order_by(StockMovement.id.desc()).limit(limit).all()]
