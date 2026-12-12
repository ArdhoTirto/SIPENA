"""Pengadaan barang: supplier & purchase order (PO) dengan penerimaan sebagian.

Alur: Buat PO (ORDERED) -> terima barang (PARTIAL / RECEIVED) -> stok bertambah
otomatis & tercatat di mutasi stok dengan referensi nomor PO. PO bisa dibatalkan
selama belum selesai; barang yang sudah diterima tetap tercatat.
"""
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session, selectinload

from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models import (MovementType, POStatus, Product, PurchaseOrder, PurchaseOrderItem, Role,
                      StoreSetting, Supplier, User)
from ..schemas import (POIn, POItemOut, POOut, ReceiveIn, SettingsIn, SettingsOut, SupplierIn,
                       SupplierOut, SupplierUpdate)
from ..services.audit import log
from ..services.inventory import apply_movement, lock_product
from ..timeutil import now as local_now

router = APIRouter(prefix="/api", tags=["Pengadaan & Pengaturan"])
BUYERS = (Role.GUDANG, Role.ADMIN)                 # boleh membuat/menerima PO
VIEWERS = (Role.GUDANG, Role.ADMIN, Role.OWNER)    # boleh melihat

DEFAULT_SETTINGS = {
    "store_name": "Toko Elektronik Sinar Jaya",
    "address": "Jl. Raya Ketintang No. 18, Surabaya",
    "phone": "031-5678 1234",
    "receipt_footer": "Terima kasih telah berbelanja. Barang yang sudah dibeli tidak dapat ditukar.",
}


# ---------- Supplier ----------
@router.get("/suppliers", response_model=list[SupplierOut])
def list_suppliers(active_only: bool = False, db: Session = Depends(get_db),
                   _: User = Depends(require_roles(*VIEWERS))):
    q = db.query(Supplier)
    if active_only:
        q = q.filter(Supplier.is_active.is_(True))
    return q.order_by(Supplier.name).all()


@router.post("/suppliers", response_model=SupplierOut, status_code=201)
def create_supplier(data: SupplierIn, db: Session = Depends(get_db), user: User = Depends(require_roles(*BUYERS))):
    if db.query(Supplier).filter(func.lower(Supplier.name) == data.name.lower()).first():
        raise HTTPException(409, "Supplier dengan nama ini sudah ada")
    s = Supplier(**data.model_dump())
    db.add(s)
    db.flush()
    log(db, user, "CREATE", "supplier", s.id, s.name)
    db.commit()
    return s


@router.patch("/suppliers/{supplier_id}", response_model=SupplierOut)
def update_supplier(supplier_id: int, data: SupplierUpdate, db: Session = Depends(get_db),
                    user: User = Depends(require_roles(*BUYERS))):
    s = db.get(Supplier, supplier_id)
    if not s:
        raise HTTPException(404, "Supplier tidak ditemukan")
    changes = data.model_dump(exclude_unset=True)
    for k, v in changes.items():
        setattr(s, k, v)
    log(db, user, "UPDATE", "supplier", s.id, ", ".join(changes))
    db.commit()
    return s


# ---------- Purchase Order ----------
def to_out(po: PurchaseOrder) -> POOut:
    return POOut(
        id=po.id, po_number=po.po_number, supplier_id=po.supplier_id, supplier_name=po.supplier.name,
        status=po.status.value, order_date=po.order_date, expected_date=po.expected_date, closed_at=po.closed_at,
        note=po.note, total_amount=float(po.total_amount), created_by=po.creator.full_name if po.creator else None,
        items=[POItemOut(id=i.id, product_id=i.product_id, product_name=i.product.name, qty_ordered=i.qty_ordered,
                         qty_received=i.qty_received, unit_cost=float(i.unit_cost),
                         subtotal=float(i.unit_cost) * i.qty_ordered) for i in po.items])


def _load(db: Session, po_id: int) -> PurchaseOrder:
    po = (db.query(PurchaseOrder).options(selectinload(PurchaseOrder.items).selectinload(PurchaseOrderItem.product),
                                          selectinload(PurchaseOrder.supplier), selectinload(PurchaseOrder.creator))
          .filter(PurchaseOrder.id == po_id).first())
    if not po:
        raise HTTPException(404, "PO tidak ditemukan")
    return po


@router.get("/purchase-orders", response_model=list[POOut])
def list_pos(status: POStatus | None = None, supplier_id: int | None = None, limit: int = Query(200, le=1000),
             db: Session = Depends(get_db), _: User = Depends(require_roles(*VIEWERS))):
    q = db.query(PurchaseOrder).options(selectinload(PurchaseOrder.items).selectinload(PurchaseOrderItem.product),
                                        selectinload(PurchaseOrder.supplier), selectinload(PurchaseOrder.creator))
    if status:
        q = q.filter(PurchaseOrder.status == status)
    if supplier_id:
        q = q.filter(PurchaseOrder.supplier_id == supplier_id)
    return [to_out(p) for p in q.order_by(PurchaseOrder.id.desc()).limit(limit).all()]


