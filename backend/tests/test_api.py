import pytest


def _product(client, h, name):
    return next(p for p in client.get("/api/products", headers=h).json() if p["name"] == name)


# ---------- Autentikasi ----------
def test_login_wrong_password(client):
    r = client.post("/api/auth/login", data={"username": "admin", "password": "salah"})
    assert r.status_code == 401


def test_requires_token(client):
    assert client.get("/api/products").status_code == 401


def test_me(client, tokens):
    assert client.get("/api/auth/me", headers=tokens["kasir"]).json()["role"] == "kasir"


# ---------- RBAC ----------
@pytest.mark.parametrize("role,method,url,expected", [
    ("kasir", "get", "/api/users", 403),
    ("owner", "get", "/api/users", 403),
    ("admin", "get", "/api/users", 200),
    ("kasir", "get", "/api/analytics/range", 403),
    ("owner", "get", "/api/analytics/range", 200),
    ("kasir", "post", "/api/inventory/stock-in", 403),
    ("gudang", "post", "/api/sales", 403),
    ("gudang", "get", "/api/forecast/restock", 200),
    ("owner", "post", "/api/forecast/model/retrain", 403),
    ("kasir", "get", "/api/audit-logs", 403),
])
def test_rbac(client, tokens, role, method, url, expected):
    r = getattr(client, method)(url, headers=tokens[role], **({"json": {}} if method == "post" else {}))
    if expected == 403:
        assert r.status_code == 403, r.text
    else:  # lolos otorisasi (boleh 422 body kosong / 503 model belum dilatih)
        assert r.status_code not in (401, 403), r.text


def test_admin_create_user_and_duplicate(client, tokens):
    body = {"username": "kasir2", "full_name": "Kasir Dua", "password": "rahasia1", "role": "kasir"}
    assert client.post("/api/users", json=body, headers=tokens["admin"]).status_code == 201
    assert client.post("/api/users", json=body, headers=tokens["admin"]).status_code == 409


# ---------- Transaksi & stok ----------
def test_sale_reduces_stock_and_logs_movement(client, tokens):
    p = _product(client, tokens["kasir"], "Kopi Susu")
    r = client.post("/api/sales", json={"items": [{"product_id": p["id"], "quantity": 3}], "payment_method": "qris"},
                    headers=tokens["kasir"])
    assert r.status_code == 201, r.text
    sale = r.json()
    assert sale["total_amount"] == pytest.approx(3 * p["unit_price"])
    assert _product(client, tokens["kasir"], "Kopi Susu")["stock"] == p["stock"] - 3
    mv = client.get(f"/api/inventory/movements?product_id={p['id']}", headers=tokens["gudang"]).json()[0]
    assert mv["movement_type"] == "OUT_SALE" and mv["reference"] == sale["invoice_no"]


def test_sale_insufficient_stock_is_rolled_back(client, tokens):
    a = _product(client, tokens["kasir"], "Roti Bakar")
    b = _product(client, tokens["kasir"], "Teh Manis")
    r = client.post("/api/sales", json={"items": [{"product_id": a["id"], "quantity": 1},
                                                  {"product_id": b["id"], "quantity": 99999}]},
                    headers=tokens["kasir"])
    assert r.status_code == 400
    assert _product(client, tokens["kasir"], "Roti Bakar")["stock"] == a["stock"]  # tidak berubah


def test_kasir_sees_only_own_sales(client, tokens):
    sales = client.get("/api/sales?source=pos", headers=tokens["kasir"]).json()
    assert sales and all(s["cashier_name"] == "Kasir" for s in sales)
    assert client.get("/api/sales?source=import&limit=5", headers=tokens["kasir"]).json() == []


