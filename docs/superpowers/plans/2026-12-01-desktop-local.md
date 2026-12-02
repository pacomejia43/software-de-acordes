# Mis Acordes Desktop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a runnable Tauri application that imports songs/YouTube and produces editable, persistent local lyrics and chord intervals.

**Architecture:** A standalone Rust core owns audio analysis, local tools, durable project storage and cancellable jobs. Tauri exposes narrow commands/events to a bundled React UI. A CLI exercises the same production pipeline independently of the webview.

**Tech Stack:** Rust, Tauri 2, React/TypeScript/Vite, SQLite, RustFFT, FFmpeg, whisper.cpp, yt-dlp, Deno.

**Spec:** `docs/superpowers/specs/2026-12-01-mis-acordes-design.md` (approved 2026-12-01).

## Global Constraints

- Windows 10/11 x86_64, Linux x86_64, macOS Apple Silicon/Intel; certify a platform only after running it there.
- Local inference only; no inference APIs, telemetry, remote UI resources or silent model downloads.
- Models can be imported from disk. YouTube networking is an explicit import operation.
- Maximum source file 2 GiB and audio duration 60 minutes; preserve source and edited revisions.
- Integer millisecond timestamps share the playback origin; automatic chord vocabulary: 24 major/minor triads plus no chord.
- Commands run without shells; Windows process creation hides console windows and cancellation stops descendants.
- Work in `D:\mis-acordes`, a new empty project, on feature branch `codex/local-desktop`; no existing main branch needs isolation.
- Execution is authorized by Rodrigo's explicit "Sí, dale. Empieza a implementarlo"; implement inline without another approval pause.

## Review Focus

1. Non-ASCII/space-containing paths must import, play, save and reopen correctly (Task 1/3 tests).
2. Bad timestamps, NaN scores, traversal IDs and out-of-range edits must not corrupt saved results (Task 1 tests).
3. Missing model/transcription failure must preserve usable chords and manual corrections (Task 3 tests).
4. Cancellation/restart must release the job slot and preserve earlier revisions, including child processes (Task 3 integration).
5. Silence, percussion and isolated melody must not be forced into arbitrary triads (Task 2 signal tests).

## File responsibilities

- `crates/core/src/model.rs`: serializable settings, songs, lyric/chord segments and edit validation.
- `crates/core/src/store.rs`: SQLite catalog, atomic documents, immutable analysis revisions and export.
- `crates/core/src/chords.rs`: streamed spectral features, tuning and chord decoding.
- `crates/core/src/process.rs`: bounded cancellable native tools and no-console child management.
- `crates/core/src/media.rs`: import, probe, conversion and YouTube URL handling.
- `crates/core/src/lyrics.rs`: local model/tool checks and Whisper JSON normalization.
- `crates/core/src/service.rs`: orchestration, progress, recovery and cancellation.
- `crates/core/src/bin/mis-acordes-cli.rs`: real pipeline CLI and diagnostics for verification.
- `src-tauri/src/lib.rs`: managed service, Tauri commands, scoped media access and events.
- `src/App.tsx`, `src/components/`: import, library, analysis, playback/editor and settings.
- `src/lib/`: typed IPC, shared data shapes, time/interval helpers and tests.
- `scripts/`: dependency preparation and end-to-end verification with hidden subprocesses.
- `.github/workflows/`: native build/test matrix; no deployment or remote inference.

### Task 1: Local projects and data integrity

**Files:** root workspace/package config; `crates/core/{Cargo.toml,src/lib.rs,src/model.rs,src/store.rs,tests/storage.rs}`.

**Interfaces:** `Store::open(Path) -> Result<Store>`; `create_song(title, source) -> Song`; `load_song(id) -> SongDocument`; `save_edits(id, expected_revision, edits) -> SongDocument`; `Settings`, `SongDocument`, `ChordSegment`, `LyricSegment`, `Progress` serialized in snake_case.

- [ ] Write tests for persistent reopen in Unicode paths, invalid edits/IDs, optimistic revision conflicts and preservation of automatic originals.
- [ ] Run `cargo test -p mis-acordes-core --test storage` and observe missing behavior fail.
- [ ] Implement atomic JSON replacement and SQLite catalog/settings/recovery; copies of originals belong to managed song folders.
- [ ] Run the complete core test suite and record the result; commit the deliverable.

