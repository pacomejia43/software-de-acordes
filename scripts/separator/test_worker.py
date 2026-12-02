import hashlib
import importlib.util
import socket
import tempfile
import unittest
import wave
from pathlib import Path

import numpy as np


class WorkerContract(unittest.TestCase):
    def setUp(self):
        path = Path(__file__).with_name("worker.py")
        self.assertTrue(path.is_file(), "Falta el auxiliar de separación local")
        spec = importlib.util.spec_from_file_location("separator_worker", path)
        self.worker = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.worker)

    def test_checksum_detects_changed_bytes(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "model"
            path.write_bytes(b"original")
            expected = hashlib.sha256(b"original").hexdigest()
            self.worker.verify_hash(path, expected)
            path.write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                self.worker.verify_hash(path, expected)

    def test_network_block_applies_to_existing_socket_methods(self):
        original_connect = socket.socket.connect
        original_connect_ex = socket.socket.connect_ex
        original_connection = socket.create_connection
        try:
            self.worker.disable_network()
            with socket.socket() as client:
                with self.assertRaisesRegex(RuntimeError, "offline"):
                    client.connect(("127.0.0.1", 9))
                with self.assertRaisesRegex(RuntimeError, "offline"):
                    client.connect_ex(("127.0.0.1", 9))
            with self.assertRaisesRegex(RuntimeError, "offline"):
                socket.create_connection(("example.com", 443))
        finally:
            socket.socket.connect = original_connect
            socket.socket.connect_ex = original_connect_ex
            socket.create_connection = original_connection

    def test_exports_all_stems_without_rescaling_relative_volumes(self):
        with tempfile.TemporaryDirectory() as tmp:
            stems = {name: np.full((2, 4410), level, dtype=np.float32)
                     for name, level in zip(self.worker.SOURCES, [0.1, 0.2, 0.3, 0.4])}
            report = self.worker.write_outputs(stems, Path(tmp), 44100)
            self.assertEqual(set(report), set(self.worker.SOURCES))
            for name, expected in [("bass", 0.2), ("vocals", 0.4)]:
                with wave.open(str(Path(tmp) / report[name]["file"]), "rb") as wav:
                    self.assertEqual((wav.getnchannels(), wav.getframerate(), wav.getnframes()), (2, 44100, 4410))
                    samples = np.frombuffer(wav.readframes(4410), dtype="<i2") / 32768
                    self.assertAlmostEqual(float(samples.mean()), expected, places=4)

    def test_rejects_unaligned_and_nonfinite_stems(self):
        with tempfile.TemporaryDirectory() as tmp:
            stems = {name: np.zeros((2, 100), dtype=np.float32) for name in self.worker.SOURCES}
            stems["vocals"] = np.zeros((2, 99), dtype=np.float32)
            with self.assertRaisesRegex(ValueError, "alinead"):
                self.worker.write_outputs(stems, Path(tmp), 44100)
            stems["vocals"] = np.full((2, 100), np.nan, dtype=np.float32)
            with self.assertRaisesRegex(ValueError, "finito"):
                self.worker.write_outputs(stems, Path(tmp), 44100)

    def test_rejects_untrusted_model_before_loading(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "955717e8.safetensors"
            path.write_bytes(b"untrusted")
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                self.worker.validate_model(path)

    def test_model_snapshot_keeps_verified_bytes_if_original_changes(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, copy = Path(tmp) / "source", Path(tmp) / "copy"
            source.write_bytes(b"original")
            expected = hashlib.sha256(b"original").hexdigest()
            self.worker.verified_model_copy(source, copy, expected)
            source.write_bytes(b"replacement")
            self.assertEqual(copy.read_bytes(), b"original")
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                self.worker.verified_model_copy(source, Path(tmp) / "bad", expected)

    def test_hour_long_input_uses_bounded_blocks_and_covers_every_sample(self):
        ranges = list(self.worker.chunk_ranges(44100 * 3600, 44100 * 46, 44100 * 12))
        self.assertEqual(ranges[0][0], 0)
        self.assertEqual(ranges[-1][1], 44100 * 3600)
        for previous, current in zip(ranges, ranges[1:]):
            self.assertEqual(previous[1], current[0])
        self.assertTrue(all(end - start <= 44100 * 70 for _, _, start, end in ranges))

    def test_export_never_requests_a_whole_track_array(self):
        class ChunkOnly:
            shape = (2, 44100 * 5)
            def __getitem__(self, key):
                span = key[1]
                start, end, _ = span.indices(self.shape[1])
                if end - start > 44100:
                    raise AssertionError("Unbounded read of the complete track")
                return np.full((2, end - start), 0.25, dtype=np.float32)
        with tempfile.TemporaryDirectory() as tmp:
            report = self.worker.write_outputs({n: ChunkOnly() for n in self.worker.SOURCES}, Path(tmp), 44100)
            self.assertEqual(len(report), 4)

    def test_reports_process_peak_memory_in_bytes(self):
        self.assertGreater(self.worker.peak_memory_bytes(), 0)


if __name__ == "__main__":
    unittest.main()
