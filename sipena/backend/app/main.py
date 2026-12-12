import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .config import BASE_DIR, settings
from .database import init_db
from .routers import admin, analytics, auth_users, forecast, inventory, products, purchasing, reports, sales


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    # Muat model & hitung awal restock di latar belakang: port langsung terbuka
    # (Render tidak menunggu), lalu request pertama setelah login tetap ringan.
    import threading

    from .database import SessionLocal
    from .services.forecast import warm_up

    def _warm():
        with SessionLocal() as db:
            warm_up(db)
    threading.Thread(target=_warm, daemon=True).start()
    yield


app = FastAPI(title=settings.APP_NAME, version="1.0.0", lifespan=lifespan,
              description="REST API SIPENA. Dokumentasi interaktif: /docs")
app.add_middleware(CORSMiddleware, allow_origins=settings.CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Content-Security-Policy": ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
                                "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; "
                                "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"),
}


@app.middleware("http")
async def security_headers(request, call_next):
    response = await call_next(request)
    for k, v in SECURITY_HEADERS.items():
        response.headers.setdefault(k, v)
    return response

for r in (auth_users.auth_router, auth_users.users_router, products.router, sales.router,
          inventory.router, analytics.router, forecast.router, admin.router, purchasing.router, reports.router):
    app.include_router(r)


@app.get("/api/health", tags=["Sistem"])
async def health():
    # async: dijawab langsung oleh event loop, tidak antre di thread pool bersama request berat
    return {"status": "ok"}


# Sajikan hasil build frontend React (npm run build) di "/" bila tersedia
FRONTEND_DIST = Path(os.getenv("FRONTEND_DIST", BASE_DIR.parent / "frontend" / "dist"))
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
