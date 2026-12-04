use mis_acordes_core::{
    lyrics::parse_whisper_json,
    model::*,
    store::{export_text, Store},
};
#[test]
fn renders_chord_rows_above_their_anchored_words_and_preserves_blank_lines() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let mut song = store.create_song("Guía", "local").unwrap();
    song.duration_ms = 8000;
    song.lyrics = serde_json::from_value(
        serde_json::json!([{"start_ms":0,"end_ms":8000,"text":"Yo no sé que sucedió,\n\nCORO"}]),
    )
    .unwrap();
    song.chords=serde_json::from_value(serde_json::json!([
        {"start_ms":0,"end_ms":1500,"label":"Bb","root":null,"quality":null,"score":1.0,"evidence_kind":"manual","engine_version":"test","lyric_anchor":{"lyric_index":0,"char_index":0}},
        {"start_ms":1500,"end_ms":4500,"label":"F","root":null,"quality":null,"score":1.0,"evidence_kind":"manual","engine_version":"test","lyric_anchor":{"lyric_index":0,"char_index":6}},
        {"start_ms":4500,"end_ms":8000,"label":"Gm","root":null,"quality":null,"score":1.0,"evidence_kind":"manual","engine_version":"test","lyric_anchor":{"lyric_index":0,"char_index":13}}
    ])).unwrap();
    let text = export_text(&song);
    assert!(
        text.contains("Bb    F      Gm\nYo no sé que sucedió,\n"),
        "{text}"
    );
    assert!(text.contains("\n\nCORO\n"));
}

#[test]
fn exported_rows_match_the_ui_across_whisper_phrase_boundaries() {
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("../../../fixtures/chord-rows.json")).unwrap();
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let mut song = store.create_song("Guía", "local").unwrap();
    song.duration_ms = 8000;
    song.lyrics = serde_json::from_value(fixture["lyrics"].clone()).unwrap();
    song.chords = serde_json::from_value(fixture["chords"].clone()).unwrap();
    assert_eq!(
        mis_acordes_core::sheet::render(&song),
        fixture["expected_text"].as_str().unwrap()
    );
}

#[test]
fn four_chords_and_fragmented_words_export_as_one_phrase() {
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("../../../fixtures/complete-phrase.json")).unwrap();
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    for key in ["lyrics", "fragments"] {
        let mut song = store.create_song("Guía", "local").unwrap();
        song.duration_ms = 7000;
        song.lyrics = serde_json::from_value(fixture[key].clone()).unwrap();
        song.chords = serde_json::from_value(fixture["chords"].clone()).unwrap();
        assert_eq!(
            mis_acordes_core::sheet::render(&song),
            fixture["expected_text"].as_str().unwrap()
        );
    }
}

#[test]
fn txt_cleans_consecutive_chords_without_losing_the_later_return() {
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("../../../fixtures/clean-chords.json")).unwrap();
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let mut song = store.create_song("Guía", "local").unwrap();
    song.duration_ms = 10000;
    song.lyrics = serde_json::from_value(fixture["lyrics"].clone()).unwrap();
    song.chords = serde_json::from_value(fixture["chords"].clone()).unwrap();
    assert_eq!(
        mis_acordes_core::sheet::render(&song),
        fixture["expected_text"].as_str().unwrap()
    );
}
#[test]
fn reads_word_timing_from_whisper_full_json() {
    let value = serde_json::json!({"transcription":[{"offsets":{"from":1000,"to":4000},"text":" Yo no sé","tokens":[{"text":" Yo","offsets":{"from":1000,"to":1800}},{"text":" no","offsets":{"from":1800,"to":2600}},{"text":" sé","offsets":{"from":2600,"to":4000}}]}]});
    let lyrics = parse_whisper_json(&value, 5000).unwrap();
    assert_eq!(lyrics[0].words.len(), 3);
    assert_eq!(lyrics[0].words[2].text, "sé");
    assert_eq!(lyrics[0].words[2].start_char, 6);
    assert_eq!(lyrics[0].words[2].start_ms, 2600);
}

