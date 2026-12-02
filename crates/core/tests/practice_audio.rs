use mis_acordes_core::{model::*, service::Service};
use std::{fs, path::Path};

fn write_wav(path: &Path, rate: u32, channels: u16, millis: u64, sample: impl Fn(u64, u16) -> i16) {
    let mut wav = hound::WavWriter::create(
        path,
        hound::WavSpec {
            channels,
            sample_rate: rate,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        },
    )
    .unwrap();
    for frame in 0..u64::from(rate) * millis / 1000 {
        for channel in 0..channels {
            wav.write_sample(sample(frame, channel)).unwrap();
        }
    }
    wav.finalize().unwrap();
}

fn create_song_with_playback(service: &Service, audio: &Path, duration_ms: u64) -> SongDocument {
    let song = service.import_file(audio).unwrap();
    fs::copy(
        audio,
        service
            .store
            .song_dir(&song.id)
            .unwrap()
            .join("playback.wav"),
    )
    .unwrap();
    service
        .store
        .save_analysis(
            &song.id,
            AnalysisResult {
                duration_ms,
                lyrics: vec![LyricSegment {
                    start_ms: 50,
                    end_ms: 800,
                    text: "Letra original".into(),
                    words: vec![],
                }],
                chords: vec![ChordSegment {
                    start_ms: 0,
                    end_ms: 800,
                    root: Some(0),
                    quality: Some("major".into()),
                    label: "C".into(),
                    score: 0.8,
                    evidence_kind: "automatic".into(),
                    engine_version: "test".into(),
                    lyric_anchor: None,
                }],
                warnings: vec!["Advertencia de la letra original".into()],
                analysis: serde_json::json!({
                    "run_id":"análisis original",
                    "separation":{"enabled":false,"used":false}
                }),
            },
        )
        .unwrap()
}

#[test]
fn offline_click_tracks_return_bpm_and_first_pulse_phase() {
    let dir = tempfile::tempdir().unwrap();
    let service = Service::new(&dir.path().join("library"), dir.path()).unwrap();
    for (bpm, rate, channels, offset) in [
        (90.0, 44100, 2, 230.0),
        (120.0, 16000, 1, 970.0),
        (150.0, 44100, 2, 0.0),
    ] {
        let path = dir.path().join(format!("clicks-{bpm}.wav"));
        write_wav(&path, rate, channels, 8000, |frame, channel| {
            let time = frame as f64 * 1000.0 / f64::from(rate) - offset;
            if time >= 0.0 && time % (60000.0 / bpm) < 5.0 {
                // The phase difference vanishes in a mono downmix.
                if channel == 0 {
                    20000
                } else {
                    -20000
                }
            } else {
                0
            }
        });
        let song = create_song_with_playback(&service, &path, 8000);
        let result = service.estimate_tempo(&song.id).unwrap();
        assert!((result.bpm.unwrap() - bpm).abs() <= 2.0, "{result:?}");
        assert!(
            (result.beat_offset_ms as f64 - offset).abs() <= 20.0,
            "{result:?}"
        );
        assert!((0.65..=1.).contains(&result.confidence), "{result:?}");
    }
}

#[test]
fn tempo_abstains_on_silence_steady_sound_and_irregular_clicks() {
    let dir = tempfile::tempdir().unwrap();
    let service = Service::new(&dir.path().join("library"), dir.path()).unwrap();
    let rate = 44100;
    for kind in ["silence", "steady", "irregular"] {
        let path = dir.path().join(format!("{kind}.wav"));
        write_wav(&path, rate, 1, 8000, |frame, _| match kind {
            "steady" => {
                (16000.0 * (std::f64::consts::TAU * 440.0 * frame as f64 / f64::from(rate)).sin())
                    as i16
            }
            "irregular" => {
                let time = frame * 1000 / u64::from(rate);
                if [200, 440, 1480, 1730, 3070, 4700, 5090, 6900]
                    .iter()
                    .any(|onset| (*onset..*onset + 5).contains(&time))
                {
                    18000
                } else {
                    0
                }
            }
            _ => 0,
        });
        let song = create_song_with_playback(&service, &path, 8000);
        let result = service.estimate_tempo(&song.id).unwrap();
        assert_eq!(result.bpm, None, "{kind}: {result:?}");
        assert_eq!(result.beat_offset_ms, 0);
        assert!((0.0..0.5).contains(&result.confidence));
    }
}

