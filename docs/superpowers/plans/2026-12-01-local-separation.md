# Local Source Separation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Enable optional, offline source separation before chords and lyrics, and measure its effect.

**Architecture:** A bundled Python CPU runtime runs a fixed, locally verified HTDemucs model. Rust validates and caches aligned stems, routes accompaniment+bass to the existing detector and vocals to Whisper, with direct-analysis fallback and cancellable execution.

**Tech Stack:** Rust/Tauri, React, Demucs 4.1.0, PyTorch CPU, standalone Python 3.12, FFmpeg.

**Spec:** `docs/superpowers/specs/2026-12-01-local-separation.md`

## Global Constraints

- No inference network, automatic model download, visible terminal or shell string execution.
- Preserve original media, edits, phrase layout, YouTube metadata, guitar bank and one canonical release.
- Fixed trusted model, SHA-256 validation, portable relative runtime paths, optional setting default false.
- User already approved implementation and tests; execute in this chat.

## Review Focus

- Corrupt cache/model must not become a successful separation.
- Cancellation must propagate rather than silently triggering direct analysis.
- Missing runtime must preserve previous settings and permit direct analysis with a warning.
- Stereo/long/silent signals must preserve timeline and bounded processing chunks.
- Reopened/moved packages must resolve their bundled runtime without a developer Python installation.

### Task 1: Worker and reproducible local preparation

**Files:** Create `scripts/separator/worker.py`, `scripts/separator/test_worker.py`, `scripts/prepare-separator.mjs`; modify `package.json`, `THIRD_PARTY.md`.

**Interfaces:** Python worker consumes `--input WAV --output DIR --model-dir DIR --threads N`; produces four PCM16 stereo WAV files and a JSON report with hashes, model identity and sample count. `runtime/separator/manifest.json` names a relative Python executable and model directory.

- [x] Write worker contract tests for blocked networking, model checksums and aligned stem export; run and observe missing-worker failure.
- [x] Implement offline-only loading, bounded CPU inference and deterministic relative-volume-preserving WAV export.
- [x] Prepare a standalone pinned runtime/model with an explicit network script and runtime provenance manifest.
- [x] Run worker tests and actual inference on a short fixture.

### Task 2: Rust pipeline, cache and settings

**Files:** Create `crates/core/src/separation.rs`, `crates/core/tests/separation.rs`; modify `lib.rs`, `model.rs`, `service.rs`, CLI settings.

**Interfaces:** `separation::prepare(runtime, playback, cache_root, threads, cancel) -> Result<Separation>`; result exposes voice, accompaniment+bass and instrumental paths plus metadata. Cache publishing follows complete output validation.

- [x] Write failing tests for old settings defaults, manifest/path validation, corrupt/incomplete outputs and source/model cache identity.
- [x] Implement worker invocation through existing cancellable `run_tool`, aligned output checks and validated cache reuse.
- [x] Route the optional pipeline before analysis; record successful separation metadata, warn/fallback on ordinary failure, propagate cancellation.
- [x] Run core tests plus actual FFmpeg/separation integration and cancellation with old-result preservation.

### Task 3: UI, benchmark and canonical delivery

**Files:** Modify settings UI/types and verification scripts; create separation benchmark/verification, docs evidence; update README and vault.

- [x] Add a concise separation option, local-runtime status and folder picker; retain advanced details in disclosure.
- [x] Compare original, instrumental and accompaniment+bass using the same detector and report wall time and reference coverage.
- [x] Verify actual native separation, reuse and cancellation, existing full native suite and bank suite.
- [x] Run all tests/build, update canonical release only, inspect screenshots, document measured gains/regressions and limitations.
- [x] Review complete diff, record evidence, commit integrated changes and update project memory.

## Execution ledger

- Base: `bda0f9e`; implementation stays in the existing feature branch and canonical checkout requested by Rodrigo.
- Ruling: execute inline without another approval handoff because Rodrigo explicitly authorized implementation/tests after the proposed design.
- Ruling: use native PowerShell and direct Git tools; do not run the skill's Bash helpers, which conflict with the user's Windows execution rules. This section records task progress instead.
- Pre-flight: worker output/report and runtime manifest are consumed by Rust; Rust `separate_sources`, `separator_path`, diagnostics and analysis metadata are consumed by UI/native verification. Names checked against the same spec.
- Task 1: five Python tests observed failing before worker existed, now passing; after review, nine tests pass, including bounded reads, one-hour chunk coverage, fixed-hash private snapshot and process memory reporting. Runtime prepared with Python 3.12.13, Demucs 4.1.0, Torch 2.10.0+cpu; fixed Safetensors model verified by SHA-256.
- Task 2: settings and worker-contract tests observed red then green; actual integration proves cache reuse, corruption regeneration, missing-runtime fallback and preservation of manual edits. Actual cancellation terminates the process in under five seconds, retains saved analysis and drops partial cache.
- Review: one fresh read-only review identified unbounded full-track arrays, separation storage preflight blocking fallback, uncancellable cache hashing and a model check/use race. All four were fixed; the reviewer rechecked and found no important issue remaining in those changes.
- Ruling: use bounded outer inference blocks plus disk spooling, streaming export, per-64-KiB cancellation, private verified model snapshot and a cache-miss-only disk preflight. Engine becomes `htdemucs-4.1.0-cpu-v2`; the extra disk usage is deliberate to bound memory.
- Task 3: three-way comparison completed for synthetic 12 s and real 60 s/30 s clips. No overall accuracy improvement demonstrated; reference order regresses after separation. Keep optional/default false, document regression and avoid fitting the detector to this song.
- Verification correction: native Playwright waits now poll awaited IPC from Node; the installed waitForFunction poller treats an async predicate's Promise as truthy and had returned before the job completed. A wrong accessible Settings selector was also corrected. The Rust cancellation test now waits for the worker stage before cancelling, instead of assuming checksum validation finishes within 1.5 seconds under concurrent load.
- Visual verification correction: derive the displayed waveform from the original stereo playback, using interleaved sample count for the timeline. A mono/stereo equivalence regression failed before the fix and now passes; native separation asserts the waveform remains identical to the direct result.
- Completion: 29 frontend, 35 regular Rust, five packaging, nine Python and three actual runtime tests pass. Canonical executable passed 25 native checks and eight bank checks after the final waveform fix. Screenshots reviewed; numerical comparison explicitly records the musical regression.
- Finalization: keep the existing `codex/local-desktop` branch and canonical workspace, commit the implementation and evidence; no merge, push or public model publication is requested.