def test_stock_in_and_adjust(client, tokens):
    p = _product(client, tokens["gudang"], "Teh Manis")
    r = client.post("/api/inventory/stock-in", json={"product_id": p["id"], "quantity": 20, "reference": "PO-1"},
                    headers=tokens["gudang"])
    assert r.json()["stock_after"] == p["stock"] + 20
    r = client.post("/api/inventory/adjust", json={"product_id": p["id"], "new_stock": 10, "note": "opname"},
                    headers=tokens["gudang"])
    assert r.json()["stock_after"] == 10 and r.json()["movement_type"] == "ADJUST"


def test_validation_rejects_negative_qty(client, tokens):
    p = _product(client, tokens["kasir"], "Teh Manis")
    r = client.post("/api/sales", json={"items": [{"product_id": p["id"], "quantity": -1}]}, headers=tokens["kasir"])
    assert r.status_code == 422


# ---------- Analitik, model, forecast ----------
def test_overview(client, tokens):
    rng = client.get("/api/analytics/range", headers=tokens["owner"]).json()
    r = client.get(f"/api/analytics/overview?start={rng['min_date']}&end={rng['max_date']}", headers=tokens["owner"])
    data = r.json()
    assert data["kpi"]["transactions"] > 1000 and data["kpi"]["top_product"] == "Kopi Susu"
    assert len(data["by_weekday"]) == 7


def test_retrain_then_forecast_and_restock(client, tokens):
    assert client.get("/api/forecast/restock", headers=tokens["owner"]).status_code == 503  # belum ada model
    meta = client.post("/api/forecast/model/retrain", headers=tokens["admin"]).json()
    assert meta["best_model"] and meta["results"]
    p = _product(client, tokens["owner"], "Kopi Susu")
    f = client.get(f"/api/forecast/{p['id']}?horizon=14", headers=tokens["owner"]).json()
    assert len(f["forecast"]) == 14 and f["total_pred_qty"] > 0
    assert f["status"] in ("Aman", "Perlu restock", "Kritis") and f["insight"]
    rows = client.get("/api/forecast/restock?horizon=14", headers=tokens["gudang"]).json()
    assert {r["product_name"] for r in rows} >= {"Kopi Susu", "Roti Bakar", "Teh Manis"}


def test_csv_import_with_mapping(client, tokens):
    csv = "Tanggal,Barang,Harga,Qty\n2026-01-05,Pisang Goreng,5000,4\n2026-01-06,Pisang Goreng,5000,abc\n"
    r = client.post("/api/imports/sales", headers=tokens["owner"],
                    files={"file": ("jual.csv", csv, "text/csv")},
                    data={"col_date": "Tanggal", "col_product": "Barang", "col_price": "Harga", "col_qty": "Qty"})
    assert r.status_code == 200, r.text
    assert r.json()["rows_valid"] == 1 and r.json()["new_products"] == 1


def test_audit_log_records_actions(client, tokens):
    actions = {a["action"] for a in client.get("/api/audit-logs", headers=tokens["admin"]).json()}
    assert {"LOGIN", "CREATE", "STOCK_IN", "RETRAIN"} <= actions


def test_today_partial_sales_do_not_drag_forecast(client, tokens):
    """Penjualan kasir hari ini (hari belum lengkap) tidak boleh menurunkan prediksi."""
    client.post("/api/forecast/model/retrain", headers=tokens["admin"])
    p = _product(client, tokens["owner"], "Teh Manis")
    before = client.get(f"/api/forecast/{p['id']}?horizon=7", headers=tokens["owner"]).json()
    client.post("/api/inventory/stock-in", json={"product_id": p["id"], "quantity": 5}, headers=tokens["gudang"])
    client.post("/api/sales", json={"items": [{"product_id": p["id"], "quantity": 1}]}, headers=tokens["kasir"])
    after = client.get(f"/api/forecast/{p['id']}?horizon=7", headers=tokens["owner"]).json()
    assert after["forecast"][0]["date"] == before["forecast"][0]["date"]
    assert after["total_pred_qty"] == pytest.approx(before["total_pred_qty"], rel=0.01)


