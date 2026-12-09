"""
Backend FastAPI Bridge untuk Engine MATLAB FIS Tsukamoto (hitung_tsukamoto.m)
Studi Kasus: Persemaian Otomatis Full Closed System Tanaman Selada Hijau (JKPTB 2022)

Mendukung otomatis 2 metode koneksi MATLAB sungguhan:
  1. matlab.engine (jika terpasang & cocok dengan versi Python)
  2. Windows COM Automation via pywin32 (kompatibel Python 3.13 & SEMUA versi MATLAB Windows!)

Cara jalankan:
    uvicorn main:app --host 127.0.0.1 --port 8000
Lalu buka browser ke:
    http://localhost:8000
"""

from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
import json
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent

# Dedicated single-thread executor wajib untuk Windows COM (STA) & keamanan panggilan MATLAB
matlab_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="matlab-worker")

matlab_state: dict[str, Any] = {
    "backend": None,   # "matlab_engine" | "windows_com"
    "engine": None,
    "shared": False,
    "version": None,
    "com_initialized": False,
    "error": None,
}


class HitungRequest(BaseModel):
    suhu: float = Field(..., ge=15.0, le=38.0, description="Suhu ruang persemaian (15 - 38 °C)")
    kelembapan: float = Field(..., ge=25.0, le=95.0, description="Kelembapan relatif (25 - 95 %)")
    mode: Literal["tsukamoto_murni", "replikasi_jurnal"] = Field(
        default="tsukamoto_murni",
        description="Mode inferensi: 'tsukamoto_murni' atau 'replikasi_jurnal'",
    )


def _escape_matlab_str(text: str) -> str:
    return text.replace("'", "''")


def _normalize_output(raw: dict[str, Any]) -> dict[str, Any]:
    """Pastikan seluruh tipe data bersih & konsisten dengan kontrak JSON frontend."""
    mu_s = raw["mu_suhu"]
    mu_k = raw["mu_kelembapan"]
    aturan_list = [
        {
            "kode": str(item["kode"]),
            "konsekuen": str(item.get("konsekuen", "")),
            "aktif": bool(item["aktif"]),
            "alpha": float(item["alpha"]),
            "z": float(item["z"]),
        }
        for item in raw["aturan"]
    ]
    return {
        "mu_suhu": {
            "sangat_dingin": float(mu_s["sangat_dingin"]),
            "dingin": float(mu_s["dingin"]),
            "hangat": float(mu_s["hangat"]),
            "panas": float(mu_s["panas"]),
        },
        "mu_kelembapan": {
            "sangat_kering": float(mu_k["sangat_kering"]),
            "kering": float(mu_k["kering"]),
            "lembap": float(mu_k["lembap"]),
            "sangat_lembap": float(mu_k["sangat_lembap"]),
        },
        "aturan": aturan_list,
        "pwm_akhir": float(raw["pwm_akhir"]),
        "duty_cycle": float(raw["duty_cycle"]),
        "kategori_aktuator": str(raw["kategori_aktuator"]),
    }


def _start_via_matlab_engine() -> bool:
    """Coba hubungkan memakai paket resmi matlab.engine jika tersedia."""
    try:
        import matlab.engine  # type: ignore[import-not-found]
    except ImportError:
        return False

    shared_sessions = matlab.engine.find_matlab()
    if shared_sessions:
        session_name = shared_sessions[0]
        print(f"[MATLAB] Menyambungkan ke sesi shared matlab.engine: {session_name} ...")
        eng = matlab.engine.connect_matlab(session_name)
        matlab_state["shared"] = True
    else:
        print("[MATLAB] Menyalakan matlab.engine di background...")
        eng = matlab.engine.start_matlab()
        matlab_state["shared"] = False

    eng.addpath(str(BASE_DIR), nargout=0)
    ver = str(eng.version(nargout=1))
    matlab_state["backend"] = "matlab_engine"
    matlab_state["engine"] = eng
    matlab_state["version"] = ver
    matlab_state["error"] = None
    print(f"[MATLAB] Terhubung via matlab.engine! Versi: {ver}")
    return True


def _start_via_windows_com() -> None:
    """Hubungkan ke MATLAB Windows lewat COM Automation (pywin32) — jalan di Python 3.13!"""
    try:
        import pythoncom  # type: ignore[import-not-found]
        import win32com.client  # type: ignore[import-not-found]
    except ImportError as exc:
        matlab_state["error"] = (
            "Paket 'pywin32' belum terpasang. Jalankan: pip install -r requirements.txt"
        )
        raise RuntimeError(matlab_state["error"]) from exc

    pythoncom.CoInitialize()
    matlab_state["com_initialized"] = True

    print("[MATLAB] Menyalakan MATLAB COM Automation Server (mohon tunggu ±5-15 detik)...")
    try:
        eng = win32com.client.Dispatch("Matlab.Application")
    except Exception as exc:
        matlab_state["error"] = (
            f"Gagal membuka MATLAB COM Server ({exc}). "
            'Daftarkan MATLAB terlebih dahulu dengan menjalankan PowerShell (Run as Administrator): '
            '& "D:\\Programme\\bin\\matlab.exe" /regserver'
        )
        raise RuntimeError(matlab_state["error"]) from exc

    try:
        # Sembunyikan jendela command window COM agar rapi di background
        eng.Visible = 0
    except Exception:
        pass

    escaped_dir = _escape_matlab_str(str(BASE_DIR))
    eng.Execute(f"addpath('{escaped_dir}'); fis_ver_ = version;")
    ver = str(eng.GetCharArray("fis_ver_", "base")).strip()

    matlab_state["backend"] = "windows_com"
    matlab_state["engine"] = eng
    matlab_state["shared"] = False
    matlab_state["version"] = ver
    matlab_state["error"] = None
    print(f"[MATLAB] Terhubung via Windows COM Automation! Versi: {ver} | Path: {BASE_DIR}")


