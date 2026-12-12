import io

import pytest


def _product(client, h, name):
    return next(p for p in client.get("/api/products", headers=h).json() if p["name"] == name)


@pytest.fixture(scope="module")
def supplier(client, tokens):
    r = client.post("/api/suppliers", json={"name": "CV Uji Pemasok", "phone": "0812"}, headers=tokens["gudang"])
    assert r.status_code == 201, r.text
    return r.json()


def test_supplier_rbac_and_duplicate(client, tokens, supplier):
    assert client.post("/api/suppliers", json={"name": "Lain"}, headers=tokens["kasir"]).status_code == 403
    assert client.get("/api/suppliers", headers=tokens["kasir"]).status_code == 403
    assert client.get("/api/suppliers", headers=tokens["owner"]).status_code == 200
    assert client.post("/api/suppliers", json={"name": "cv uji pemasok"}, headers=tokens["admin"]).status_code == 409


def test_po_partial_then_full_receive(client, tokens, supplier):
    p = _product(client, tokens["gudang"], "Roti Bakar")
    r = client.post("/api/purchase-orders", headers=tokens["gudang"], json={
        "supplier_id": supplier["id"], "items": [{"product_id": p["id"], "qty": 100, "unit_cost": 9000}]})
    assert r.status_code == 201, r.text
    po = r.json()
    assert po["status"] == "ORDERED" and po["total_amount"] == 900000 and po["po_number"].startswith("PO-")
    assert _product(client, tokens["gudang"], "Roti Bakar")["stock"] == p["stock"]  # belum datang
    item = po["items"][0]["id"]

    r = client.post(f"/api/purchase-orders/{po['id']}/receive", json={"items": [{"item_id": item, "qty": 60}]},
                    headers=tokens["gudang"])
    assert r.json()["status"] == "PARTIAL"
    assert _product(client, tokens["gudang"], "Roti Bakar")["stock"] == p["stock"] + 60
    mv = client.get(f"/api/inventory/movements?product_id={p['id']}", headers=tokens["gudang"]).json()[0]
    assert mv["reference"] == po["po_number"] and mv["quantity"] == 60

    over = client.post(f"/api/purchase-orders/{po['id']}/receive", json={"items": [{"item_id": item, "qty": 41}]},
                       headers=tokens["gudang"])
    assert over.status_code == 400  # melebihi sisa 40
    r = client.post(f"/api/purchase-orders/{po['id']}/receive", json={"items": [{"item_id": item, "qty": 40}]},
                    headers=tokens["gudang"])
    assert r.json()["status"] == "RECEIVED" and r.json()["closed_at"]
    assert _product(client, tokens["gudang"], "Roti Bakar")["stock"] == p["stock"] + 100
    again = client.post(f"/api/purchase-orders/{po['id']}/receive", json={"items": [{"item_id": item, "qty": 1}]},
                        headers=tokens["gudang"])
    assert again.status_code == 400


def test_po_cancel_and_default_cost(client, tokens, supplier):
    p = _product(client, tokens["admin"], "Teh Manis")
    po = client.post("/api/purchase-orders", headers=tokens["admin"], json={
        "supplier_id": supplier["id"], "items": [{"product_id": p["id"], "qty": 5}]}).json()
    assert po["items"][0]["unit_cost"] == p["cost_price"]  # harga pokok produk
    assert client.post(f"/api/purchase-orders/{po['id']}/cancel", headers=tokens["kasir"]).status_code == 403
    r = client.post(f"/api/purchase-orders/{po['id']}/cancel", headers=tokens["gudang"])
    assert r.json()["status"] == "CANCELLED"
    assert client.post(f"/api/purchase-orders/{po['id']}/receive", headers=tokens["gudang"],
                       json={"items": [{"item_id": po["items"][0]["id"], "qty": 1}]}).status_code == 400
    assert client.post("/api/purchase-orders", headers=tokens["owner"],
                       json={"supplier_id": supplier["id"], "items": [{"product_id": p["id"], "qty": 1}]}).status_code == 403


def test_settings(client, tokens):
    s = client.get("/api/settings", headers=tokens["kasir"]).json()
    assert s["store_name"]
    assert client.put("/api/settings", json={**s, "store_name": "X"}, headers=tokens["owner"]).status_code == 403
    r = client.put("/api/settings", json={**s, "store_name": "Toko Uji"}, headers=tokens["admin"])
    assert r.json()["store_name"] == "Toko Uji"


@pytest.mark.parametrize("kind,params", [
    ("sales", {"start": "2020-01-01", "end": "2030-12-31"}),
    ("inventory", {}),
    ("purchase-orders", {"start": "2020-01-01", "end": "2030-12-31"}),
])
@pytest.mark.parametrize("fmt", ["xlsx", "pdf"])
def test_reports_download(client, tokens, kind, params, fmt):
    r = client.get(f"/api/reports/{kind}", params={**params, "format": fmt}, headers=tokens["owner"])
    assert r.status_code == 200, r.text
    assert r.headers["content-disposition"].endswith(f'.{fmt}"')
    if fmt == "pdf":
        assert r.content[:4] == b"%PDF"
    else:
        from openpyxl import load_workbook
        wb = load_workbook(io.BytesIO(r.content))
        assert wb.sheetnames and wb.active.max_row > 3


def test_restock_report_and_rbac(client, tokens):
    client.post("/api/forecast/model/retrain", headers=tokens["admin"])
    r = client.get("/api/reports/restock", params={"format": "xlsx"}, headers=tokens["gudang"])
    assert r.status_code == 200
    assert client.get("/api/reports/sales", params={"format": "pdf", "start": "2020-01-01", "end": "2030-01-01"},
                      headers=tokens["gudang"]).status_code == 403
    assert client.get("/api/reports/inventory", params={"format": "pdf"}, headers=tokens["kasir"]).status_code == 403
    assert client.get("/api/reports/sales", params={"format": "pdf"}, headers=tokens["owner"]).status_code == 400