def test_csv_import_skips_empty_product_and_bad_rows(client, tokens):
    csv = ("Tgl,Nama,Harga,Jml\n2026-01-05,Kerupuk,2000,3\n2026-01-05,,2000,1\n"
           "salah,Kerupuk,2000,1\n2026-01-06,Kerupuk,-5,1\n2026-01-06,Kerupuk,2000,0\n")
    r = client.post("/api/imports/sales", headers=tokens["owner"], files={"file": ("a.csv", csv, "text/csv")},
                    data={"col_date": "Tgl", "col_product": "Nama", "col_price": "Harga", "col_qty": "Jml"})
    assert r.status_code == 200, r.text
    assert r.json()["rows_valid"] == 1 and r.json()["rows_dropped"] == 4


def test_web_retrain_can_be_disabled(client, tokens, monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "ALLOW_WEB_RETRAIN", False)
    r = client.post("/api/forecast/model/retrain", headers=tokens["admin"])
    assert r.status_code == 400 and "laptop" in r.json()["detail"]


def test_restock_cache_refreshes_after_stock_change(client, tokens):
    client.post("/api/forecast/model/retrain", headers=tokens["admin"])
    p = _product(client, tokens["gudang"], "Teh Manis")
    before = next(r for r in client.get("/api/forecast/restock", headers=tokens["gudang"]).json() if r["product_id"] == p["id"])
    client.post("/api/inventory/stock-in", json={"product_id": p["id"], "quantity": 37}, headers=tokens["gudang"])
    after = next(r for r in client.get("/api/forecast/restock", headers=tokens["gudang"]).json() if r["product_id"] == p["id"])
    assert after["current_stock"] == before["current_stock"] + 37


def test_import_rejects_wrong_product_mapping(client, tokens):
    """Salah pilih kolom (mis. No Nota sebagai Nama Barang) tidak boleh membuat ribuan produk."""
    rows = "\n".join(f"NT-{i:05d},2026-01-01,Barang,10000,1" for i in range(300))
    csv = "nota,tgl,nama,harga,qty\n" + rows
    r = client.post("/api/imports/sales", headers=tokens["admin"], files={"file": ("x.csv", csv, "text/csv")},
                    data={"col_date": "tgl", "col_product": "nota", "col_price": "harga", "col_qty": "qty"})
    assert r.status_code == 400 and "produk baru" in r.json()["detail"]


def test_import_rejects_same_column_for_two_fields(client, tokens):
    """Kolom yang sama dipilih untuk No Nota dan Nama Barang -> 400, bukan error server (DEF-02)."""
    csv = "Nota,Tgl,Harga,Qty\nA1,2026-01-01,1000,1\n"
    r = client.post("/api/imports/sales", headers=tokens["owner"], files={"file": ("x.csv", csv, "text/csv")},
                    data={"col_date": "Tgl", "col_product": "Nota", "col_price": "Harga", "col_qty": "Qty",
                          "col_invoice": "Nota"})
    assert r.status_code == 400 and "lebih dari satu" in r.json()["detail"]


def test_login_lockout_after_repeated_failures(client):
    """Anti brute force: setelah 5 kali gagal, login dikunci sementara (DEF-04)."""
    from app.services import login_guard
    for _ in range(5):
        assert client.post("/api/auth/login", data={"username": "gudang", "password": "x"}).status_code == 401
    r = client.post("/api/auth/login", data={"username": "gudang", "password": "gudang123"})
    assert r.status_code == 429
    login_guard._fails.clear()
    assert client.post("/api/auth/login", data={"username": "gudang", "password": "gudang123"}).status_code == 200


def test_security_headers_and_cors(client):
    r = client.get("/api/health", headers={"Origin": "https://situs-lain.com"})
    assert r.headers["x-content-type-options"] == "nosniff" and r.headers["x-frame-options"] == "DENY"
    assert "content-security-policy" in r.headers
    assert r.headers.get("access-control-allow-origin") != "*"