def _init_matlab_worker() -> None:
    """Inisialisasi MATLAB pada dedicated worker thread."""
    for fname in ("hitung_tsukamoto.m", "hitung_tsukamoto_json.m"):
        fpath = BASE_DIR / fname
        if not fpath.exists():
            matlab_state["error"] = f"File {fpath} tidak ditemukan."
            raise FileNotFoundError(matlab_state["error"])

    if not _start_via_matlab_engine():
        _start_via_windows_com()

    # Smoke test otomatis saat startup (Set Poin 27°C, 70% -> 511.50)
    sample = _eval_matlab_worker(27.0, 70.0, "tsukamoto_murni")
    print(
        f"[MATLAB] Uji verifikasi startup OK -> Set Poin (27C, 70% Murni): "
        f"PWM={sample['pwm_akhir']:.2f}, Duty={sample['duty_cycle']:.1f}%, Kat={sample['kategori_aktuator']}"
    )


def _eval_matlab_worker(suhu: float, kelembapan: float, mode: str) -> dict[str, Any]:
    """Eksekusi hitung_tsukamoto_json(suhu, kelembapan, mode) di dalam MATLAB sungguhan."""
    backend = matlab_state.get("backend")
    eng = matlab_state.get("engine")
    if eng is None or backend is None:
        raise RuntimeError(matlab_state.get("error") or "MATLAB Engine belum terhubung.")

    mode_safe = "replikasi_jurnal" if mode == "replikasi_jurnal" else "tsukamoto_murni"

    if backend == "matlab_engine":
        json_str = eng.hitung_tsukamoto_json(float(suhu), float(kelembapan), mode_safe, nargout=1)
        return _normalize_output(json.loads(str(json_str)))

    # Windows COM Automation
    cmd = (
        "fis_err_ = ''; fis_json_ = ''; "
        f"try, fis_json_ = hitung_tsukamoto_json({float(suhu)!r}, {float(kelembapan)!r}, '{mode_safe}'); "
        "catch, fis_err_ = lasterr; end;"
    )
    exec_out = eng.Execute(cmd)
    err_msg = str(eng.GetCharArray("fis_err_", "base")).strip()
    if err_msg:
        raise RuntimeError(f"MATLAB error: {err_msg}")

    json_str = str(eng.GetCharArray("fis_json_", "base")).strip()
    if not json_str:
        raise RuntimeError(f"MATLAB tidak mengembalikan output JSON. Log: {exec_out}")

    return _normalize_output(json.loads(json_str))


def _shutdown_matlab_worker() -> None:
    backend = matlab_state.get("backend")
    eng = matlab_state.get("engine")

    if eng is not None:
        try:
            if backend == "matlab_engine" and not matlab_state.get("shared"):
                print("[MATLAB] Menutup matlab.engine...")
                eng.quit()
            elif backend == "windows_com":
                print("[MATLAB] Menutup MATLAB COM Server...")
                eng.Quit()
        except Exception:
            pass

    matlab_state["engine"] = None
    matlab_state["backend"] = None

    if matlab_state.get("com_initialized"):
        try:
            import pythoncom  # type: ignore[import-not-found]
            pythoncom.CoUninitialize()
        except Exception:
            pass
        matlab_state["com_initialized"] = False


@asynccontextmanager
async def lifespan(_app: FastAPI):
    loop = asyncio.get_running_loop()
    await loop.run_in_executor(matlab_executor, _init_matlab_worker)
    try:
        yield
    finally:
        await loop.run_in_executor(matlab_executor, _shutdown_matlab_worker)
        matlab_executor.shutdown(wait=False)


app = FastAPI(
    title="FIS Tsukamoto — MATLAB Engine API",
    version="1.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health_check() -> dict[str, Any]:
    return {
        "status": "ok" if matlab_state["engine"] is not None else "error",
        "matlab_connected": matlab_state["engine"] is not None,
        "backend": matlab_state["backend"],
        "matlab_version": matlab_state["version"],
        "shared_session": matlab_state["shared"],
        "error": matlab_state["error"],
    }


@app.post("/hitung")
async def hitung_fis(req: HitungRequest) -> dict[str, Any]:
    if matlab_state.get("engine") is None:
        raise HTTPException(
            status_code=503,
            detail=matlab_state.get("error") or "MATLAB Engine belum terhubung.",
        )

    loop = asyncio.get_running_loop()
    try:
        # Single-worker executor otomatis mengantrekan panggilan secara thread-safe
        return await loop.run_in_executor(
            matlab_executor,
            _eval_matlab_worker,
            float(req.suhu),
            float(req.kelembapan),
            str(req.mode),
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"MATLAB Engine error: {exc}") from exc


# Sajikan file frontend langsung di http://localhost:8000 agar cukup 1 server saja
@app.get("/")
async def serve_index() -> FileResponse:
    return FileResponse(BASE_DIR / "index.html")


@app.get("/styles.css")
async def serve_styles() -> FileResponse:
    return FileResponse(BASE_DIR / "styles.css", media_type="text/css")


@app.get("/app.js")
async def serve_script() -> FileResponse:
    return FileResponse(BASE_DIR / "app.js", media_type="application/javascript")
