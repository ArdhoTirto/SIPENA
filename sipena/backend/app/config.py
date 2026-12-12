"""Konfigurasi aplikasi, dibaca dari environment variable (lihat .env.example)."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent  # folder backend/


class Settings:
    APP_NAME: str = "SIPENA - Sistem Informasi Penjualan & Prediksi Stok UMKM"
    # SQLite untuk development; PostgreSQL untuk produksi, mis.
    # postgresql+psycopg://sipena:sipena@db:5432/sipena
    DATABASE_URL: str = os.getenv("DATABASE_URL", f"sqlite:///{BASE_DIR / 'sipena.db'}")
    SECRET_KEY: str = os.getenv("SECRET_KEY", "ganti-secret-key-ini-di-produksi")
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "480"))
    MODEL_DIR: Path = Path(os.getenv("MODEL_DIR", BASE_DIR / "ml" / "artifacts"))
    CURRENCY: str = "Rp"
    TIMEZONE: str = os.getenv("APP_TIMEZONE", "Asia/Jakarta")  # jam toko (WIB)
    # Batas ukuran file impor CSV (MB). Render gratis: disarankan 5
    MAX_UPLOAD_MB: int = int(os.getenv("MAX_UPLOAD_MB", "50"))
    # Matikan (false) di hosting RAM kecil, mis. Render gratis: latih ulang dilakukan dari laptop
    ALLOW_WEB_RETRAIN: bool = os.getenv("ALLOW_WEB_RETRAIN", "true").lower() not in ("0", "false", "no")
    # Domain lain yang boleh memanggil API (frontend produksi disajikan dari domain yang sama, jadi cukup dev server Vite)
    CORS_ORIGINS: list[str] = [o.strip() for o in os.getenv(
        "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if o.strip()]
    # Pembatasan percobaan login (anti brute force)
    LOGIN_MAX_FAILS: int = int(os.getenv("LOGIN_MAX_FAILS", "5"))
    LOGIN_LOCK_MINUTES: int = int(os.getenv("LOGIN_LOCK_MINUTES", "5"))
    # Parameter rekomendasi restock
    SERVICE_LEVEL_Z: float = 1.65  # tingkat layanan 95%
    DEFAULT_LEAD_TIME_DAYS: int = 3


settings = Settings()