#[test]
fn cancelling_a_stem_job_preserves_the_saved_song_and_releases_the_reservation() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("short.wav");
    write_wav(&path, 44100, 2, 1000, |_, _| 0);
    let service = Service::new(&dir.path().join("library"), dir.path()).unwrap();
    let song = create_song_with_playback(&service, &path, 1000);
    let job = service.begin_job(&song.id).unwrap();
    let mut current = service.current_job().unwrap().unwrap();
    assert_eq!(current.job_id, job.job_id);
    let cancelled = std::cell::Cell::new(false);
    let result = service.run_stem_job(&job.job_id, &|progress| {
        if progress.stage == "separating" {
            assert!(service.run_stem_job(&job.job_id, &|_| {}).is_err());
            service.cancel(&job.job_id).unwrap();
        }
        if progress.stage == "cancelled" {
            cancelled.set(true);
        }
    });
    assert!(result.unwrap_err().to_string().contains("cancelado"));
    assert!(cancelled.get());
    assert!(service.current_job().unwrap().is_none());
    assert!(!service.store.root.join("pending-job.json").exists());
    let after = service.store.load_song(&song.id).unwrap();
    assert_eq!(
        serde_json::to_value(&after).unwrap(),
        serde_json::to_value(&song).unwrap()
    );
    current = service.begin_job(&song.id).unwrap();
    assert_ne!(current.job_id, job.job_id);
}

#[test]
#[ignore = "requires the prepared offline Demucs runtime"]
fn real_stem_job_publishes_four_validated_tracks_without_reanalysis() {
    use std::path::PathBuf;

    let runtime = PathBuf::from(std::env::var_os("MIS_ACORDES_TEST_RUNTIME").unwrap());
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("short.wav");
    write_wav(&path, 44100, 2, 2500, |frame, channel| {
        let pitch = if channel == 0 { 180.0 } else { 220.0 };
        ((10000.0 + 5000.0 * ((frame % 17000) as f64 / 17000.0))
            * (std::f64::consts::TAU * pitch * frame as f64 / 44100.0).sin()) as i16
    });
    let service = Service::new(&dir.path().join("library"), &runtime).unwrap();
    let song = create_song_with_playback(&service, &path, 2500);
    let mut edits = song.edits.clone();
    let mut manual_chords = song.chords.clone();
    manual_chords[0].label = "Cmaj7".into();
    edits.chords = Some(manual_chords);
    let song = service
        .store
        .save_edits(&song.id, song.revision, edits)
        .unwrap();
    let mut practice = song.practice.clone();
    practice.bpm = Some(102.0);
    let song = service
        .store
        .save_practice(&song.id, song.revision, practice)
        .unwrap();
    assert!(service.stem_tracks(&song.id).is_err());
    let song_dir = service.store.song_dir(&song.id).unwrap();
    fs::remove_file(song_dir.join("source")).unwrap();
    let settings = serde_json::to_value(service.store.settings().unwrap()).unwrap();
    assert_eq!(settings["separate_sources"], false);

    let job = service.begin_job(&song.id).unwrap();
    let result = service.run_stem_job(&job.job_id, &|_| {}).unwrap();
    let metadata = &result.analysis["separation"]["practice"];
    assert_eq!(metadata["cache_hit"], false);
    assert_eq!(metadata["offline"], true);
    assert_eq!(metadata["preparation_id"], job.job_id);
    assert_eq!(result.analysis["separation"]["used"], false);
    assert_eq!(result.revision, song.revision + 1);
    let mut preserved = result.clone();
    preserved.revision = song.revision;
    preserved.analysis["separation"]
        .as_object_mut()
        .unwrap()
        .remove("practice");
    assert_eq!(
        serde_json::to_value(&preserved).unwrap(),
        serde_json::to_value(&song).unwrap()
    );
    assert_eq!(
        serde_json::to_value(service.store.settings().unwrap()).unwrap(),
        settings
    );

    let tracks = service.stem_tracks(&song.id).unwrap();
    assert_eq!(
        tracks
            .iter()
            .map(|track| track.name.as_str())
            .collect::<Vec<_>>(),
        ["vocals", "bass", "drums", "other"]
    );
    for track in &tracks {
        let wav = hound::WavReader::open(&track.path).unwrap();
        assert_eq!(wav.duration(), 110250);
    }
    let job = service.begin_job(&song.id).unwrap();
    let cached = service.run_stem_job(&job.job_id, &|_| {}).unwrap();
    let cached_metadata = &cached.analysis["separation"]["practice"];
    assert_eq!(cached_metadata["cache_hit"], true);
    assert_eq!(cached_metadata["cache_key"], metadata["cache_key"]);
    assert_eq!(cached_metadata["preparation_id"], job.job_id);
    assert_ne!(
        cached_metadata["preparation_id"],
        metadata["preparation_id"]
    );

    let playback = song_dir.join("playback.wav");
    let original_audio = fs::read(&playback).unwrap();
    let mut changed_audio = original_audio.clone();
    *changed_audio.last_mut().unwrap() ^= 1;
    fs::write(&playback, changed_audio).unwrap();
    assert!(service.stem_tracks(&song.id).is_err());
    fs::write(&playback, original_audio).unwrap();
    assert!(service.stem_tracks(&song.id).is_ok());

    let report = Path::new(&tracks[0].path).with_file_name("report.json");
    let mut report_bytes = fs::read(&report).unwrap();
    report_bytes.push(b' ');
    fs::write(&report, report_bytes).unwrap();
    assert!(service.stem_tracks(&song.id).is_err());
    let job = service.begin_job(&song.id).unwrap();
    let repaired = service.run_stem_job(&job.job_id, &|_| {}).unwrap();
    let repaired_metadata = &repaired.analysis["separation"]["practice"];
    assert_eq!(repaired_metadata["cache_hit"], false);
    assert_eq!(repaired_metadata["cache_key"], metadata["cache_key"]);
    assert_eq!(repaired_metadata["preparation_id"], job.job_id);
    assert_ne!(
        repaired_metadata["preparation_id"],
        cached_metadata["preparation_id"]
    );
    assert_eq!(repaired.analysis["separation"]["used"], false);
    assert_eq!(repaired.analysis["run_id"], song.analysis["run_id"]);
    assert_eq!(service.stem_tracks(&song.id).unwrap().len(), 4);
}