### Task 2: Real chord recognition

**Files:** `crates/core/src/chords.rs`, `crates/core/tests/chords.rs`.

**Interfaces:** `analyze_wav(path, cancel, progress) -> Result<Vec<ChordSegment>>`; consumes model segment types from Task 1. Input is mono PCM WAV at 22050 Hz; output intervals use playback-origin milliseconds.

- [ ] Write deterministic signal tests: all 24 triads across voicings/harmonics, silence, monophonic melody, untuned signals and a multi-chord progression.
- [ ] Run `cargo test -p mis-acordes-core --test chords` and observe the unavailable detector fail.
- [ ] Implement FFT features, harmonic suppression/tuning, 25-state Viterbi, abstention and interval consolidation; read WAV incrementally.
- [ ] Run all core tests; record measured controlled-signal performance, with no claims about real-song accuracy; commit.

### Task 3: Local tools and complete processing pipeline

**Files:** `process.rs`, `media.rs`, `lyrics.rs`, `service.rs`, CLI, `crates/core/tests/pipeline.rs`, runtime preparation scripts.

**Interfaces:** `Service::new(data_dir, runtime_dir)`, `start_analysis(id, transcribe, callback) -> Result<JobId>`, `cancel(job_id)`, `import_file(path)`, `import_youtube(url)`, `diagnostics()`; consumes Task 1 storage and Task 2 detector. Callback emits typed `Progress` including song/job IDs, stage, fraction and message.

- [ ] Write tests for accepted/rejected YouTube URLs, no-audio media, parser timestamps, absent/incompatible models, failure isolation, cancellation, revision preservation and restart recovery.
- [ ] Run pipeline tests and observe missing behavior fail.
- [ ] Implement direct-argument native tools, duration/size/space limits, canonical WAV variants and cancellable process trees. Whisper uses local multilingual models and JSON output. Never fetch model/tool assets during analysis.
- [ ] Add CLI `doctor`, `import`, `analyze`, `show`, `export`; exercise actual FFmpeg and actual Whisper with a local model/sample. Test YouTube on a permissible public sample if available and report external failures accurately.
- [ ] Run all core tests plus real pipeline verification; commit.

### Task 4: Tauri application and editable player

**User update during execution:** replace segment-level chord chips with blue chords anchored above words in a monospace sheet, respecting verses, blank lines and section labels. Extend the core document with optional word timings and manual word anchors, parse Whisper full JSON, render/export the same layout and allow choosing the anchor word. Existing documents remain compatible through serde defaults. Implement and test in this task without a new approval pause.

**Files:** `src-tauri/`, frontend files, `src/lib/timeline.test.ts`, browser/native smoke script.

**Interfaces:** Tauri commands map to Task 3 service and Task 1 store; event `analysis-progress`. `convertFileSrc` only receives backend-returned managed audio paths. UI uses audio.currentTime as playback clock.

- [ ] Write tests for active-interval lookup at boundaries, lyric grouping across instrumental gaps and edit validation; run `npm test` and observe missing functions fail.
- [ ] Implement Tauri commands, bundled frontend, library/import, local-tool/model settings, offline toggle, progress/cancellation, local playback, active chord/lyrics, editing and exports.
- [ ] Run frontend tests, TypeScript/build and Rust tests. Build and launch the real Windows executable with no console; exercise actual IPC and managed audio, with an isolated data directory for verification.
- [ ] Verify missing dependency states, analysis while navigating songs, seek, cancellation, edited reopen and exports; commit.

### Task 5: Portable runtime, distribution and final review

**Files:** runtime manifest/bootstrap scripts, platform build workflow, README, verification report, vault note.

**Interfaces:** runtime directory contains platform-native tools and a version/hash manifest; model files are installed by explicit user operation. All packages consume the same core/frontend.

- [ ] Package runtime for Windows and provide deterministic preparation/build commands for Linux/macOS; lock dependency versions. Set offline WebView2 installer configuration.
- [ ] Run complete checks, release build and real offline local pipeline; document precise evidence and limits, including absent real-song reference corpus and untested native platforms.
- [ ] Request one fresh whole-code review focused on integrity, cancellation, local-only behavior and platform assumptions. Resolve material findings with regression tests and rerun affected checks.
- [ ] Commit final result; preserve review/verification evidence and update the Obsidian project note. Provide the executable location and concise run instructions.
