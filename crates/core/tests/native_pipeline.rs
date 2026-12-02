use mis_acordes_core::{process::run_tool, service::Service};
use std::{
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::{Duration, Instant},
};

fn runtime() -> PathBuf {
    std::env::var_os("MIS_ACORDES_TEST_RUNTIME")
        .map(PathBuf::from)
        .expect("Set MIS_ACORDES_TEST_RUNTIME to the local prepared runtime")
}

#[test]
#[ignore = "requires actual local FFmpeg runtime; run via verification script"]
fn real_file_pipeline_keeps_chords_when_model_is_missing_and_preserves_edits() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("Biblioteca de José");
    let service = Service::new(&root, &runtime()).unwrap();
    let mut settings = service.store.settings().unwrap();
    settings.model_path = dir
        .path()
        .join("missing.bin")
        .to_string_lossy()
        .into_owned();
    service.store.save_settings(&settings).unwrap();
    let input = dir.path().join("Canción de prueba.wav");
    let mut writer = hound::WavWriter::create(
        &input,
        hound::WavSpec {
            channels: 1,
            sample_rate: 22050,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        },
    )
    .unwrap();
    for i in 0..22050 * 3 {
        let t = i as f32 / 22050.0;
        let sample = [261.6256, 329.6276, 391.9954]
            .iter()
            .map(|hz| (t * hz * std::f32::consts::TAU).sin())
            .sum::<f32>()
            * 0.2;
        writer.write_sample((sample * 32767.0) as i16).unwrap();
    }
    writer.finalize().unwrap();
    let song = service.import_file(&input).unwrap();
    let job = service.begin_job(&song.id).unwrap();
    let result = service.run_job(&job.job_id, true, &|_| {}).unwrap();
    assert!(result.chords.iter().any(|s| s.label == "C"));
    assert!(!result.warnings.is_empty());
    assert!(result.lyrics.is_empty());
    assert!(root
        .join("songs")
        .join(&song.id)
        .join("playback.wav")
        .is_file());
    assert!(input.is_file());
    let mut edits = result.edits.clone();
    let mut chords = result.chords.clone();
    chords[0].label = "Cmaj7".into();
    edits.chords = Some(chords);
    let edited = service
        .store
        .save_edits(&song.id, result.revision, edits)
        .unwrap();
    let output = dir.path().join("Guía exportada.txt");
    service.store.export(&song.id, "txt", &output).unwrap();
    assert!(std::fs::read_to_string(&output).unwrap().contains("Cmaj7"));
    let job = service.begin_job(&song.id).unwrap();
    let again = service.run_job(&job.job_id, false, &|_| {}).unwrap();
    assert_eq!(again.effective_chords()[0].label, "Cmaj7");
    assert!(service
        .store
        .revisions(&song.id)
        .unwrap()
        .contains(&edited.revision));
}

#[test]
#[ignore = "requires actual local FFmpeg runtime"]
fn cancels_running_native_process_without_waiting_for_audio_duration() {
    let dir = tempfile::tempdir().unwrap();
    let exe = runtime().join(if cfg!(windows) {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    });
    let cancel = Arc::new(AtomicBool::new(false));
    let worker_cancel = cancel.clone();
    let root = dir.path().to_owned();
    let start = Instant::now();
    let worker = std::thread::spawn(move || {
        run_tool(
            &exe,
            &[
                "-nostdin", "-re", "-f", "lavfi", "-i", "anullsrc", "-t", "60", "-f", "null", "-",
            ]
            .map(str::to_owned),
            &root,
            &worker_cancel,
        )
    });
    std::thread::sleep(Duration::from_millis(400));
    cancel.store(true, Ordering::Relaxed);
    assert!(worker
        .join()
        .unwrap()
        .unwrap_err()
        .to_string()
        .contains("cancelado"));
    assert!(start.elapsed() < Duration::from_secs(4));
}
