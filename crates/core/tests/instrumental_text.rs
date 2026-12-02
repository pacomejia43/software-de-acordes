use mis_acordes_core::store::{export_text, Store};
#[test]
fn instrumental_text_uses_one_cue_for_reconfirmations_like_the_sheet() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let mut song = store.create_song("Guía", "local").unwrap();
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("../../../fixtures/repeated-fm.json")).unwrap();
    song.duration_ms = 12000;
    song.chords = serde_json::from_value(fixture["chords"].clone()).unwrap();
    let text = export_text(&song);
    assert_eq!(
        text.lines().filter(|line| line.ends_with("] Fm")).count(),
        1,
        "{text}"
    );
    assert_eq!(
        text.lines().filter(|line| line.ends_with("] G")).count(),
        1,
        "{text}"
    );
    assert!(text.contains("[00:09.180] C"), "{text}");
    assert!(!text.contains("] N"));
}
