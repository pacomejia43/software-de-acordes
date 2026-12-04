use mis_acordes_core::{model::*, store::Store};

fn ready(store: &Store) -> SongDocument {
    let song = store.create_song("Práctica", "local").unwrap();
    store
        .save_analysis(
            &song.id,
            AnalysisResult {
                duration_ms: 12000,
                lyrics: vec![],
                chords: vec![],
                warnings: vec![],
                analysis: serde_json::json!({}),
            },
        )
        .unwrap()
}
#[test]
fn old_documents_load_defaults_and_practice_does_not_replace_content_or_revision() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = ready(&store);
    let mut old = serde_json::to_value(&song).unwrap();
    old.as_object_mut().unwrap().remove("practice");
    old.as_object_mut().unwrap().remove("practice_revision");
    let decoded: SongDocument = serde_json::from_value(old).unwrap();
    assert_eq!(decoded.practice, PracticeSettings::default());
    let mut settings = PracticeSettings::default();
    settings.transpose = 2;
    settings.capo = 1;
    settings.bpm = Some(120.0);
    settings.loop_start_ms = Some(1000);
    settings.loop_end_ms = Some(4000);
    settings.loop_enabled = true;
    settings.markers.push(SongMarker {
        id: "intro".into(),
        start_ms: 0,
        title: "Intro".into(),
    });
    let saved = store
        .save_practice(&song.id, song.revision, settings.clone())
        .unwrap();
    assert_eq!(saved.revision, song.revision);
    assert_eq!(saved.practice_revision, 1);
    assert_eq!(saved.edits, song.edits);
    assert_eq!(saved.practice, settings);
    assert_eq!(saved.analysis, song.analysis);
    drop(store);
    let reopened = Store::open(dir.path()).unwrap();
    assert_eq!(reopened.load_song(&song.id).unwrap().practice, settings);
    let edited = reopened
        .save_edits(&song.id, song.revision, Edits::default())
        .unwrap();
    assert_eq!(edited.practice, settings);
    assert!(reopened
        .save_practice(&song.id, song.revision, PracticeSettings::default())
        .is_err());
}
#[test]
fn invalid_practice_is_rejected_without_losing_settings() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = ready(&store);
    for key in [
        "bpm",
        "transpose",
        "capo",
        "loop",
        "marker",
        "duplicates",
        "offset",
        "meter",
    ] {
        let mut p = PracticeSettings::default();
        match key {
            "bpm" => p.bpm = Some(f64::NAN),
            "transpose" => p.transpose = 13,
            "capo" => p.capo = 13,
            "loop" => {
                p.loop_enabled = true;
                p.loop_start_ms = Some(1000);
                p.loop_end_ms = Some(1100)
            }
            "marker" => p.markers.push(SongMarker {
                id: "a".into(),
                start_ms: 12000,
                title: "Coro".into(),
            }),
            "duplicates" => {
                p.markers = vec![
                    SongMarker {
                        id: "a".into(),
                        start_ms: 0,
                        title: "Intro".into()
                    };
                    2
                ]
            }
            "offset" => p.beat_offset_ms = 12001,
            _ => p.beat_unit = 3,
        }
        assert!(
            store.save_practice(&song.id, song.revision, p).is_err(),
            "{key}"
        );
    }
    assert_eq!(
        store.load_song(&song.id).unwrap().practice,
        PracticeSettings::default()
    );
}
#[test]
fn notes_are_saved_and_validated() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = ready(&store);
    let note = |id: &str, start_ms: u64, text: &str| SongNote {
        id: id.into(),
        start_ms,
        text: text.into(),
    };
    let mut settings = PracticeSettings::default();
    settings.notes = vec![note("n1", 1500, "Atacar fuerte")];
    let saved = store
        .save_practice(&song.id, song.revision, settings.clone())
        .unwrap();
    assert_eq!(saved.practice.notes, settings.notes);
    for bad in [
        note("n1", 99_000, "Fuera de la canción"),
        note("n1", 0, "   "),
        note("a b", 0, "Id inválido"),
        note("n1", 0, &"x".repeat(121)),
    ] {
        let mut invalid = PracticeSettings::default();
        invalid.notes = vec![bad];
        assert!(store
            .save_practice(&song.id, song.revision, invalid)
            .is_err());
    }
}
