"""Ekspor laporan ke Excel (.xlsx) dan PDF.

GET /api/reports/{kind}?format=xlsx|pdf&start=YYYY-MM-DD&end=YYYY-MM-DD
kind: sales | inventory | restock | purchase-orders
"""
import io
from dataclasses import dataclass, field
from datetime import date, datetime, time

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from ..database import get_db
from ..deps import require_roles
from ..models import (Category, Product, PurchaseOrder, PurchaseOrderItem, Role, Sale, SaleItem, User)
from ..services import forecast as fc
from ..services.audit import log
from ..memory import release_memory
from ..timeutil import now as local_now, today as local_today
from .purchasing import get_settings_row

router = APIRouter(prefix="/api/reports", tags=["Laporan"])

PO_LABEL = {"ORDERED": "Dipesan", "PARTIAL": "Diterima sebagian", "RECEIVED": "Selesai", "CANCELLED": "Dibatalkan"}
ACCESS = {
    "sales": (Role.OWNER, Role.ADMIN),
    "inventory": (Role.OWNER, Role.ADMIN, Role.GUDANG),
    "restock": (Role.OWNER, Role.ADMIN, Role.GUDANG),
    "purchase-orders": (Role.OWNER, Role.ADMIN, Role.GUDANG),
}


@dataclass
class Table:
    title: str
    columns: list[tuple[str, str]]          # (judul kolom, tipe: text|int|money|pct|float)
    rows: list[list]
    total: list | None = None


@dataclass
class Report:
    title: str
    period: str
    summary: list[tuple[str, str]] = field(default_factory=list)
    tables: list[Table] = field(default_factory=list)
    filename: str = "laporan"


def _id(x: float, dec: int = 0) -> str:
    return f"{x:,.{dec}f}".replace(",", "X").replace(".", ",").replace("X", ".")


def _rp(x: float) -> str:
    return "Rp " + _id(x)


def _tgl(d) -> str:
    bulan = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]
    return f"{d.day} {bulan[d.month - 1]} {d.year}"


# ---------- Penyusun data laporan ----------
def build_sales(db: Session, start: date, end: date) -> Report:
    s, e = datetime.combine(start, time.min), datetime.combine(end, time.max)
    rev, ntx = db.execute(select(func.coalesce(func.sum(Sale.total_amount), 0), func.count(Sale.id))
                          .where(Sale.sale_date.between(s, e))).one()
    day = func.date(Sale.sale_date)
    rows = db.execute(select(Product.sku, Product.name, func.coalesce(Category.name, "-"),
                             func.sum(SaleItem.quantity), func.sum(SaleItem.subtotal))
                      .join(Sale, Sale.id == SaleItem.sale_id).join(Product, Product.id == SaleItem.product_id)
                      .outerjoin(Category, Category.id == Product.category_id)
                      .where(Sale.sale_date.between(s, e))
                      .group_by(Product.sku, Product.name, Category.name)
                      .order_by(func.sum(SaleItem.subtotal).desc())).all()
    daily = db.execute(select(day, func.count(Sale.id), func.sum(Sale.total_amount))
                       .where(Sale.sale_date.between(s, e)).group_by(day).order_by(day)).all()
    rev, ntx = float(rev), int(ntx)
    items = int(sum(r[3] for r in rows))
    per_product = [[r[0], r[1], r[2], int(r[3]), float(r[4]), (float(r[4]) / rev * 100) if rev else 0] for r in rows]
    per_day = [[_tgl(pd.Timestamp(d)), int(n), float(v or 0), float(v or 0) / n if n else 0] for d, n, v in daily]
    return Report(
        title="Laporan Penjualan", period=f"{_tgl(start)} – {_tgl(end)}",
        summary=[("Total omzet", _rp(rev)), ("Jumlah transaksi", _id(ntx)), ("Item terjual", _id(items)),
                 ("Rata-rata per transaksi", _rp(rev / ntx if ntx else 0))],
        tables=[
            Table("Penjualan per Produk",
                  [("SKU", "text"), ("Produk", "text"), ("Kategori", "text"), ("Qty", "int"),
                   ("Omzet", "money"), ("Kontribusi", "pct")],
                  per_product, ["", "TOTAL", "", items, rev, 100.0 if rev else 0]),
            Table("Penjualan Harian", [("Tanggal", "text"), ("Transaksi", "int"), ("Omzet", "money"),
                                       ("Rata-rata/transaksi", "money")], per_day,
                  ["TOTAL", ntx, rev, rev / ntx if ntx else 0]),
        ],
        filename=f"laporan-penjualan_{start}_{end}")


