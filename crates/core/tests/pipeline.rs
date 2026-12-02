use mis_acordes_core::{
    lyrics::{parse_whisper_json, validate_model},
    media::validate_youtube_url,
};

#[test]
fn validates_youtube_urls_and_rejects_other_origins_or_credentials() {
    for url in [
        "https://youtu.be/jfKfPfyJRdk?t=4",
        "https://www.youtube.com/watch?v=jfKfPfyJRdk&list=example",
        "https://www.youtube.com/shorts/jfKfPfyJRdk",
    ] {
        assert_eq!(
            validate_youtube_url(url).unwrap(),
            "https://www.youtube.com/watch?v=jfKfPfyJRdk"
        );
    }
    for url in [
        "https://youtube.com.evil.test/watch?v=jfKfPfyJRdk",
        "file:///song",
        "https://user:pass@youtube.com/watch?v=jfKfPfyJRdk",
        "https://youtube.com/playlist?list=abc",
        "https://youtu.be/a;echo",
        "http://youtube.com/watch?v=jfKfPfyJRdk",
    ] {
        assert!(validate_youtube_url(url).is_err(), "{url}");
    }
}

#[test]
fn parses_whisper_offsets_without_removing_instrumental_time() {
    let json = serde_json::json!({"transcription":[
        {"offsets":{"from":12000,"to":14000},"text":" Primera frase "},
        {"offsets":{"from":13000,"to":18000},"text":"Segunda frase"},
        {"offsets":{"from":18000,"to":20000},"text":"[BLANK_AUDIO]"}
    ]});
    let result = parse_whisper_json(&json, 19000).unwrap();
    assert_eq!(result.len(), 2);
    assert_eq!(result[0].start_ms, 12000);
    assert_eq!(result[0].text, "Primera frase");
    assert_eq!(result[1].start_ms, 14000);
    assert_eq!(result[1].end_ms, 18000);
    assert!(parse_whisper_json(&serde_json::json!({"unexpected":[]}), 19000).is_err());
}

#[test]
fn rejects_missing_and_incompatible_models() {
    let dir = tempfile::tempdir().unwrap();
    assert!(validate_model(&dir.path().join("missing.bin")).is_err());
    let path = dir.path().join("invalid.bin");
    std::fs::write(&path, b"this is not a model").unwrap();
    assert!(validate_model(&path).is_err());
}

#[test]
fn releases_job_slot_after_failure_and_keeps_previous_document() {
    use mis_acordes_core::{model::*, service::Service};
    let dir = tempfile::tempdir().unwrap();
    let service = Service::new(dir.path(), &dir.path().join("runtime")).unwrap();
    let song = service.store.create_song("Anterior", "local").unwrap();
    let ready = service
        .store
        .save_analysis(
            &song.id,
            AnalysisResult {
                duration_ms: 2000,
                lyrics: vec![],
                chords: vec![],
                warnings: vec![],
                analysis: serde_json::json!({}),
            },
        )
        .unwrap();
    let job = service.begin_job(&song.id).unwrap();
    assert!(service.begin_job(&song.id).is_err());
    assert!(service.run_job(&job.job_id, false, &|_| {}).is_err());
    assert!(service.current_job().unwrap().is_none());
    assert_eq!(
        service.store.load_song(&song.id).unwrap().revision,
        ready.revision
    );
}

#[test]
fn cancellation_clears_job_and_recovery_keeps_song_retriable() {
    use mis_acordes_core::service::Service;
    let dir = tempfile::tempdir().unwrap();
    let service = Service::new(dir.path(), &dir.path().join("runtime")).unwrap();
    let song = service.store.create_song("Prueba", "local").unwrap();
    let job = service.begin_job(&song.id).unwrap();
    service.cancel(&job.job_id).unwrap();
    let error = service.run_job(&job.job_id, true, &|_| {}).unwrap_err();
    assert!(error.to_string().contains("cancelado"));
    assert!(service.current_job().unwrap().is_none());
    assert!(service.begin_job(&song.id).is_ok());
    drop(service);
    let restarted = Service::new(dir.path(), &dir.path().join("runtime")).unwrap();
    assert!(restarted.current_job().unwrap().is_none());
    assert_eq!(restarted.store.list_songs().unwrap().len(), 1);
}
