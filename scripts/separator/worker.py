"""Offline-only source separator. The explicit preparation script owns downloads."""
import argparse
import hashlib
import json
import os
import socket
import tempfile
import time
import wave
from contextlib import ExitStack
from pathlib import Path

ENGINE = "htdemucs-4.1.0-cpu-v2"
MODEL_SHA256 = "d9fa14133cfcc034a6758923bb3a8ca9f8dfd0b582134643bbf83f72c17576dd"
SOURCES = ("drums", "bass", "other", "vocals")


def file_hash(path):
    with Path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def verify_hash(path, expected):
    if file_hash(path) != expected:
        raise ValueError(f"SHA-256 incorrecto: {Path(path).name}")


def validate_model(path):
    verify_hash(path, MODEL_SHA256)


def verified_model_copy(source, destination, expected=MODEL_SHA256):
    digest = hashlib.sha256()
    with Path(source).open("rb") as original, Path(destination).open("xb") as copy:
        while chunk := original.read(65536):
            digest.update(chunk)
            copy.write(chunk)
    if digest.hexdigest() != expected:
        raise ValueError("SHA-256 incorrecto del modelo de separación")
    return destination


def chunk_ranges(length, core, context):
    for start in range(0, length, core):
        end = min(length, start + core)
        yield start, end, max(0, start - context), min(length, end + context)


def peak_memory_bytes():
    if os.name == "nt":
        import ctypes
        class Counters(ctypes.Structure):
            _fields_ = [("cb", ctypes.c_ulong), ("faults", ctypes.c_ulong)] + [
                (name, ctypes.c_size_t) for name in (
                    "peak_working", "working", "peak_paged", "paged",
                    "peak_nonpaged", "nonpaged", "pagefile", "peak_pagefile")]
        counters = Counters()
        counters.cb = ctypes.sizeof(counters)
        if not ctypes.windll.psapi.GetProcessMemoryInfo(ctypes.c_void_p(-1), ctypes.byref(counters), counters.cb):
            raise OSError("No se pudo medir la memoria del proceso")
        return counters.peak_working
    import resource
    import sys
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return peak if sys.platform == "darwin" else peak * 1024


class RawStem:
    """Disk-backed float samples exposing only bounded slices to the exporter."""
    def __init__(self, stream, samples):
        self.stream = stream
        self.shape = (2, samples)

    def __getitem__(self, key):
        import numpy as np
        start, end, step = key[1].indices(self.shape[1])
        if step != 1:
            raise ValueError("Lectura de pista no contigua")
        self.stream.seek(start * 8)
        return np.frombuffer(self.stream.read((end - start) * 8), dtype="<f4").reshape(-1, 2).T