def build_inventory(db: Session) -> Report:
    prods = (db.query(Product).options(joinedload(Product.category)).filter(Product.is_active.is_(True))
             .order_by(Product.name).all())
    rows = [[p.sku, p.name, p.category.name if p.category else "-", p.stock, float(p.cost_price),
             p.stock * float(p.cost_price), float(p.unit_price), p.stock * float(p.unit_price)] for p in prods]
    tot_cost = sum(r[5] for r in rows)
    tot_sell = sum(r[7] for r in rows)
    return Report(
        title="Laporan Stok & Nilai Persediaan", period=f"Per {_tgl(local_now())}",
        summary=[("Jumlah SKU aktif", _id(len(rows))), ("Total unit", _id(sum(r[3] for r in rows))),
                 ("Nilai persediaan (harga pokok)", _rp(tot_cost)), ("Nilai persediaan (harga jual)", _rp(tot_sell))],
        tables=[Table("Persediaan per Produk",
                      [("SKU", "text"), ("Produk", "text"), ("Kategori", "text"), ("Stok", "int"),
                       ("Harga pokok", "money"), ("Nilai (pokok)", "money"), ("Harga jual", "money"),
                       ("Nilai (jual)", "money")],
                      rows, ["", "TOTAL", "", sum(r[3] for r in rows), "", tot_cost, "", tot_sell])],
        filename=f"laporan-persediaan_{local_today()}")


def build_restock(db: Session, horizon: int) -> Report:
    data = fc.restock_table(db, horizon)
    cost = {p.id: float(p.cost_price) for p in db.query(Product).all()}
    rows = [[r["status"], r["sku"], r["product_name"], r["current_stock"], r["avg_daily_pred"], r["reorder_point"],
             r["days_of_cover"] if r["days_of_cover"] is not None else "-", r["suggested_order_qty"],
             r["suggested_order_qty"] * cost.get(r["product_id"], 0)] for r in data]
    need = [r for r in rows if r[7] > 0]
    est = sum(r[8] for r in rows)
    return Report(
        title="Laporan Rekomendasi Restock", period=f"Horizon {horizon} hari · dibuat {_tgl(local_now())}",
        summary=[("Produk kritis", _id(sum(1 for r in rows if r[0] == "Kritis"))),
                 ("Perlu restock", _id(sum(1 for r in rows if r[0] == "Perlu restock"))),
                 ("Produk aman", _id(sum(1 for r in rows if r[0] == "Aman"))),
                 ("Estimasi biaya pemesanan", _rp(est))],
        tables=[Table("Rekomendasi per Produk",
                      [("Status", "text"), ("SKU", "text"), ("Produk", "text"), ("Stok", "int"),
                       ("Prediksi/hari", "float"), ("Titik pesan ulang", "float"), ("Cukup (hari)", "float"),
                       ("Saran pesan", "int"), ("Estimasi biaya", "money")],
                      rows, ["", "", "TOTAL", "", "", "", "", sum(r[7] for r in need), est])],
        filename=f"laporan-restock_{local_today()}")


def build_pos(db: Session, start: date, end: date) -> Report:
    s, e = datetime.combine(start, time.min), datetime.combine(end, time.max)
    pos = (db.query(PurchaseOrder).options(selectinload(PurchaseOrder.items).selectinload(PurchaseOrderItem.product),
                                           selectinload(PurchaseOrder.supplier))
           .filter(PurchaseOrder.order_date.between(s, e)).order_by(PurchaseOrder.order_date).all())
    rows, detail = [], []
    for p in pos:
        ordered = sum(i.qty_ordered for i in p.items)
        recv = sum(i.qty_received for i in p.items)
        rows.append([p.po_number, _tgl(p.order_date), p.supplier.name, PO_LABEL[p.status.value], ordered, recv,
                     (recv / ordered * 100) if ordered else 0, float(p.total_amount)])
        for i in p.items:
            detail.append([p.po_number, i.product.name, i.qty_ordered, i.qty_received, float(i.unit_cost),
                           float(i.unit_cost) * i.qty_ordered])
    active = [r for r in rows if r[3] != "Dibatalkan"]
    return Report(
        title="Laporan Purchase Order", period=f"{_tgl(start)} – {_tgl(end)}",
        summary=[("Jumlah PO", _id(len(rows))), ("PO selesai", _id(sum(1 for r in rows if r[3] == "Selesai"))),
                 ("PO berjalan", _id(sum(1 for r in rows if r[3] in ("Dipesan", "Diterima sebagian")))),
                 ("Nilai PO (tanpa yang dibatalkan)", _rp(sum(r[7] for r in active)))],
        tables=[Table("Daftar PO", [("No. PO", "text"), ("Tanggal", "text"), ("Supplier", "text"), ("Status", "text"),
                                    ("Qty pesan", "int"), ("Qty diterima", "int"), ("Diterima", "pct"),
                                    ("Nilai PO", "money")], rows,
                      ["TOTAL", "", "", "", sum(r[4] for r in rows), sum(r[5] for r in rows), "",
                       sum(r[7] for r in active)]),
                Table("Rincian Item PO", [("No. PO", "text"), ("Produk", "text"), ("Qty pesan", "int"),
                                          ("Qty diterima", "int"), ("Harga satuan", "money"), ("Subtotal", "money")],
                      detail)],
        filename=f"laporan-po_{start}_{end}")


