"""Kembalikan memori yang sudah tidak terpakai ke sistem operasi.

Di server RAM kecil (mis. Render gratis 512 MB), Python + glibc sering "menahan" memori
bekas proses berat (impor, laporan) sehingga pemakaian terlihat terus naik.
"""
import ctypes
import gc


def release_memory() -> None:
    gc.collect()
    try:
        ctypes.CDLL("libc.so.6").malloc_trim(0)  # hanya Linux/glibc; diabaikan di Windows/macOS
    except (OSError, AttributeError):
        pass
