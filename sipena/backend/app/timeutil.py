"""Waktu lokal aplikasi (default WIB / Asia/Jakarta).

Server hosting (mis. Render, Neon) biasanya memakai UTC. Semua waktu bisnis
(transaksi, mutasi stok, PO, log) dicatat dengan jam toko, bukan jam server.
Disimpan sebagai datetime tanpa zona (naive) dalam zona waktu lokal ini.
"""
from datetime import date, datetime
from zoneinfo import ZoneInfo

from .config import settings

TZ = ZoneInfo(settings.TIMEZONE)


def now() -> datetime:
    return datetime.now(TZ).replace(tzinfo=None)


def today() -> date:
    return now().date()