# ---------- Renderer ----------
def _fmt(v, kind: str) -> str:
    if v == "" or v is None or isinstance(v, str):
        return "" if v is None else str(v)
    if kind == "money":
        return _rp(v)
    if kind == "pct":
        return f"{_id(v, 1)}%"
    if kind == "float":
        return _id(v, 1)
    if kind == "int":
        return _id(v)
    return str(v)


def render_xlsx(rep: Report, store: str) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter

    wb = Workbook()
    wb.remove(wb.active)
    head_fill = PatternFill("solid", fgColor="0064E6")
    thin = Side(style="thin", color="D9D9D9")
    numfmt = {"money": '"Rp" #,##0', "int": "#,##0", "float": "#,##0.0", "pct": '0.0"%"'}
    for t in rep.tables:
        ws = wb.create_sheet(t.title[:31])
        ws["A1"] = f"{rep.title} — {store}"
        ws["A1"].font = Font(bold=True, size=14)
        ws["A2"] = rep.period
        ws["A2"].font = Font(italic=True, color="666666")
        r0 = 4
        if t is rep.tables[0] and rep.summary:
            for k, (label, val) in enumerate(rep.summary):
                ws.cell(row=r0 + k, column=1, value=label).font = Font(bold=True)
                ws.cell(row=r0 + k, column=2, value=val)
            r0 += len(rep.summary) + 1
        for j, (name, _) in enumerate(t.columns, start=1):
            c = ws.cell(row=r0, column=j, value=name)
            c.font = Font(bold=True, color="FFFFFF")
            c.fill = head_fill
            c.alignment = Alignment(horizontal="center", vertical="center")
        for i, row in enumerate(t.rows, start=r0 + 1):
            for j, ((_, kind), v) in enumerate(zip(t.columns, row), start=1):
                c = ws.cell(row=i, column=j, value=v)
                c.border = Border(bottom=thin)
                if kind in numfmt and isinstance(v, (int, float)):
                    c.number_format = numfmt[kind]
        if t.total:
            tr = r0 + len(t.rows) + 1
            for j, ((_, kind), v) in enumerate(zip(t.columns, t.total), start=1):
                c = ws.cell(row=tr, column=j, value=v if v != "" else None)
                c.font = Font(bold=True)
                c.border = Border(top=Side(style="medium"))
                if kind in numfmt and isinstance(v, (int, float)):
                    c.number_format = numfmt[kind]
        for j, (name, kind) in enumerate(t.columns, start=1):
            width = max([len(name)] + [len(_fmt(r[j - 1], kind)) for r in t.rows[:500]] + [10])
            ws.column_dimensions[get_column_letter(j)].width = min(width + 2, 45)
        ws.freeze_panes = ws.cell(row=r0 + 1, column=1)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def render_pdf(rep: Report, store: dict) -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table as RLTable, TableStyle

    buf = io.BytesIO()
    wide = max(len(t.columns) for t in rep.tables) > 6
    page = landscape(A4) if wide else A4
    doc = SimpleDocTemplate(buf, pagesize=page, leftMargin=14 * mm, rightMargin=14 * mm,
                            topMargin=14 * mm, bottomMargin=14 * mm, title=rep.title)
    ss = getSampleStyleSheet()
    blue = colors.HexColor("#0064E6")
    elems = [Paragraph(f"<b>{store['store_name']}</b>", ss["Normal"]),
             Paragraph(" · ".join(x for x in (store.get("address"), store.get("phone")) if x), ss["Normal"]),
             Spacer(1, 6 * mm), Paragraph(rep.title, ss["Title"]), Paragraph(rep.period, ss["Normal"]),
             Spacer(1, 5 * mm)]
    if rep.summary:
        st = RLTable([[k, v] for k, v in rep.summary], hAlign="LEFT", colWidths=[70 * mm, 60 * mm])
        st.setStyle(TableStyle([("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"), ("FONTSIZE", (0, 0), (-1, -1), 9.5),
                                ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
        elems += [st, Spacer(1, 6 * mm)]
    avail = page[0] - 28 * mm
    from reportlab.lib.styles import ParagraphStyle
    hstyle = ParagraphStyle("th", fontName="Helvetica-Bold", fontSize=8, leading=9.5, textColor=colors.white)
    hstyle_r = ParagraphStyle("thr", parent=hstyle, alignment=2)
    for t in rep.tables:
        header = [Paragraph(c, hstyle if k == "text" else hstyle_r) for c, k in t.columns]
        data = [header] + [[_fmt(v, k) for v, (_, k) in zip(r, t.columns)] for r in t.rows]
        if t.total:
            data.append([_fmt(v, k) for v, (_, k) in zip(t.total, t.columns)])
        wide_cols = {"Produk", "Supplier"}
        weights = [2.6 if c in wide_cols else 1.3 if k == "text" else 1.6 if k == "money" else 1.0
                   for c, k in t.columns]
        widths = [avail * w / sum(weights) for w in weights]
        tb = RLTable(data, colWidths=widths, repeatRows=1)
        style = [("BACKGROUND", (0, 0), (-1, 0), blue), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                 ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"), ("FONTSIZE", (0, 0), (-1, -1), 8),
                 ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F4F6F8")]),
                 ("LINEBELOW", (0, 0), (-1, -1), 0.25, colors.HexColor("#D9D9D9")),
                 ("VALIGN", (0, 0), (-1, -1), "MIDDLE")]
        for j, (_, k) in enumerate(t.columns):
            if k != "text":
                style.append(("ALIGN", (j, 0), (j, -1), "RIGHT"))
        if t.total:
            style += [("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                      ("LINEABOVE", (0, -1), (-1, -1), 1, colors.black), ("BACKGROUND", (0, -1), (-1, -1), colors.white)]
        tb.setStyle(TableStyle(style))
        elems += [Paragraph(f"<b>{t.title}</b>", ss["Heading3"]), tb, Spacer(1, 6 * mm)]
    elems.append(Paragraph(f"<font size=7 color='#888888'>Dicetak dari SIPENA pada {local_now():%d-%m-%Y %H:%M}</font>",
                           ss["Normal"]))

    def footer(canvas, d):
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(colors.grey)
        canvas.drawRightString(page[0] - 14 * mm, 8 * mm, f"Halaman {d.page}")

    doc.build(elems, onFirstPage=footer, onLaterPages=footer)
    return buf.getvalue()


@router.get("/{kind}")
def export(kind: str, format: str = Query("xlsx", pattern="^(xlsx|pdf)$"), start: date | None = None,
           end: date | None = None, horizon: int = Query(14, ge=7, le=90), db: Session = Depends(get_db),
           user: User = Depends(require_roles(Role.OWNER, Role.ADMIN, Role.GUDANG))):
    if kind not in ACCESS:
        raise HTTPException(404, "Jenis laporan tidak dikenal")
    if user.role not in ACCESS[kind]:
        raise HTTPException(403, f"Akses ditolak untuk peran '{user.role.value}'")
    if kind in ("sales", "purchase-orders"):
        if not start or not end:
            raise HTTPException(400, "Isi tanggal awal dan akhir")
        if end < start:
            raise HTTPException(400, "Tanggal akhir harus >= tanggal awal")
    rep = {"sales": lambda: build_sales(db, start, end), "inventory": lambda: build_inventory(db),
           "restock": lambda: build_restock(db, horizon), "purchase-orders": lambda: build_pos(db, start, end)}[kind]()
    st = get_settings_row(db)
    store = {"store_name": st.store_name, "address": st.address, "phone": st.phone}
    if format == "xlsx":
        content = render_xlsx(rep, st.store_name)
        media = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    else:
        content = render_pdf(rep, store)
        media = "application/pdf"
    log(db, user, "EXPORT", "report", kind, format)
    db.commit()
    release_memory()
    return StreamingResponse(io.BytesIO(content), media_type=media,
                             headers={"Content-Disposition": f'attachment; filename="{rep.filename}.{format}"'})
