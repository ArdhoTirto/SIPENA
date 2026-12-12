"""Setiap sesi test memakai database SQLite sementara + data sintetis kecil."""
import os
import tempfile
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

_tmp = Path(tempfile.mkdtemp())
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp / 'test.db'}"
os.environ["MODEL_DIR"] = str(_tmp / "model")

from fastapi.testclient import TestClient  # noqa: E402

from app.database import SessionLocal, init_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import MovementType, Product, Role, User  # noqa: E402
from app.security import hash_password  # noqa: E402
from app.services.importer import clean_frame, import_sales  # noqa: E402
from app.services.inventory import apply_movement  # noqa: E402

USERS = {"admin": Role.ADMIN, "owner": Role.OWNER, "kasir": Role.KASIR, "gudang": Role.GUDANG}


def _synthetic_sales(days=150) -> pd.DataFrame:
    rng = np.random.default_rng(0)
    rows, inv = [], 1
    start = date.today() - timedelta(days=days)
    for d in range(days):
        day = pd.Timestamp(start + timedelta(days=d)) + pd.Timedelta(hours=10)
        for prod, price, lam in (("Kopi Susu", 18000, 20), ("Roti Bakar", 15000, 8), ("Teh Manis", 8000, 12)):
            for _ in range(rng.poisson(lam)):
                rows.append({"tgl": day, "item": prod, "harga": price, "jumlah": int(rng.integers(1, 3)), "inv": inv})
                inv += 1
    return pd.DataFrame(rows)


@pytest.fixture(scope="session")
def client():
    init_db()
    with SessionLocal() as db:
        for u, r in USERS.items():
            db.add(User(username=u, full_name=u.title(), password_hash=hash_password(f"{u}123"), role=r))
        db.commit()
        admin = db.query(User).filter_by(username="admin").one()
        df, _ = clean_frame(_synthetic_sales(), {"date": "tgl", "product": "item", "price": "harga",
                                                 "qty": "jumlah", "invoice": "inv"})
        import_sales(db, df, admin)
        for p in db.query(Product):
            apply_movement(db, p, 50, MovementType.IN, admin, "STOK-AWAL")
        db.commit()
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="session")
def tokens(client):
    out = {}
    for u in USERS:
        r = client.post("/api/auth/login", data={"username": u, "password": f"{u}123"})
        assert r.status_code == 200, r.text
        out[u] = {"Authorization": f"Bearer {r.json()['access_token']}"}
    return out