#[test]
#[ignore = "requires the prepared offline Demucs runtime"]
fn cancel_stem_job_after_the_offline_worker_starts() {
    use std::{
        path::PathBuf,
        sync::Arc,
        time::{Duration, Instant},
    };

    let runtime = PathBuf::from(std::env::var_os("MIS_ACORDES_TEST_RUNTIME").unwrap());
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("short.wav");
    write_wav(&path, 44100, 2, 2500, |_, _| 0);
    let service = Arc::new(Service::new(&dir.path().join("library"), &runtime).unwrap());
    let song = create_song_with_playback(&service, &path, 2500);
    let job = service.begin_job(&song.id).unwrap();
    let worker_service = service.clone();
    let worker_id = job.job_id.clone();
    let worker = std::thread::spawn(move || worker_service.run_stem_job(&worker_id, &|_| {}));
    let cache = service.store.root.join("cache/separation");
    let deadline = Instant::now() + Duration::from_secs(30);
    loop {
        let started = fs::read_dir(&cache).is_ok_and(|entries| {
            entries.flatten().any(|entry| {
                entry
                    .file_name()
                    .to_string_lossy()
                    .starts_with(".separation-")
                    && fs::read_dir(entry.path()).is_ok_and(|children| {
                        children.flatten().any(|child| {
                            child
                                .file_name()
                                .to_string_lossy()
                                .starts_with(".verified-model-")
                        })
                    })
            })
        });
        if started || worker.is_finished() || Instant::now() >= deadline {
            assert!(
                started,
                "El auxiliar no inició antes del límite de la prueba."
            );
            break;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    let start = Instant::now();
    service.cancel(&job.job_id).unwrap();
    assert!(worker
        .join()
        .unwrap()
        .unwrap_err()
        .to_string()
        .contains("cancelado"));
    assert!(start.elapsed() < Duration::from_secs(5));
    let after = service.store.load_song(&song.id).unwrap();
    assert_eq!(
        serde_json::to_value(&after).unwrap(),
        serde_json::to_value(&song).unwrap()
    );
    assert!(service.current_job().unwrap().is_none());
    assert!(fs::read_dir(cache).unwrap().next().is_none());
}
