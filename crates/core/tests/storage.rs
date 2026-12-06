use mis_acordes_core::{model::*, store::Store};

fn analysis() -> AnalysisResult {
    AnalysisResult {
        duration_ms: 2000,
        lyrics: vec![LyricSegment {
            start_ms: 200,
            end_ms: 1800,
            text: "Una canción".into(),
            words: vec![],
        }],
        chords: vec![ChordSegment {
            start_ms: 0,
            end_ms: 2000,
            root: Some(0),
            quality: Some("major".into()),
            label: "C".into(),
            score: 0.9,
            evidence_kind: "harmonic".into(),
            engine_version: "test".into(),
            lyric_anchor: None,
        }],
        warnings: vec![],
        analysis: serde_json::json!({"engine": "test"}),
    }
}

#[test]
fn reopens_unicode_project_and_preserves_originals_after_edit() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("Música de José");
    let store = Store::open(&root).unwrap();
    let song = store.create_song("Mi canción", "local").unwrap();
    let song = store.save_analysis(&song.id, analysis()).unwrap();
    let mut chords = song.chords.clone();
    chords[0].label = "Am7".into();
    let saved = store
        .save_edits(
            &song.id,
            song.revision,
            Edits {
                chords: Some(chords),
                lyrics: None,
            },
        )
        .unwrap();
    drop(store);
    let store = Store::open(&root).unwrap();
    let reopened = store.load_song(&saved.id).unwrap();
    assert_eq!(reopened.chords[0].label, "C");
    assert_eq!(reopened.edits.chords.unwrap()[0].label, "Am7");
    assert!(reopened.revision > song.revision);
    assert_eq!(store.list_songs().unwrap().len(), 1);
}

#[test]
fn rejects_overlapping_out_of_bounds_and_nonfinite_edits_without_losing_saved_data() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = store.create_song("Prueba", "local").unwrap();
    let song = store.save_analysis(&song.id, analysis()).unwrap();
    for bad in ["bounds", "overlap", "nan", "empty"] {
        let mut chords = song.chords.clone();
        match bad {
            "bounds" => chords[0].end_ms = 2001,
            "overlap" => chords.push(chords[0].clone()),
            "nan" => chords[0].score = f32::NAN,
            _ => chords[0].label.clear(),
        }
        assert!(
            store
                .save_edits(
                    &song.id,
                    song.revision,
                    Edits {
                        chords: Some(chords),
                        lyrics: None
                    }
                )
                .is_err(),
            "{bad}"
        );
    }
    assert_eq!(store.load_song(&song.id).unwrap().revision, song.revision);
}

#[test]
fn rejects_stale_revision_and_traversal_ids() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = store.create_song("Prueba", "local").unwrap();
    let ready = store.save_analysis(&song.id, analysis()).unwrap();
    assert!(store
        .save_edits(&song.id, song.revision, Edits::default())
        .is_err());
    assert!(store.load_song("../outside").is_err());
    assert_eq!(store.load_song(&song.id).unwrap().revision, ready.revision);
}

#[test]
fn reanalysis_keeps_edited_revision_and_does_not_overwrite_corrections() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = store.create_song("Prueba", "local").unwrap();
    let ready = store.save_analysis(&song.id, analysis()).unwrap();
    let edit = store
        .save_edits(
            &song.id,
            ready.revision,
            Edits {
                lyrics: Some(vec![LyricSegment {
                    start_ms: 100,
                    end_ms: 1500,
                    text: "Mi corrección".into(),
                    words: vec![],
                }]),
                chords: None,
            },
        )
        .unwrap();
    let next = store.save_analysis(&song.id, analysis()).unwrap();
    assert_eq!(next.edits.lyrics.unwrap()[0].text, "Mi corrección");
    assert!(store.revisions(&song.id).unwrap().contains(&edit.revision));
}

#[test]
fn youtube_title_survives_export_reopen_and_offline_reanalysis() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = store
        .create_song(
            "YouTube · jfKfPfyJRdk",
            "https://www.youtube.com/watch?v=jfKfPfyJRdk",
        )
        .unwrap();
    let mut result = analysis();
    result.analysis["youtube"] =
        serde_json::json!({"id":"jfKfPfyJRdk", "title":"Mi canción \"en vivo\" 🎸"});
    let saved = store.save_analysis(&song.id, result).unwrap();
    assert_eq!(saved.title, "Mi canción \"en vivo\" 🎸");
    assert!(mis_acordes_core::store::export_text(&saved).starts_with("Mi canción \"en vivo\" 🎸\n"));
    drop(store);
    let reopened = Store::open(dir.path()).unwrap();
    assert_eq!(reopened.load_song(&song.id).unwrap().title, saved.title);
    let again = reopened.save_analysis(&song.id, analysis()).unwrap();
    assert_eq!(again.title, saved.title);
}

