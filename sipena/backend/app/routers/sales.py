import secrets
from datetime import date, datetime, time

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, selectinload

from ..database import get_db
from ..deps import require_roles
from ..models import MovementType, Role, Sale, SaleItem, User
from ..schemas import SaleIn, SaleItemOut, SaleOut
from ..services.audit import log
from ..services.inventory import apply_movement, lock_product
from ..timeutil import now as local_now

router = APIRouter(prefix="/api/sales", tags=["Penjualan"])
SELLERS = (Role.KASIR, Role.OWNER, Role.ADMIN)


def to_out(s: Sale) -> SaleOut:
    return SaleOut(
        id=s.id, invoice_no=s.invoice_no, sale_date=s.sale_date,
        cashier_name=s.cashier.full_name if s.cashier else None,
        total_amount=float(s.total_amount), payment_method=s.payment_method, source=s.source,
        items=[SaleItemOut(product_id=i.product_id, product_name=i.product.name, quantity=i.quantity,
                           unit_price=float(i.unit_price), subtotal=float(i.subtotal)) for i in s.items])


@router.post("", response_model=SaleOut, status_code=201)
def create_sale(data: SaleIn, db: Session = Depends(get_db), user: User = Depends(require_roles(*SELLERS))):
    """Transaksi kasir: validasi stok, kurangi stok, catat mutasi -- semuanya atomik."""
    now = local_now()
    sale = Sale(invoice_no=f"INV-{now:%Y%m%d-%H%M%S}-{secrets.token_hex(2).upper()}", sale_date=now,
                cashier_id=user.id, payment_method=data.payment_method, source="pos")
    db.add(sale)
    total = 0.0
    merged: dict[int, int] = {}
    for it in data.items:
        merged[it.product_id] = merged.get(it.product_id, 0) + it.quantity
    try:
        for pid, qty in merged.items():
            product = lock_product(db, pid)
            if not product.is_active:
                raise HTTPException(400, f"Produk '{product.name}' nonaktif")
            price = float(product.unit_price)
            sale.items.append(SaleItem(product_id=pid, quantity=qty, unit_price=price, subtotal=price * qty))
            apply_movement(db, product, -qty, MovementType.OUT_SALE, user, reference=sale.invoice_no)
            total += price * qty
        sale.total_amount = total
        db.flush()
        log(db, user, "CREATE", "sale", sale.id, f"{sale.invoice_no} total={total:,.0f}")
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(sale)
    return to_out(sale)


@router.get("", response_model=list[SaleOut])
def list_sales(start: date | None = None, end: date | None = None, source: str | None = None,
               limit: int = Query(100, le=1000), offset: int = 0,
               db: Session = Depends(get_db), user: User = Depends(require_roles(*SELLERS))):
    q = db.query(Sale).options(selectinload(Sale.items).selectinload(SaleItem.product), selectinload(Sale.cashier))
    if user.role == Role.KASIR:  # kasir hanya melihat transaksinya sendiri
        q = q.filter(Sale.cashier_id == user.id)
    if start:
        q = q.filter(Sale.sale_date >= datetime.combine(start, time.min))
    if end:
        q = q.filter(Sale.sale_date <= datetime.combine(end, time.max))
    if source:
        q = q.filter(Sale.source == source)
    return [to_out(s) for s in q.order_by(Sale.sale_date.desc()).offset(offset).limit(limit).all()]


@router.get("/{sale_id}", response_model=SaleOut)
def get_sale(sale_id: int, db: Session = Depends(get_db), user: User = Depends(require_roles(*SELLERS))):
    s = db.get(Sale, sale_id)
    if not s or (user.role == Role.KASIR and s.cashier_id != user.id):
        raise HTTPException(404, "Transaksi tidak ditemukan")
    return to_out(s)
