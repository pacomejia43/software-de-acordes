use mis_acordes_core::{model::AnalysisResult, service::Service, store::Store};

fn analysis() -> AnalysisResult {
    AnalysisResult {
        duration_ms: 1000,
        lyrics: vec![],
        chords: vec![],
        warnings: vec![],
        analysis: serde_json::json!({}),
    }
}

#[test]
fn deleting_a_song_removes_its_history_and_managed_files_only() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("library");
    let original = dir.path().join("original.wav");
    std::fs::write(&original, b"external audio").unwrap();
    let store = Store::open(&root).unwrap();
    let song = store
        .create_song("Borrar", original.to_str().unwrap())
        .unwrap();
    let other = store.create_song("Conservar", "local").unwrap();
    let managed = store.song_dir(&song.id).unwrap();
    std::fs::write(managed.join("source"), b"managed copy").unwrap();
    std::fs::write(managed.join("playback.wav"), b"playback").unwrap();
    std::fs::write(
        store.song_dir(&other.id).unwrap().join("source"),
        b"other song",
    )
    .unwrap();
    let saved = store.save_analysis(&song.id, analysis()).unwrap();
    assert!(!store.revisions(&song.id).unwrap().is_empty());
    assert!(store
        .delete_song(&song.id, saved.revision)
        .unwrap()
        .is_none());
    assert!(!managed.exists());
    assert!(store.load_song(&song.id).is_err());
    assert!(store.revisions(&song.id).unwrap().is_empty());
    assert!(store.load_revision(&song.id, song.revision).is_err());
    assert_eq!(std::fs::read(original).unwrap(), b"external audio");
    assert_eq!(
        std::fs::read(store.song_dir(&other.id).unwrap().join("source")).unwrap(),
        b"other song"
    );
    drop(store);
    let reopened = Store::open(&root).unwrap();
    assert_eq!(reopened.list_songs().unwrap().len(), 1);
    assert_eq!(reopened.list_songs().unwrap()[0].id, other.id);
}

#[test]
fn stale_revision_and_invalid_ids_leave_the_song_intact() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = store.create_song("Conservar", "local").unwrap();
    let saved = store.save_analysis(&song.id, analysis()).unwrap();
    assert!(store.delete_song(&song.id, song.revision).is_err());
    assert!(store.delete_song("../outside", 0).is_err());
    assert!(store
        .delete_song(&uuid::Uuid::new_v4().to_string(), 0)
        .is_err());
    assert_eq!(store.load_song(&song.id).unwrap().revision, saved.revision);
    assert!(store.song_dir(&song.id).unwrap().is_dir());
}

#[test]
fn missing_managed_audio_does_not_prevent_removing_the_catalog_entry() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = store.create_song("Sin archivos", "local").unwrap();
    std::fs::remove_dir(store.song_dir(&song.id).unwrap()).unwrap();
    assert!(store
        .delete_song(&song.id, song.revision)
        .unwrap()
        .is_none());
    assert!(store.list_songs().unwrap().is_empty());
}

#[test]
fn a_failed_catalog_commit_restores_the_folder_and_revision_history() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = store.create_song("Conservar", "local").unwrap();
    let saved = store.save_analysis(&song.id, analysis()).unwrap();
    let file = store.song_dir(&song.id).unwrap().join("source");
    std::fs::write(&file, b"saved audio").unwrap();
    let conn = rusqlite::Connection::open(dir.path().join("library.sqlite3")).unwrap();
    conn.execute_batch("PRAGMA foreign_keys=ON; CREATE TABLE deletion_guard(song_id TEXT REFERENCES songs(id) DEFERRABLE INITIALLY DEFERRED);").unwrap();
    conn.execute("INSERT INTO deletion_guard(song_id) VALUES(?1)", [&song.id])
        .unwrap();
    assert!(store.delete_song(&song.id, saved.revision).is_err());
    assert_eq!(std::fs::read(&file).unwrap(), b"saved audio");
    assert_eq!(store.load_song(&song.id).unwrap().revision, saved.revision);
    assert_eq!(store.revisions(&song.id).unwrap(), vec![0]);
}

#[test]
fn deleting_a_song_is_blocked_during_its_analysis_but_other_songs_can_be_removed() {
    let dir = tempfile::tempdir().unwrap();
    let svc = Service::new(dir.path(), &dir.path().join("runtime")).unwrap();
    let song = svc.store.create_song("Analizando", "local").unwrap();
    let other = svc.store.create_song("Borrar", "local").unwrap();
    let job = svc.begin_job(&song.id).unwrap();
    assert!(svc
        .delete_song(&song.id, song.revision)
        .unwrap_err()
        .to_string()
        .contains("análisis"));
    assert!(svc.store.load_song(&song.id).is_ok());
    assert!(svc
        .delete_song(&other.id, other.revision)
        .unwrap()
        .is_none());
    assert!(svc.begin_job(&other.id).is_err());
    svc.cancel(&job.job_id).unwrap();
    assert!(svc.run_job(&job.job_id, false, &|_| {}).is_err());
    assert!(svc.delete_song(&song.id, song.revision).unwrap().is_none());
}

#[cfg(windows)]
#[test]
fn a_locked_managed_file_cannot_silently_lose_a_catalog_entry() {
    use std::os::windows::fs::OpenOptionsExt;
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = store.create_song("En uso", "local").unwrap();
    let file = store.song_dir(&song.id).unwrap().join("source");
    std::fs::write(&file, b"locked audio").unwrap();
    let lock = std::fs::OpenOptions::new()
        .read(true)
        .share_mode(0)
        .open(&file)
        .unwrap();
    match store.delete_song(&song.id, song.revision) {
        Err(_) => {
            assert!(store.load_song(&song.id).is_ok());
            assert!(file.exists());
        }
        Ok(warning) => {
            assert!(warning.is_some());
            assert!(store.load_song(&song.id).is_err());
        }
    }
    drop(lock);
}
