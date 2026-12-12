from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models import Category, Product, Role, User
from ..schemas import CategoryIn, CategoryOut, ProductIn, ProductOut, ProductUpdate
from ..services.audit import log

router = APIRouter(prefix="/api", tags=["Master Data"])


def to_out(p: Product) -> ProductOut:
    out = ProductOut.model_validate(p)
    out.category_name = p.category.name if p.category else None
    return out


@router.get("/categories", response_model=list[CategoryOut])
def list_categories(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.query(Category).order_by(Category.name).all()


@router.post("/categories", response_model=CategoryOut, status_code=201)
def create_category(data: CategoryIn, db: Session = Depends(get_db), u: User = Depends(require_roles(Role.ADMIN))):
    if db.query(Category).filter(Category.name == data.name).first():
        raise HTTPException(409, "Kategori sudah ada")
    c = Category(name=data.name)
    db.add(c)
    db.flush()
    log(db, u, "CREATE", "category", c.id, c.name)
    db.commit()
    return c


@router.get("/products", response_model=list[ProductOut])
def list_products(q: str | None = None, active_only: bool = True, low_stock: int | None = Query(None, ge=0),
                  db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    query = db.query(Product).options(joinedload(Product.category))
    if active_only:
        query = query.filter(Product.is_active.is_(True))
    if q:
        like = f"%{q}%"
        query = query.filter((Product.name.ilike(like)) | (Product.sku.ilike(like)))
    if low_stock is not None:
        query = query.filter(Product.stock <= low_stock)
    return [to_out(p) for p in query.order_by(Product.name).all()]


@router.get("/products/{product_id}", response_model=ProductOut)
def get_product(product_id: int, db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    p = db.get(Product, product_id)
    if not p:
        raise HTTPException(404, "Produk tidak ditemukan")
    return to_out(p)


@router.post("/products", response_model=ProductOut, status_code=201)
def create_product(data: ProductIn, db: Session = Depends(get_db), u: User = Depends(require_roles(Role.ADMIN))):
    if not data.sku:
        data.sku = f"PRD-{(db.query(func.max(Product.id)).scalar() or 0) + 1:04d}"
    if db.query(Product).filter((Product.sku == data.sku) | (Product.name == data.name)).first():
        raise HTTPException(409, "SKU atau nama produk sudah ada")
    if data.category_id and not db.get(Category, data.category_id):
        raise HTTPException(400, "Kategori tidak ditemukan")
    p = Product(**data.model_dump(), stock=0)
    db.add(p)
    db.flush()
    log(db, u, "CREATE", "product", p.id, f"{p.sku} {p.name}")
    db.commit()
    db.refresh(p)
    return to_out(p)


@router.patch("/products/{product_id}", response_model=ProductOut)
def update_product(product_id: int, data: ProductUpdate, db: Session = Depends(get_db),
                   u: User = Depends(require_roles(Role.ADMIN))):
    p = db.get(Product, product_id)
    if not p:
        raise HTTPException(404, "Produk tidak ditemukan")
    changes = data.model_dump(exclude_unset=True)
    for k, v in changes.items():
        setattr(p, k, v)
    log(db, u, "UPDATE", "product", p.id, str(changes))
    db.commit()
    db.refresh(p)
    return to_out(p)