def disable_network():
    os.environ.update(HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1", DO_NOT_TRACK="1")

    def blocked(*args, **kwargs):
        raise RuntimeError("Separación offline: conexiones de red deshabilitadas")

    socket.socket.connect = blocked
    socket.socket.connect_ex = blocked
    socket.create_connection = blocked


def write_outputs(stems, output, rate):
    import numpy as np
    if set(stems) != set(SOURCES):
        raise ValueError("Faltan pistas de separación")
    shapes = {tuple(stem.shape) for stem in stems.values()}
    shape = next(iter(shapes))
    if len(shapes) != 1 or len(shape) != 2 or shape[0] != 2 or shape[1] <= 0:
        raise ValueError("Las pistas no están alineadas")
    output.mkdir(parents=True, exist_ok=True)
    # One gain for all sources preserves the bass/accompaniment volume relation.
    peak = 0.0
    for stem in stems.values():
        for start in range(0, shape[1], rate):
            chunk = stem[:, start:start + rate]
            if not np.isfinite(chunk).all():
                raise ValueError("Las pistas contienen un valor no finito")
            peak = max(peak, float(np.abs(chunk).max()))
    gain = min(1.0, 0.99 / max(peak, 1e-12))
    report = {}
    for name in SOURCES:
        path = output / f"{name}.wav"
        with wave.open(str(path), "wb") as wav:
            wav.setnchannels(2)
            wav.setsampwidth(2)
            wav.setframerate(rate)
            for start in range(0, shape[1], rate):
                chunk = stems[name][:, start:start + rate]
                pcm = np.rint(np.clip(chunk * gain, -1, 32767 / 32768) * 32768)
                wav.writeframes(pcm.T.astype("<i2").tobytes())
        report[name] = {"file": path.name, "sha256": file_hash(path)}
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--model-dir", required=True, type=Path)
    parser.add_argument("--threads", type=int, default=8)
    args = parser.parse_args()
    disable_network()
    model_path = args.model_dir / "955717e8.safetensors"
    started = time.monotonic()
    args.output.mkdir(parents=True, exist_ok=True)
    private = tempfile.TemporaryDirectory(prefix=".verified-model-", dir=args.output)
    # Hash the copied bytes and deserialize that private snapshot, not the source path.
    model_path = verified_model_copy(model_path, Path(private.name) / "model.safetensors")
    import numpy as np
    import torch
    from demucs.apply import apply_model
    from demucs.hf import load_safetensors_model

    torch.set_num_threads(max(1, min(args.threads, 32)))
    torch.manual_seed(0)
    model = load_safetensors_model(model_path).eval()
    if set(model.sources) != set(SOURCES) or model.samplerate != 44100 or model.audio_channels != 2:
        raise ValueError("El modelo no corresponde al separador esperado")
    with wave.open(str(args.input), "rb") as wav:
        if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (2, 2, 44100):
            raise ValueError("Se requiere WAV estéreo PCM16 a 44100 Hz")
        length = wav.getnframes()
        if not 0 < length <= 44100 * 3600:
            raise ValueError("La duración no es válida")
        total, square = 0.0, 0.0
        while data := wav.readframes(44100):
            ref = np.frombuffer(data, dtype="<i2").reshape(-1, 2).mean(axis=1) / 32768
            total += float(ref.sum())
            square += float(np.dot(ref, ref))
        mean = total / length
        std = max(1e-6, max(0, (square - total * total / length) / max(1, length - 1)) ** 0.5)
        raw_paths = {name: args.output / f".{name}.float32" for name in SOURCES}
        # The outer chunks bound input, normalized audio AND model outputs. Their
        # offsets align with Demucs' inner overlap stride, with extra edge context.
        stride = int(44100 * 7.8 * 0.75)
        with ExitStack() as stack:
            raw = {name: stack.enter_context(path.open("wb")) for name, path in raw_paths.items()}
            for start, end, read_start, read_end in chunk_ranges(length, stride * 8, stride * 2):
                wav.setpos(read_start)
                audio = np.frombuffer(wav.readframes(read_end - read_start), dtype="<i2").reshape(-1, 2).T
                mix = torch.from_numpy(audio.astype(np.float32) / 32768)
                normalized = (mix - mean) / std
                with torch.inference_mode():
                    separated = apply_model(model, normalized[None], device="cpu", shifts=0,
                                            split=True, overlap=0.25, segment=7.8, num_workers=0)[0]
                    core = separated[:, :, start - read_start:end - read_start]
                    core.mul_(std).add_(mean)
                for i, name in enumerate(model.sources):
                    raw[name].write(core[i].numpy().T.astype("<f4", copy=False).tobytes())
                del core, separated, normalized, mix, audio
    with ExitStack() as stack:
        stems = {name: RawStem(stack.enter_context(path.open("rb")), length) for name, path in raw_paths.items()}
        stem_report = write_outputs(stems, args.output, 44100)
    for path in raw_paths.values():
        path.unlink()
    private.cleanup()
    report = {
        "schema_version": 1,
        "engine": ENGINE,
        "model_sha256": MODEL_SHA256,
        "sample_rate": 44100,
        "channels": 2,
        "samples": length,
        "seconds": round(time.monotonic() - started, 3),
        "offline": True,
        "peak_memory_bytes": peak_memory_bytes(),
        "stems": stem_report,
    }
    (args.output / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({"seconds": report["seconds"], "samples": length}))


if __name__ == "__main__":
    main()
