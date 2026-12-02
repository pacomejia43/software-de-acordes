use mis_acordes_core::{runtime::resolve_runtime, service::Service};

#[test]
fn loose_desktop_runtime_is_resolved_before_platform_bundle_resource_lookup() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::create_dir(dir.path().join("runtime")).unwrap();
    assert_eq!(
        resolve_runtime(&dir.path().join("mis-acordes"), || anyhow::bail!(
            "macOS Resources does not exist"
        ))
        .unwrap(),
        dir.path().join("runtime")
    );
}

#[test]
fn relocated_portable_runtime_replaces_stale_preferences() {
    let dir = tempfile::tempdir().unwrap();
    let data = dir.path().join("data");
    let old = dir.path().join("old");
    let moved = dir.path().join("moved");
    std::fs::create_dir(&old).unwrap();
    let name = if cfg!(windows) {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    };
    std::fs::write(old.join(name), b"test executable path").unwrap();
    let svc = Service::new(&data, &old).unwrap();
    assert_eq!(
        std::path::Path::new(&svc.store.settings().unwrap().ffmpeg_path),
        old.join(name)
    );
    drop(svc);
    std::fs::rename(&old, &moved).unwrap();
    let svc = Service::new(&data, &moved).unwrap();
    assert_eq!(
        std::path::Path::new(&svc.store.settings().unwrap().ffmpeg_path),
        moved.join(name)
    );
}

#[test]
fn interrupted_work_is_cleaned_without_deleting_original_or_documents() {
    let dir = tempfile::tempdir().unwrap();
    let svc = Service::new(dir.path(), &dir.path().join("runtime")).unwrap();
    let song = svc.store.create_song("Prueba", "local").unwrap();
    let song_dir = svc.store.song_dir(&song.id).unwrap();
    let work = song_dir.join(".work-stale");
    std::fs::create_dir(&work).unwrap();
    std::fs::write(work.join("partial.wav"), b"temporary audio").unwrap();
    std::fs::write(song_dir.join("source"), b"original").unwrap();
    svc.begin_job(&song.id).unwrap();
    drop(svc);
    let reopened = Service::new(dir.path(), &dir.path().join("runtime")).unwrap();
    assert!(!work.exists());
    assert_eq!(std::fs::read(song_dir.join("source")).unwrap(), b"original");
    assert_eq!(reopened.store.load_song(&song.id).unwrap().revision, 0);
}

#[test]
fn bad_model_import_cannot_replace_an_installed_model_with_the_same_name() {
    let dir = tempfile::tempdir().unwrap();
    let svc = Service::new(&dir.path().join("data"), &dir.path().join("runtime")).unwrap();
    let destination = svc.store.root.join("models/ggml-small.bin");
    std::fs::write(&destination, b"previous installed model is preserved").unwrap();
    let candidate = dir.path().join("ggml-small.bin");
    let mut file = std::fs::File::create(&candidate).unwrap();
    use std::io::Write;
    file.write_all(&[0x6c, 0x6d, 0x67, 0x67]).unwrap();
    file.set_len(11 * 1024 * 1024).unwrap();
    assert!(svc.import_model(&candidate).is_err());
    assert_eq!(
        std::fs::read(destination).unwrap(),
        b"previous installed model is preserved"
    );
}

#[cfg(windows)]
#[test]
fn unreadable_source_does_not_leave_a_broken_library_entry() {
    use std::os::windows::fs::OpenOptionsExt;
    let dir = tempfile::tempdir().unwrap();
    let svc = Service::new(&dir.path().join("data"), &dir.path().join("runtime")).unwrap();
    let source = dir.path().join("locked.wav");
    std::fs::write(&source, b"original bytes").unwrap();
    let _lock = std::fs::OpenOptions::new()
        .read(true)
        .share_mode(0)
        .open(&source)
        .unwrap();
    assert!(std::fs::metadata(&source).is_ok());
    assert!(svc.import_file(&source).is_err());
    assert!(svc.store.list_songs().unwrap().is_empty());
}
