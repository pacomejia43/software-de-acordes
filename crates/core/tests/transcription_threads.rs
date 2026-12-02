use mis_acordes_core::{
    model::{effective_transcription_threads, transcription_thread_limit, Settings},
    service::Service,
    store::Store,
};

#[test]
fn platform_defaults_and_reported_limit_match_the_safe_transcription_policy() {
    let mac_intel = cfg!(all(target_os = "macos", target_arch = "x86_64"));
    assert_eq!(transcription_thread_limit(), mac_intel.then_some(2));
    assert_eq!(Settings::default().threads, if mac_intel { 2 } else { 8 });
    assert_eq!(effective_transcription_threads(1), 1);
    assert_eq!(
        effective_transcription_threads(8),
        if mac_intel { 2 } else { 8 }
    );

    let dir = tempfile::tempdir().unwrap();
    let service = Service::new(dir.path(), &dir.path().join("runtime")).unwrap();
    let value = serde_json::to_value(service.diagnostics().unwrap()).unwrap();
    if mac_intel {
        assert_eq!(value["transcription_thread_limit"], 2);
    } else {
        assert!(value.get("transcription_thread_limit").is_none());
    }
}

#[test]
fn saved_thread_requests_respect_the_platform_ceiling_without_losing_valid_settings() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let mut settings = Settings::default();
    settings.threads = 1;
    store.save_settings(&settings).unwrap();
    assert_eq!(store.settings().unwrap().threads, 1);
    settings.threads = 2;
    store.save_settings(&settings).unwrap();
    settings.threads = 32;
    if cfg!(all(target_os = "macos", target_arch = "x86_64")) {
        assert!(store.save_settings(&settings).is_err());
        assert_eq!(store.settings().unwrap().threads, 2);
    } else {
        store.save_settings(&settings).unwrap();
        assert_eq!(store.settings().unwrap().threads, 32);
    }
    settings.threads = 0;
    assert!(store.save_settings(&settings).is_err());
    settings.threads = 65;
    assert!(store.save_settings(&settings).is_err());
}

#[test]
fn opening_a_legacy_library_normalizes_mac_intel_threads_and_preserves_one_thread() {
    let dir = tempfile::tempdir().unwrap();
    let data = dir.path().join("data");
    drop(Store::open(&data).unwrap());
    for requested in [8, 32, 1] {
        let connection = rusqlite::Connection::open(data.join("library.sqlite3")).unwrap();
        let mut settings = Settings::default();
        settings.threads = requested;
        connection.execute(
            "INSERT INTO preferences(key,value) VALUES('settings',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            [serde_json::to_string(&settings).unwrap()],
        ).unwrap();
        drop(connection);
        let service = Service::new(&data, &dir.path().join("runtime")).unwrap();
        let expected = if cfg!(all(target_os = "macos", target_arch = "x86_64")) {
            requested.min(2)
        } else {
            requested
        };
        assert_eq!(service.store.settings().unwrap().threads, expected);
        drop(service);
        assert_eq!(
            Store::open(&data).unwrap().settings().unwrap().threads,
            expected
        );
    }
}

#[cfg(unix)]
#[test]
fn actual_whisper_subprocess_arguments_obey_the_platform_limit() {
    use mis_acordes_core::lyrics;
    use std::{io::Write, os::unix::fs::PermissionsExt, sync::atomic::AtomicBool};
    let dir = tempfile::tempdir().unwrap();
    let helper = dir.path().join("capture-whisper");
    std::fs::write(&helper, "#!/bin/sh\nprintf '%s\\n' \"$@\" > captured-args.txt\nprintf '%s\\n' '{\"transcription\":[]}' > lyrics.json\n").unwrap();
    std::fs::set_permissions(&helper, std::fs::Permissions::from_mode(0o755)).unwrap();
    let model = dir.path().join("fixture-model.bin");
    let mut file = std::fs::File::create(&model).unwrap();
    file.write_all(&[0x6c, 0x6d, 0x67, 0x67]).unwrap();
    for value in [51865_i32, 1500, 768, 12, 12, 448, 768, 12, 12, 80, 1] {
        file.write_all(&value.to_le_bytes()).unwrap();
    }
    file.set_len(11 * 1024 * 1024).unwrap();
    drop(file);
    for requested in [8, 32, 1] {
        lyrics::transcribe(
            &helper,
            &model,
            &dir.path().join("speech.wav"),
            dir.path(),
            1000,
            "en",
            requested,
            &AtomicBool::new(false),
        )
        .unwrap();
        let captured = std::fs::read_to_string(dir.path().join("captured-args.txt")).unwrap();
        let arguments: Vec<_> = captured.lines().collect();
        let thread_index = arguments
            .iter()
            .position(|arg| *arg == "--threads")
            .unwrap();
        let expected = if cfg!(all(target_os = "macos", target_arch = "x86_64")) {
            requested.min(2)
        } else {
            requested
        };
        assert_eq!(arguments[thread_index + 1], expected.to_string());
    }
}
