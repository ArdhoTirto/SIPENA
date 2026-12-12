from fastapi import HTTPException
from sqlalchemy.orm import Session

from ..models import MovementType, Product, StockMovement, User


def lock_product(db: Session, product_id: int) -> Product:
    """Ambil produk dengan row-lock (PostgreSQL) agar stok aman dari transaksi bersamaan."""
    product = db.query(Product).filter(Product.id == product_id).with_for_update().first()
    if product is None:
        raise HTTPException(404, f"Produk id={product_id} tidak ditemukan")
    return product


def apply_movement(db: Session, product: Product, qty: int, mtype: MovementType,
                   user: User | None, reference: str | None = None, note: str | None = None) -> StockMovement:
    """qty bertanda (+ masuk, - keluar). Stok tidak boleh negatif."""
    new_stock = product.stock + qty
    if new_stock < 0:
        raise HTTPException(400, f"Stok '{product.name}' tidak cukup (tersedia {product.stock}, diminta {-qty})")
    product.stock = new_stock
    mv = StockMovement(product_id=product.id, movement_type=mtype, quantity=qty, stock_after=new_stock,
                       reference=reference, note=note, user_id=user.id if user else None)
    db.add(mv)
    return mv
