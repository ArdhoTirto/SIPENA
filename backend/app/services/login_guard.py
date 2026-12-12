"""Pembatas percobaan login gagal per (alamat IP, username), disimpan di memori server.

Setelah LOGIN_MAX_FAILS kali gagal dalam jendela LOGIN_LOCK_MINUTES menit, login untuk
kombinasi tersebut dikunci sementara selama LOGIN_LOCK_MINUTES menit.
"""
import threading
import time

from ..config import settings

_lock = threading.Lock()
_fails: dict[tuple[str, str], list[float]] = {}


def _window() -> float:
    return settings.LOGIN_LOCK_MINUTES * 60


def seconds_locked(key: tuple[str, str]) -> int:
    now = time.time()
    with _lock:
        recent = [t for t in _fails.get(key, []) if now - t < _window()]
        _fails[key] = recent
        if len(recent) >= settings.LOGIN_MAX_FAILS:
            return int(_window() - (now - recent[-1]))
    return 0


def fail(key: tuple[str, str]) -> None:
    with _lock:
        _fails.setdefault(key, []).append(time.time())
        if len(_fails) > 10_000:  # cegah memori membengkak
            _fails.clear()


def reset(key: tuple[str, str]) -> None:
    with _lock:
        _fails.pop(key, None)
