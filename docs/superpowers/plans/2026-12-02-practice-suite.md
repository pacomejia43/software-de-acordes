# Practice suite implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Deliver the seven authorized offline tools in the existing desktop release.
**Architecture:** Persist independent per-song practice settings; stream audio with the existing player as clock; reuse source separation and chord notation; implement native exports. A collapsed tools panel keeps the sheet central.
**Tech Stack:** Rust, Tauri 2, React/TypeScript, local FFmpeg/Demucs, Web Audio, existing SVG chord bank.
**Spec:** `docs/superpowers/specs/2026-12-02-practice-suite.md`.

## Global constraints

- All inference, playback, metadata and exports local. No hidden downloads.
- Windows commands use PowerShell 7, login false, hidden child processes.
- Preserve raw analysis/edits, complete lyric phrases and one release at `release/win32-x64/Mis Acordes.exe`.
- No commits by implementers; controller reviews and commits the integrated result on the existing feature branch.

## Review focus

- Old documents and concurrent practice/chord edits must retain corrections.
- Seeking, speed changes, loops and deleting a playing song must stop/synchronize all audio sources.
- Missing/corrupt stems or silence must yield useful failure/abstention and original audio.
- Transposition of slash chords, Unicode/accidentals and unsupported symbols must not fabricate notes.
- Long lyrics, Unicode, page breaks and ChordPro metacharacters must preserve readable exports.

### Task 1: Persistent contracts and integration (controller)

Files: model/store/types/ipc/Tauri/App/SongWorkspace, new practice defaults and mixer hook, native suite.
- [x] Add failing compatibility/validation/persistence tests; implement settings, store save, default migration and IPC.
- [x] Integrate panel/transport, guide transposition, streaming mixer, review corrections and section navigation.
- [x] Test all seven workflows natively, including loop/speed/stem synchronization, save/reopen and raw data preservation.

### Task 2: Transposition and export (notation implementer)

Own: new `crates/core/src/notation.rs`, `exports.rs`, `src/lib/transpose.ts`, shared fixtures/tests, optional font assets/dependency manifest, `sheet.rs` if needed. Controller registers modules and Store export calls.
Interfaces: `notation::display_song(&SongDocument)->SongDocument`, `transpose_label(&str,i32,bool)->String`; `exports::pdf(&SongDocument)->Result<Vec<u8>>`, `exports::chordpro(&SongDocument)->String`; TS `transposeLabel(label,semitones,preferFlats):string`. Settings from spec. PDF/ChordPro receive raw SongDocument and apply settings once.
- [x] Write and observe failing tests for C/Em/F/Fm +2, capo, flats/slash and unsupported symbols; implement shared cases in Rust/TS.
- [x] Build PDF with embedded redistributable mono font or equivalent Unicode-safe approach, page breaks and readable chord positions; include title, capo, tempo/meter and markers.
- [x] ChordPro preserves exact word placements, escapes syntax, omits duplicate cues and does not double transpose capo/guide.
- [x] Run meaningful tests and render a PDF for inspection; report APIs/dependencies/limits. No publishing.

### Task 3: Local tempo and stem preparation (audio implementer)

Own: `tempo.rs`, `service.rs`, `separation.rs` and focused tests. Controller owns Store/model/Tauri.
Interfaces: `Service::estimate_tempo(id)->Result<TempoEstimate>`; `begin_job` then `run_stem_job(job_id,callback)->Result<SongDocument>`; `Service::stem_tracks(id)->Result<Vec<StemTrack>>`. Types in these modules. Use `Store::save_stem_info` contract from spec.
- [x] Failing synthetic click-tempo and silence tests; implement bounded-memory offline estimator with confidence and first beat offset.
- [x] Prepare stems through the existing cancelable local job/cache without retranscribing or replacing chords; explicit request only.
- [x] Validate cache/source hashes, path containment and aligned WAVs before returning four tracks.
- [x] Test cancellation/data preservation and actual prepared runtime/cache on short sample. Do not run competing full native suites or touch release.

### Task 4: Tools panel and practice transport (UI implementer)

Own: `PracticeTools.tsx`, `usePracticeTransport.ts`, `practiceTiming.ts`, focused tests and `practice.css`; controller integrates.
Interfaces: TS PracticeSettings/SongMarker/TempoEstimate/StemName from `types.ts`; defaults `defaultPractice()` from `lib/practice.ts`. Transport `usePracticeTransport(audioRef,settings,duration)` → `{beat:number,resumeMetronome:()=>void,error:string|null}`; timing `beatGrid(settings,duration,maxLines=400)` returns `{time_ms,accent}[]`.
Panel props in task brief; panel owns six tabs, local field errors and tap state, consumes callbacks for persistence/audio/API.
- [x] Failing timing tests for loops, beat phase/velocity and tap median/reset; implement RAF loop/end handling and lookahead Web Audio clicks tied to audio rate.
- [x] Panel starts collapsed, one tab visible; A/B markers, transpose/capo, BPM/manual pulse, stem gains/prepare toggle, uncertain review/audition/correction and section CRUD/jump.
- [x] Controls have accessible labels; errors and loading concise; metadata save explicit. No app/backend edits or release builds.

### Task 5: Review and delivery (controller + independent reviewer)

- [x] Task reviews and integrated review, resolve actionable issues.
- [x] Run frontend/core/packaging tests and both native suites plus seven-tools route with offline requests check, PDF rendering and ChordPro verification. Final bundled Windows release passed 37+11+16; frontend116, Rust59 and packaging5 repeated successfully.
- [x] Update the same release using `npm run desktop:release`, capture proof/hash, docs and vault. No alternate build directories, remote publishing or changes to real library. Final evidence: `docs/verification/integrated-release.json`.