#[test]
fn youtube_metadata_does_not_replace_a_custom_title_or_accept_another_video() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    for (title, id, incoming) in [
        ("Mi título", "jfKfPfyJRdk", "Título del video"),
        ("YouTube · jfKfPfyJRdk", "aqz-KE-bpKQ", "Otro video"),
        ("YouTube · jfKfPfyJRdk", "jfKfPfyJRdk", "   "),
    ] {
        let song = store
            .create_song(title, "https://www.youtube.com/watch?v=jfKfPfyJRdk")
            .unwrap();
        let mut result = analysis();
        result.analysis["youtube"] = serde_json::json!({"id":id,"title":incoming});
        assert_eq!(store.save_analysis(&song.id, result).unwrap().title, title);
    }
}

#[test]
fn user_lyrics_replace_the_app_version_everywhere_and_survive_reanalysis() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = store.create_song("Prueba", "local").unwrap();
    let ready = store.save_analysis(&song.id, analysis()).unwrap();
    let mine = vec![LyricSegment {
        start_ms: 100,
        end_ms: 1500,
        text: "Mi letra".into(),
        words: vec![],
    }];
    let first = store
        .save_edits(
            &song.id,
            ready.revision,
            Edits {
                lyrics: Some(mine.clone()),
                chords: None,
            },
        )
        .unwrap();
    assert_eq!(first.lyrics, mine);
    for revision in store.revisions(&song.id).unwrap() {
        assert_eq!(
            store.load_revision(&song.id, revision).unwrap().lyrics,
            mine
        );
    }
    // Un guardado de solo acordes no devuelve la letra de la app.
    let chords_only = store
        .save_edits(
            &song.id,
            first.revision,
            Edits {
                lyrics: None,
                chords: None,
            },
        )
        .unwrap();
    assert_eq!(chords_only.lyrics, mine);
    assert_eq!(chords_only.edits.lyrics, Some(mine.clone()));
    let again = store.save_analysis(&song.id, analysis()).unwrap();
    assert_eq!(again.lyrics, mine);
    assert_eq!(again.chords, analysis().chords);
}

#[test]
fn rename_changes_only_the_title_without_a_revision() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = store.create_song("Viejo", "local").unwrap();
    let renamed = store.rename_song(&song.id, "  Nuevo título  ").unwrap();
    assert_eq!(renamed.title, "Nuevo título");
    assert_eq!(renamed.revision, song.revision);
    assert_eq!(store.load_song(&song.id).unwrap().title, "Nuevo título");
    assert!(store.rename_song(&song.id, "   ").is_err());
}

#[test]
fn a_locked_song_rejects_every_change_until_unlocked() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = store.create_song("Bloqueada", "local").unwrap();
    let ready = store.save_analysis(&song.id, analysis()).unwrap();
    let locked = store.set_song_lock(&song.id, true).unwrap();
    assert!(locked.locked);
    assert!(store.rename_song(&song.id, "Otro").is_err());
    assert!(store.set_song_color(&song.id, Some("#33aa77".into())).is_err());
    assert!(store
        .save_edits(
            &song.id,
            ready.revision,
            Edits {
                lyrics: None,
                chords: None
            }
        )
        .is_err());
    assert!(store.save_analysis(&song.id, analysis()).is_err());
    assert!(store.rebase_key(&song.id, ready.revision).is_err());
    let mut practice = locked.practice.clone();
    practice.transpose = 2;
    assert!(store
        .save_practice(&song.id, ready.revision, practice)
        .is_err());
    assert!(store.delete_song(&song.id, ready.revision).is_err());
    let open = store.set_song_lock(&song.id, false).unwrap();
    assert_eq!(store.rename_song(&song.id, "Otro").unwrap().title, "Otro");
    assert_eq!(
        store
            .set_song_color(&song.id, Some("#33AA77".into()))
            .unwrap()
            .tint
            .as_deref(),
        Some("#33aa77")
    );
    assert!(store.set_song_color(&song.id, Some("rojo".into())).is_err());
    assert!(store.set_song_color(&song.id, Some("#12345".into())).is_err());
    assert!(!open.locked);
}

#[test]
fn rebasing_the_key_bakes_the_transposition_into_the_chords() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = store.create_song("Tono", "local").unwrap();
    let ready = store.save_analysis(&song.id, analysis()).unwrap();
    let mut practice = ready.practice.clone();
    practice.transpose = 2;
    practice.prefer_flats = true;
    let with_tone = store
        .save_practice(&song.id, ready.revision, practice)
        .unwrap();
    let rebased = store.rebase_key(&song.id, with_tone.revision).unwrap();
    assert_eq!(rebased.chords[0].label, "D");
    assert_eq!(rebased.chords[0].root, Some(2));
    assert_eq!(rebased.key_shift, 2);
    assert_eq!(rebased.practice.transpose, 0);
    assert!(rebased.revision > with_tone.revision);
    // Sin cambio de tono pendiente no hay nada que fijar.
    assert!(store.rebase_key(&song.id, rebased.revision).is_err());
}