@router.get("/purchase-orders/{po_id}", response_model=POOut)
def get_po(po_id: int, db: Session = Depends(get_db), _: User = Depends(require_roles(*VIEWERS))):
    return to_out(_load(db, po_id))


@router.post("/purchase-orders", response_model=POOut, status_code=201)
def create_po(data: POIn, db: Session = Depends(get_db), user: User = Depends(require_roles(*BUYERS))):
    supplier = db.get(Supplier, data.supplier_id)
    if not supplier or not supplier.is_active:
        raise HTTPException(400, "Supplier tidak ditemukan atau nonaktif")
    merged: dict[int, tuple[int, float | None]] = {}
    for it in data.items:
        q, c = merged.get(it.product_id, (0, it.unit_cost))
        merged[it.product_id] = (q + it.qty, c)
    now = local_now()
    seq = (db.query(func.count(PurchaseOrder.id))
           .filter(PurchaseOrder.po_number.like(f"PO-{now:%Y%m%d}-%")).scalar() or 0) + 1
    po = PurchaseOrder(po_number=f"PO-{now:%Y%m%d}-{seq:03d}", supplier_id=supplier.id, status=POStatus.ORDERED,
                       order_date=now, expected_date=data.expected_date, note=data.note, created_by=user.id)
    total = 0.0
    for pid, (qty, cost) in merged.items():
        product = db.get(Product, pid)
        if not product:
            raise HTTPException(400, f"Produk id={pid} tidak ditemukan")
        unit = float(cost) if cost is not None else float(product.cost_price)
        po.items.append(PurchaseOrderItem(product_id=pid, qty_ordered=qty, qty_received=0, unit_cost=unit))
        total += unit * qty
    po.total_amount = total
    db.add(po)
    db.flush()
    log(db, user, "CREATE", "purchase_order", po.id, f"{po.po_number} {supplier.name} total={total:,.0f}")
    db.commit()
    return to_out(_load(db, po.id))


@router.post("/purchase-orders/{po_id}/receive", response_model=POOut)
def receive_po(po_id: int, data: ReceiveIn, db: Session = Depends(get_db), user: User = Depends(require_roles(*BUYERS))):
    """Terima barang (boleh sebagian). Stok bertambah & tercatat sebagai mutasi IN."""
    po = _load(db, po_id)
    if po.status not in (POStatus.ORDERED, POStatus.PARTIAL):
        raise HTTPException(400, f"PO berstatus {po.status.value} tidak bisa menerima barang")
    by_id = {i.id: i for i in po.items}
    total_in = 0
    try:
        for r in data.items:
            item = by_id.get(r.item_id)
            if not item:
                raise HTTPException(400, f"Item id={r.item_id} bukan bagian dari {po.po_number}")
            if r.qty == 0:
                continue
            remaining = item.qty_ordered - item.qty_received
            if r.qty > remaining:
                raise HTTPException(400, f"Jumlah diterima {item.product.name} ({r.qty}) melebihi sisa pesanan ({remaining})")
            item.qty_received += r.qty
            product = lock_product(db, item.product_id)
            apply_movement(db, product, r.qty, MovementType.IN, user, reference=po.po_number,
                           note=data.note or f"Penerimaan {po.supplier.name}")
            total_in += r.qty
        if total_in == 0:
            raise HTTPException(400, "Isi minimal satu jumlah barang yang diterima")
        done = all(i.qty_received >= i.qty_ordered for i in po.items)
        po.status = POStatus.RECEIVED if done else POStatus.PARTIAL
        if done:
            po.closed_at = local_now()
        log(db, user, "RECEIVE", "purchase_order", po.id, f"{po.po_number} +{total_in} unit -> {po.status.value}")
        db.commit()
    except Exception:
        db.rollback()
        raise
    return to_out(_load(db, po.id))


@router.post("/purchase-orders/{po_id}/cancel", response_model=POOut)
def cancel_po(po_id: int, db: Session = Depends(get_db), user: User = Depends(require_roles(*BUYERS))):
    po = _load(db, po_id)
    if po.status not in (POStatus.ORDERED, POStatus.PARTIAL):
        raise HTTPException(400, f"PO berstatus {po.status.value} tidak bisa dibatalkan")
    po.status = POStatus.CANCELLED
    po.closed_at = local_now()
    log(db, user, "CANCEL", "purchase_order", po.id, po.po_number)
    db.commit()
    return to_out(_load(db, po.id))


# ---------- Pengaturan toko ----------
def get_settings_row(db: Session) -> StoreSetting:
    s = db.get(StoreSetting, 1)
    if s is None:
        s = StoreSetting(id=1, **DEFAULT_SETTINGS)
        db.add(s)
        db.commit()
    return s


@router.get("/settings", response_model=SettingsOut)
def read_settings(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return get_settings_row(db)


@router.put("/settings", response_model=SettingsOut)
def write_settings(data: SettingsIn, db: Session = Depends(get_db), user: User = Depends(require_roles(Role.ADMIN))):
    s = get_settings_row(db)
    for k, v in data.model_dump().items():
        setattr(s, k, v)
    log(db, user, "UPDATE", "settings", 1, data.store_name)
    db.commit()
    return s
