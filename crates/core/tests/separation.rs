use mis_acordes_core::model::Settings;
use mis_acordes_core::separation;

#[test]
fn old_settings_disable_separation_and_new_settings_keep_the_choice() {
    let old: Settings = serde_json::from_str(r#"{"offline":true}"#).unwrap();
    let value = serde_json::to_value(old).unwrap();
    assert_eq!(value["separate_sources"], false);
    let enabled: Settings =
        serde_json::from_str(r#"{"separate_sources":true,"separator_path":"local runtime"}"#)
            .unwrap();
    let value = serde_json::to_value(enabled).unwrap();
    assert_eq!(value["separate_sources"], true);
    assert_eq!(value["separator_path"], "local runtime");
}

#[test]
fn restart_removes_unpublished_separation_only_and_keeps_completed_cache() {
    let dir = tempfile::tempdir().unwrap();
    let cache = dir.path().join("cache/separation");
    std::fs::create_dir_all(cache.join(".separation-interrupted")).unwrap();
    std::fs::write(
        cache.join(".separation-interrupted/partial.wav"),
        b"partial",
    )
    .unwrap();
    std::fs::create_dir_all(cache.join("complete-key")).unwrap();
    std::fs::write(cache.join("complete-key/keep.wav"), b"complete").unwrap();
    let service =
        mis_acordes_core::service::Service::new(dir.path(), &dir.path().join("runtime")).unwrap();
    assert!(!cache.join(".separation-interrupted").exists());
    assert!(cache.join("complete-key/keep.wav").exists());
    assert!(service.diagnostics().unwrap().recovery_notice.is_some());
}

#[test]
fn rejects_runtime_paths_that_escape_the_selected_folder() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(
        dir.path().join("manifest.json"),
        serde_json::json!({
            "schema_version":1,"engine":separation::ENGINE,"python":"../python.exe",
            "worker":"worker.py","worker_sha256":"0".repeat(64),
            "model":"model/955717e8.safetensors","model_sha256":separation::MODEL_SHA256
        })
        .to_string(),
    )
    .unwrap();
    let error = separation::validate_runtime(dir.path()).err().unwrap();
    assert!(format!("{error:#}").contains("ruta"), "{error:#}");
}

#[test]
fn validates_stem_timeline_and_detects_corrupt_cache() {
    let dir = tempfile::tempdir().unwrap();
    let mut stems = serde_json::Map::new();
    for name in ["drums", "bass", "other", "vocals"] {
        let file = format!("{name}.wav");
        let path = dir.path().join(&file);
        let mut wav = hound::WavWriter::create(
            &path,
            hound::WavSpec {
                channels: 2,
                sample_rate: 44100,
                bits_per_sample: 16,
                sample_format: hound::SampleFormat::Int,
            },
        )
        .unwrap();
        for _ in 0..200 {
            wav.write_sample(0i16).unwrap();
        }
        wav.finalize().unwrap();
        stems.insert(
            name.into(),
            serde_json::json!({"file":file,"sha256":separation::file_hash(&path).unwrap()}),
        );
    }
    let report = serde_json::json!({"schema_version":1,"engine":separation::ENGINE,
        "model_sha256":separation::MODEL_SHA256,"sample_rate":44100,"channels":2,
        "samples":100,"offline":true,"seconds":0,"stems":stems});
    std::fs::write(dir.path().join("report.json"), report.to_string()).unwrap();
    assert!(separation::validate_stems(dir.path(), 100).is_ok());
    assert!(separation::validate_stems(dir.path(), 101).is_err());
    std::fs::write(dir.path().join("vocals.wav"), b"corrupt").unwrap();
    assert!(separation::validate_stems(dir.path(), 100).is_err());
}

#[test]
fn cancelled_checksum_validation_stops_before_reading_the_file() {
    let cancel = std::sync::atomic::AtomicBool::new(true);
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("cache.wav");
    std::fs::write(&path, vec![0u8; 1024 * 1024]).unwrap();
    let error = separation::file_hash_with_cancel(&path, &cancel).unwrap_err();
    assert!(error.to_string().contains("cancelado"));
}

#[test]
#[ignore = "requires the prepared FFmpeg and offline Demucs runtime"]
fn real_separation_is_cached_and_missing_runtime_falls_back_without_losing_edits() {
    use mis_acordes_core::service::Service;
    let runtime = std::path::PathBuf::from(std::env::var_os("MIS_ACORDES_TEST_RUNTIME").unwrap());
    let sample =
        std::path::PathBuf::from(std::env::var_os("MIS_ACORDES_TEST_SEPARATION_AUDIO").unwrap());
    let dir = tempfile::tempdir().unwrap();
    let service = Service::new(dir.path(), &runtime).unwrap();
    let mut settings = service.store.settings().unwrap();
    settings.separate_sources = true;
    service.store.save_settings(&settings).unwrap();
    let song = service.import_file(&sample).unwrap();
    let job = service.begin_job(&song.id).unwrap();
    let result = service.run_job(&job.job_id, false, &|_| {}).unwrap();
    assert_eq!(
        result.analysis["separation"]["used"], true,
        "{:?}",
        result.warnings
    );
    assert_eq!(result.analysis["separation"]["cache_hit"], false);
    assert_eq!(result.analysis["separation"]["offline"], true);
    let job = service.begin_job(&song.id).unwrap();
    let cached = service.run_job(&job.job_id, false, &|_| {}).unwrap();
    assert_eq!(cached.analysis["separation"]["cache_hit"], true);
    assert_eq!(service.stem_tracks(&song.id).unwrap().len(), 4);
    let job = service.begin_job(&song.id).unwrap();
    let prepared = service.run_stem_job(&job.job_id, &|_| {}).unwrap();
    assert_eq!(
        prepared.analysis["separation"]["practice"]["cache_hit"],
        true
    );
    let key = cached.analysis["separation"]["cache_key"].as_str().unwrap();
    std::fs::write(
        dir.path()
            .join("cache/separation")
            .join(key)
            .join("vocals.wav"),
        b"damaged",
    )
    .unwrap();
    let job = service.begin_job(&song.id).unwrap();
    let repaired = service.run_job(&job.job_id, false, &|_| {}).unwrap();
    assert_eq!(repaired.analysis["separation"]["cache_hit"], false);
    assert_eq!(
        repaired.analysis["separation"]["practice"]["report_sha256"],
        repaired.analysis["separation"]["report_sha256"]
    );
    assert_eq!(
        repaired.analysis["separation"]["practice"]["preparation_id"],
        prepared.analysis["separation"]["practice"]["preparation_id"]
    );
    assert_eq!(service.stem_tracks(&song.id).unwrap().len(), 4);
    assert!(repaired.warnings.is_empty(), "{:?}", repaired.warnings);
    let mut edits = cached.edits.clone();
    let mut chords = cached.chords.clone();
    chords[0].label = "Cmaj7".into();
    edits.chords = Some(chords);
    service
        .store
        .save_edits(&song.id, repaired.revision, edits)
        .unwrap();
    settings.separator_path = dir
        .path()
        .join("missing-separator")
        .to_string_lossy()
        .into_owned();
    service.store.save_settings(&settings).unwrap();
    let job = service.begin_job(&song.id).unwrap();
    let fallback = service.run_job(&job.job_id, false, &|_| {}).unwrap();
    assert_eq!(fallback.analysis["separation"]["used"], false);
    assert!(fallback.warnings.iter().any(|w| w.contains("separación")));
    assert_eq!(fallback.effective_chords()[0].label, "Cmaj7");
    assert_eq!(service.stem_tracks(&song.id).unwrap().len(), 4);
}

#[test]
#[ignore = "requires actual FFmpeg and offline Demucs runtime"]
fn cancel_separation_stops_the_worker_preserves_analysis_and_drops_partial_cache() {
    use mis_acordes_core::service::Service;
    use std::{
        sync::{mpsc, Arc},
        time::{Duration, Instant},
    };
    let runtime = std::path::PathBuf::from(std::env::var_os("MIS_ACORDES_TEST_RUNTIME").unwrap());
    let sample =
        std::path::PathBuf::from(std::env::var_os("MIS_ACORDES_TEST_SEPARATION_AUDIO").unwrap());
    let dir = tempfile::tempdir().unwrap();
    let service = Arc::new(Service::new(dir.path(), &runtime).unwrap());
    let song = service.import_file(&sample).unwrap();
    let job = service.begin_job(&song.id).unwrap();
    let original = service.run_job(&job.job_id, false, &|_| {}).unwrap();
    let mut settings = service.store.settings().unwrap();
    settings.separate_sources = true;
    service.store.save_settings(&settings).unwrap();
    let job = service.begin_job(&song.id).unwrap();
    let (tx, rx) = mpsc::channel();
    let worker_service = service.clone();
    let worker_job = job.job_id.clone();
    let worker = std::thread::spawn(move || {
        worker_service.run_job(&worker_job, false, &|p| {
            if p.stage == "separating" {
                let _ = tx.send(());
            }
        })
    });
    rx.recv_timeout(Duration::from_secs(15)).unwrap();
    let cache_root = dir.path().join("cache/separation");
    let deadline = Instant::now() + Duration::from_secs(30);
    while !std::fs::read_dir(&cache_root).is_ok_and(|entries| {
        entries
            .flatten()
            .any(|e| e.file_name().to_string_lossy().starts_with(".separation-"))
    }) {
        assert!(Instant::now() < deadline, "El auxiliar no llegó a iniciar");
        std::thread::sleep(Duration::from_millis(25));
    }
    std::thread::sleep(Duration::from_millis(1500));
    let start = Instant::now();
    service.cancel(&job.job_id).unwrap();
    assert!(worker.join().unwrap().is_err());
    assert!(start.elapsed() < Duration::from_secs(5));
    let after = service.store.load_song(&song.id).unwrap();
    assert_eq!(after.revision, original.revision);
    assert_eq!(after.chords, original.chords);
    assert!(std::fs::read_dir(dir.path().join("cache/separation"))
        .unwrap()
        .next()
        .is_none());
    assert!(service.current_job().unwrap().is_none());
}

#[test]
#[ignore = "requires actual FFmpeg and offline Demucs runtime"]
fn real_short_silence_stays_aligned_and_does_not_invent_chords() {
    let runtime = std::path::PathBuf::from(std::env::var_os("MIS_ACORDES_TEST_RUNTIME").unwrap());
    let dir = tempfile::tempdir().unwrap();
    let input = dir.path().join("silence.wav");
    let mut wav = hound::WavWriter::create(
        &input,
        hound::WavSpec {
            channels: 2,
            sample_rate: 44100,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        },
    )
    .unwrap();
    for _ in 0..88200 {
        wav.write_sample(0i16).unwrap();
    }
    wav.finalize().unwrap();
    let service =
        mis_acordes_core::service::Service::new(&dir.path().join("library"), &runtime).unwrap();
    let mut settings = service.store.settings().unwrap();
    settings.separate_sources = true;
    service.store.save_settings(&settings).unwrap();
    let song = service.import_file(&input).unwrap();
    let job = service.begin_job(&song.id).unwrap();
    let result = service.run_job(&job.job_id, false, &|_| {}).unwrap();
    assert_eq!(result.duration_ms, 1000);
    assert_eq!(
        result.analysis["separation"]["used"], true,
        "{:?}",
        result.warnings
    );
    assert!(result.chords.iter().all(|c| c.label == "N"));
    assert_eq!(result.chords.last().unwrap().end_ms, 1000);
    assert!(result.warnings.is_empty(), "{:?}", result.warnings);
}
