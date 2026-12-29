"""Run one guarded Windows/CUDA booth scene. See README for planning and review."""
import argparse
import ctypes
import json
import os
import shutil
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
MIB = 1024 ** 2
VOICES = {"0": {"walt-tv", "walt-tv-big"}, "1": {"jim"}}


def memory():
    # MEMORYSTATUSEX stores two DWORDs followed by seven 64-bit sizes.
    data = (ctypes.c_ulonglong * 8)()
    data[0] = ctypes.sizeof(data)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(data)):
        raise ctypes.WinError()
    return data[2] // MIB, data[4] // MIB


def free_gpu():
    result = subprocess.check_output(
        ["nvidia-smi", "-i", "0", "--query-gpu=memory.free", "--format=csv,noheader,nounits"],
        text=True, timeout=5, creationflags=subprocess.CREATE_NO_WINDOW,
    )
    return int(result.strip())


@contextmanager
def exclusive():
    from ctypes import wintypes as w

    api = ctypes.WinDLL("kernel32", use_last_error=True)
    api.CreateMutexW.argtypes = [ctypes.c_void_p, w.BOOL, w.LPCWSTR]
    api.CreateMutexW.restype = w.HANDLE
    api.WaitForSingleObject.argtypes = [w.HANDLE, w.DWORD]
    api.ReleaseMutex.argtypes = api.CloseHandle.argtypes = [w.HANDLE]
    handle = api.CreateMutexW(None, False, r"Local\LegendsLightWorker")
    if not handle:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        if api.WaitForSingleObject(handle, 12000) not in (0, 128):
            raise RuntimeError("Shared worker unavailable")
        try:
            yield
        finally:
            api.ReleaseMutex(handle)
    finally:
        api.CloseHandle(handle)


def select(sheet, number):
    """Each sheet comes from plan.py. Limit inputs to the project's own speakers."""
    rows = json.loads(sheet.read_text(encoding="utf8"))
    if not 1 <= number <= len(rows):
        raise ValueError("Scene numbers start at 1 and must be on this sheet")
    row = rows[number - 1]
    path = Path(row["out"]).resolve()
    if path.parent != sheet.parent or path.is_relative_to(ROOT) or path.suffix != ".wav":
        raise ValueError("Keep output beside the sheet, outside the checkout")
    if path.exists() or path.with_suffix(".partial.wav").exists():
        raise FileExistsError(path)
    voices = row["voices"]
    if len(voices) != 1 or not row["lines"] or any(r not in voices for r, _ in row["lines"]):
        raise ValueError("A compact scene must contain one speaker")
    for role, name in voices.items():
        if name not in {(HERE / (v + ".flac")).relative_to(ROOT).as_posix()
                        for v in VOICES.get(role, set())}:
            raise ValueError("Unexpected reference voice")
    return row, path


def environment(folder):
    return dict(os.environ, TEMP=str(folder), TMP=str(folder), HF_HOME=str(folder / "hf"),
                HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1", HF_HUB_DISABLE_PROGRESS_BARS="1",
                HF_ENABLE_PARALLEL_LOADING="false", HF_DEACTIVATE_ASYNC_LOAD="1",
                TRANSFORMERS_VERBOSITY="error", OMP_NUM_THREADS="1", MKL_NUM_THREADS="1",
                NUMBA_CACHE_DIR=str(folder / "numba"), CUDA_CACHE_PATH=str(folder / "cuda"),
                TORCH_HOME=str(folder / "torch"), CUDA_VISIBLE_DEVICES="0",
                CUDA_MODULE_LOADING="LAZY", CUDNN_CONV_WSCAP_DBG="256")


def stop_reason(ram, commit, gpu, pressure_seconds, elapsed, log_bytes):
    if min(ram, commit) < 2650 or gpu < 770:
        return "memory floor"
    if pressure_seconds > 2:
        return "sustained memory pressure"
    if elapsed > 480 or log_bytes > 128 * 1024:
        return "time or log limit"
    return None


def monitor(child, log, gpu):
    start = time.monotonic()
    check_gpu = start
    low = memory()
    pressure = None
    try:
        while child.poll() is None:
            now = time.monotonic()
            ram, commit = memory()
            low = min(low[0], ram), min(low[1], commit)
            if ram < 3150 or commit < 2900:
                if pressure is None:
                    pressure = now
            else:
                pressure = None
            if now >= check_gpu:
                gpu = min(gpu, free_gpu())
                check_gpu = now + 2
            duration = 0 if pressure is None else now - pressure
            reason = stop_reason(ram, commit, gpu, duration, now - start, log.tell())
            if reason:
                raise RuntimeError(reason)
            time.sleep(0.08)
    finally:
        if child.poll() is None:
            child.terminate()
        code = child.wait()
        print("exit", code, "min RAM/commit", low, "sampled min GPU", gpu,
              "seconds", round(time.monotonic() - start, 2))
    if code:
        raise RuntimeError(f"Worker exited {code}, see {log.name}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sheet", type=Path)
    parser.add_argument("model", type=Path)
    parser.add_argument("--scene", required=True, type=int)
    args = parser.parse_args()
    if os.name != "nt":
        parser.error("The resource monitor requires Windows")
    os.chdir(ROOT)
    with exclusive():
        sheet = args.sheet.resolve(strict=True)
        model = args.model.resolve(strict=True)
        row, wav = select(sheet, args.scene)
        if not (model / "model.safetensors.index.json").is_file():
            raise ValueError("Missing local sharded checkpoint")
        ram, commit = memory()
        gpu = free_gpu()
        print("Available RAM, commit, GPU MiB", ram, commit, gpu, flush=True)
        if ram < 9000 or commit < 11700 or gpu < 9770:
            raise RuntimeError("Hold before launch")
        if shutil.disk_usage(os.environ["SystemRoot"]).free < 50 * 1024**3 or (
            shutil.disk_usage(sheet.parent).free < 10 * 1024**3
        ):
            raise RuntimeError("Storage hold")
        selected = wav.with_suffix(".json")
        with selected.open("x", encoding="utf8") as f:
            json.dump([row], f)
        with wav.with_suffix(".log").open("xb", buffering=0) as log:
            command = [sys.executable, "-B", "-u", str(HERE / "compact.py"), str(selected), str(model)]
            with subprocess.Popen(command, env=environment(sheet.parent), stdout=log,
                                  stderr=subprocess.STDOUT, creationflags=subprocess.CREATE_NO_WINDOW) as child:
                monitor(child, log, gpu)
        if not wav.is_file():
            raise RuntimeError("Worker returned without audio")
        print("Ready for cut.py", selected)


if __name__ == "__main__":
    main()