#[test]
fn txt_does_not_repeat_fm_after_a_long_uncertain_interval() {
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("../../../fixtures/repeated-fm.json")).unwrap();
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let mut song = store.create_song("Guía", "local").unwrap();
    song.duration_ms = 12000;
    song.lyrics = serde_json::from_value(fixture["lyrics"].clone()).unwrap();
    song.chords = serde_json::from_value(fixture["chords"].clone()).unwrap();
    assert_eq!(
        mis_acordes_core::sheet::render(&song),
        fixture["expected_text"].as_str().unwrap()
    );
}
#[test]
fn invalid_word_anchor_cannot_be_saved() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = store.create_song("Prueba", "local").unwrap();
    let result:AnalysisResult=serde_json::from_value(serde_json::json!({"duration_ms":1000,"lyrics":[{"start_ms":0,"end_ms":1000,"text":"Hola"}],"chords":[],"warnings":[],"analysis":{}})).unwrap();
    let song = store.save_analysis(&song.id, result).unwrap();
    let chords:Vec<ChordSegment>=serde_json::from_value(serde_json::json!([{"start_ms":0,"end_ms":1000,"label":"C","root":0,"quality":"major","score":0.8,"evidence_kind":"manual","engine_version":"test","lyric_anchor":{"lyric_index":0,"char_index":99}}])).unwrap();
    assert!(store
        .save_edits(
            &song.id,
            song.revision,
            Edits {
                lyrics: None,
                chords: Some(chords)
            }
        )
        .is_err());
}

#[test]
fn reanalysis_preserves_the_lyric_text_referenced_by_manual_word_positions() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let song = store.create_song("Prueba", "local").unwrap();
    let result:AnalysisResult=serde_json::from_value(serde_json::json!({"duration_ms":1000,"lyrics":[{"start_ms":0,"end_ms":1000,"text":"Yo no sé"}],"chords":[],"warnings":[],"analysis":{}})).unwrap();
    let song = store.save_analysis(&song.id, result.clone()).unwrap();
    let chords:Vec<ChordSegment>=serde_json::from_value(serde_json::json!([{"start_ms":0,"end_ms":1000,"label":"F","root":null,"quality":null,"score":0.0,"evidence_kind":"manual","engine_version":"test","lyric_anchor":{"lyric_index":0,"char_index":6}}])).unwrap();
    store
        .save_edits(
            &song.id,
            song.revision,
            Edits {
                lyrics: None,
                chords: Some(chords),
            },
        )
        .unwrap();
    let mut revised = result;
    revised.lyrics[0].text = "Una transcripción distinta".into();
    let next = store.save_analysis(&song.id, revised).unwrap();
    assert_eq!(next.effective_lyrics()[0].text, "Yo no sé");
    assert_eq!(next.lyrics[0].text, "Una transcripción distinta");
}

#[test]
fn export_does_not_drop_a_chord_anchored_to_a_section_heading() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    for heading in ["CORO", "CORO."] {
        let mut song = store.create_song("Prueba", "local").unwrap();
        song.duration_ms = 1000;
        song.lyrics = serde_json::from_value(
            serde_json::json!([{"start_ms":0,"end_ms":1000,"text":heading}]),
        )
        .unwrap();
        song.chords=serde_json::from_value(serde_json::json!([{"start_ms":0,"end_ms":1000,"label":"F","root":null,"quality":null,"score":0.0,"evidence_kind":"manual","engine_version":"test","lyric_anchor":{"lyric_index":0,"char_index":0}}])).unwrap();
        assert!(
            export_text(&song).contains(&format!("F\n{heading}\n")),
            "{}",
            export_text(&song)
        );
    }
}

#[test]
fn exports_put_the_chord_over_the_exact_syllable() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::open(dir.path()).unwrap();
    let mut song = store.create_song("Guía", "local").unwrap();
    song.duration_ms = 4000;
    song.lyrics = serde_json::from_value(
        serde_json::json!([{"start_ms":0,"end_ms":4000,"text":"Qué casualidad"}]),
    )
    .unwrap();
    song.chords=serde_json::from_value(serde_json::json!([
        {"start_ms":0,"end_ms":2000,"label":"C","root":null,"quality":null,"score":1.0,"evidence_kind":"manual","engine_version":"test","lyric_anchor":{"lyric_index":0,"char_index":4}},
        {"start_ms":2000,"end_ms":4000,"label":"G","root":null,"quality":null,"score":1.0,"evidence_kind":"manual","engine_version":"test","lyric_anchor":{"lyric_index":0,"char_index":10}}
    ])).unwrap();
    let text = export_text(&song);
    // "Qué " son 4 columnas; la 'c' va en la 4 y la 'i' (índice 10) en la 10.
    assert!(text.contains("    C     G\nQué casualidad\n"), "{text}");
    let pro = mis_acordes_core::exports::chordpro(&song);
    assert!(pro.contains("Qué [C]casual[G]idad"), "{pro}");
}
