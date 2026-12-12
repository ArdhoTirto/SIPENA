"""Skema request/response (Pydantic) untuk validasi data API."""
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from .models import MovementType, Role


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- Auth & User ----------
class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: Role
    full_name: str


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=50)
    full_name: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=6)
    role: Role


class UserUpdate(BaseModel):
    full_name: str | None = None
    role: Role | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=6)


class UserOut(ORM):
    id: int
    username: str
    full_name: str
    role: Role
    is_active: bool
    created_at: datetime | None = None


# ---------- Master data ----------
class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class CategoryOut(ORM):
    id: int
    name: str


class ProductIn(BaseModel):
    sku: str | None = Field(default=None, max_length=50)  # kosong = dibuat otomatis
    name: str = Field(min_length=1, max_length=150)
    category_id: int | None = None
    unit_price: float = Field(gt=0)
    cost_price: float = Field(ge=0, default=0)
    lead_time_days: int = Field(ge=0, le=90, default=3)


class ProductUpdate(BaseModel):
    name: str | None = None
    category_id: int | None = None
    unit_price: float | None = Field(default=None, gt=0)
    cost_price: float | None = Field(default=None, ge=0)
    lead_time_days: int | None = Field(default=None, ge=0, le=90)
    is_active: bool | None = None


class ProductOut(ORM):
    id: int
    sku: str
    name: str
    category_id: int | None
    category_name: str | None = None
    unit_price: float
    cost_price: float
    stock: int
    lead_time_days: int
    is_active: bool


# ---------- Penjualan ----------
class SaleItemIn(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)


class SaleIn(BaseModel):
    items: list[SaleItemIn] = Field(min_length=1)
    payment_method: str = Field(default="tunai", pattern="^(tunai|qris|transfer|debit)$")


class SaleItemOut(ORM):
    product_id: int
    product_name: str
    quantity: int
    unit_price: float
    subtotal: float


class SaleOut(ORM):
    id: int
    invoice_no: str
    sale_date: datetime
    cashier_name: str | None
    total_amount: float
    payment_method: str
    source: str
    items: list[SaleItemOut] = []


# ---------- Stok ----------
class StockInRequest(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)
    reference: str | None = Field(default=None, max_length=60)
    note: str | None = Field(default=None, max_length=255)


class StockAdjustRequest(BaseModel):
    product_id: int
    new_stock: int = Field(ge=0)
    note: str = Field(min_length=3, max_length=255)


class StockMovementOut(ORM):
    id: int
    product_id: int
    product_name: str
    movement_type: MovementType
    quantity: int
    stock_after: int
    reference: str | None
    note: str | None
    username: str | None
    created_at: datetime


# ---------- Forecast ----------
class ForecastPoint(BaseModel):
    date: str
    qty: float
    lo: float | None = None
    hi: float | None = None


class ForecastOut(BaseModel):
    product_id: int
    product_name: str
    model_version: str
    horizon_days: int
    history: list[ForecastPoint]
    forecast: list[ForecastPoint]
    total_pred_qty: float
    total_pred_revenue: float
    avg_daily_pred: float
    current_stock: int
    lead_time_days: int
    safety_stock: float
    reorder_point: float
    suggested_order_qty: int
    status: str
    insight: str
    sigma: float = 0
    backtest_wape: float | None = None
    backtest_rmse: float | None = None


class RestockRow(BaseModel):
    product_id: int
    sku: str
    product_name: str
    current_stock: int
    avg_daily_pred: float
    reorder_point: float
    suggested_order_qty: int
    days_of_cover: float | None
    status: str


# ---------- Supplier & PO ----------
class SupplierIn(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    contact_person: str | None = Field(default=None, max_length=100)
    phone: str | None = Field(default=None, max_length=30)
    email: str | None = Field(default=None, max_length=120)
    address: str | None = Field(default=None, max_length=255)


class SupplierUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    contact_person: str | None = None
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    is_active: bool | None = None


class SupplierOut(ORM):
    id: int
    name: str
    contact_person: str | None
    phone: str | None
    email: str | None
    address: str | None
    is_active: bool


class POItemIn(BaseModel):
    product_id: int
    qty: int = Field(gt=0, le=1_000_000)
    unit_cost: float | None = Field(default=None, ge=0)  # kosong = harga pokok produk


class POIn(BaseModel):
    supplier_id: int
    items: list[POItemIn] = Field(min_length=1)
    expected_date: datetime | None = None
    note: str | None = Field(default=None, max_length=255)


class ReceiveItemIn(BaseModel):
    item_id: int
    qty: int = Field(ge=0)


class ReceiveIn(BaseModel):
    items: list[ReceiveItemIn] = Field(min_length=1)
    note: str | None = Field(default=None, max_length=255)


class POItemOut(BaseModel):
    id: int
    product_id: int
    product_name: str
    qty_ordered: int
    qty_received: int
    unit_cost: float
    subtotal: float


class POOut(BaseModel):
    id: int
    po_number: str
    supplier_id: int
    supplier_name: str
    status: str
    order_date: datetime
    expected_date: datetime | None
    closed_at: datetime | None
    note: str | None
    total_amount: float
    created_by: str | None
    items: list[POItemOut]


# ---------- Pengaturan toko ----------
class SettingsIn(BaseModel):
    store_name: str = Field(min_length=2, max_length=120)
    address: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=30)
    receipt_footer: str | None = Field(default=None, max_length=255)


class SettingsOut(ORM):
    store_name: str
    address: str | None
    phone: str | None
    receipt_footer: str | None
