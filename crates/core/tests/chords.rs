use mis_acordes_core::chords::analyze_wav;
use std::{f32::consts::TAU, sync::atomic::AtomicBool};
const SR: u32 = 22050;

fn note(midi: f32, t: f32, harmonics: usize) -> f32 {
    let hz = 440.0 * 2f32.powf((midi - 69.0) / 12.0);
    (1..=harmonics)
        .map(|h| (TAU * hz * h as f32 * t).sin() / (h as f32).powf(1.1))
        .sum::<f32>()
}
fn write_signal(path: &std::path::Path, notes: &[f32], harmonics: usize) {
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: SR,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    let mut w = hound::WavWriter::create(path, spec).unwrap();
    for i in 0..SR * 2 {
        let t = i as f32 / SR as f32;
        let envelope = (t * 20.0).min(1.0) * ((2.0 - t) * 20.0).min(1.0);
        let sample = notes.iter().map(|n| note(*n, t, harmonics)).sum::<f32>() * 0.13 * envelope;
        w.write_sample((sample.clamp(-0.99, 0.99) * i16::MAX as f32) as i16)
            .unwrap();
    }
    w.finalize().unwrap();
}
#[test]
fn recognizes_all_twenty_four_triads_with_harmonics_and_voicings() {
    let dir = tempfile::tempdir().unwrap();
    let names = [
        "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B",
    ];
    for (root, name) in names.iter().enumerate() {
        for minor in [false, true] {
            let path = dir.path().join("acorde.wav");
            let base = 48.0 + root as f32;
            write_signal(
                &path,
                &[
                    base,
                    base + if minor { 3.0 } else { 4.0 },
                    base + 7.0,
                    base + 12.0,
                ],
                5,
            );
            let result = analyze_wav(&path, &AtomicBool::new(false), &|_| {}).unwrap();
            let expected = format!("{name}{}", if minor { "m" } else { "" });
            let recognized = result
                .iter()
                .filter(|s| s.label == expected)
                .map(|s| s.end_ms - s.start_ms)
                .sum::<u64>();
            assert!(recognized >= 1500, "expected {expected}, got {result:?}");
        }
    }
}
#[test]
fn abstains_on_silence_and_single_harmonic_note() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("negativo.wav");
    for notes in [vec![], vec![60.0]] {
        write_signal(&path, &notes, 6);
        let result = analyze_wav(&path, &AtomicBool::new(false), &|_| {}).unwrap();
        assert!(
            result.iter().all(|s| s.label == "N"),
            "{notes:?}: {result:?}"
        );
    }
}
#[test]
fn accepts_global_detuning_and_cancels_cooperatively() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("afinacion.wav");
    for cents in [-0.30, 0.30] {
        write_signal(&path, &[57.0 + cents, 60.0 + cents, 64.0 + cents], 4);
        let result = analyze_wav(&path, &AtomicBool::new(false), &|_| {}).unwrap();
        assert!(result.iter().any(|s| s.label == "Am"), "{result:?}");
    }
    assert!(analyze_wav(&path, &AtomicBool::new(true), &|_| {}).is_err());
}

#[test]
fn abstains_on_broadband_percussion() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("bateria.wav");
    let mut w = hound::WavWriter::create(
        &path,
        hound::WavSpec {
            channels: 1,
            sample_rate: SR,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        },
    )
    .unwrap();
    let mut seed = 7u32;
    for i in 0..SR * 2 {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        let noise = (seed as f32 / u32::MAX as f32) * 2.0 - 1.0;
        let phase = (i % (SR / 4)) as f32 / SR as f32;
        let sample = noise * (-phase * 25.0).exp() * 0.5;
        w.write_sample((sample * 32767.0) as i16).unwrap();
    }
    w.finalize().unwrap();
    let result = analyze_wav(&path, &AtomicBool::new(false), &|_| {}).unwrap();
    assert!(result.iter().all(|s| s.label == "N"), "{result:?}");
}

#[test]
fn follows_a_progression_with_valid_interval_boundaries() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("progresion.wav");
    let mut w = hound::WavWriter::create(
        &path,
        hound::WavSpec {
            channels: 1,
            sample_rate: SR,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        },
    )
    .unwrap();
    let sequence = [
        ([48.0, 52.0, 55.0], "C"),
        ([57.0, 60.0, 64.0], "Am"),
        ([53.0, 57.0, 60.0], "F"),
        ([55.0, 59.0, 62.0], "G"),
    ];
    for (notes, _) in sequence {
        for i in 0..SR * 2 {
            let t = i as f32 / SR as f32;
            let env = (t * 20.0).min(1.0) * ((2.0 - t) * 20.0).min(1.0);
            let s = notes.iter().map(|n| note(*n, t, 4)).sum::<f32>() * 0.13 * env;
            w.write_sample((s.clamp(-0.99, 0.99) * 32767.0) as i16)
                .unwrap();
        }
    }
    w.finalize().unwrap();
    let result = analyze_wav(&path, &AtomicBool::new(false), &|_| {}).unwrap();
    assert_eq!(result.first().unwrap().start_ms, 0);
    assert_eq!(result.last().unwrap().end_ms, 8000);
    for (i, (_, label)) in sequence.iter().enumerate() {
        let t = i as u64 * 2000 + 1000;
        assert!(
            result
                .iter()
                .any(|s| s.label == *label && s.start_ms <= t && s.end_ms > t),
            "{label}@{t}: {result:?}"
        );
    }
    for pair in result.windows(2) {
        assert_eq!(pair[0].end_ms, pair[1].start_ms);
    }
}

#[test]
fn follows_arpeggiated_bars_with_low_bass_and_drums() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("banda.wav");
    let mut writer = hound::WavWriter::create(
        &path,
        hound::WavSpec {
            channels: 1,
            sample_rate: SR,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        },
    )
    .unwrap();
    // 120 BPM, four beats per bar. Low E/F bass fundamentals lie below C2.
    // The expected harmony comes from the generated notes, not the recognizer.
    let bars = [
        (36.0, [48.0, 52.0, 55.0], "C"),
        (28.0, [52.0, 55.0, 59.0], "Em"),
        (29.0, [53.0, 57.0, 60.0], "F"),
        (29.0, [53.0, 56.0, 60.0], "Fm"),
    ];
    let mut seed = 43u32;
    for (bass, notes, _) in bars {
        for i in 0..SR * 2 {
            let t = i as f32 / SR as f32;
            let beat = (t * 2.0) as usize;
            let phase = t % 0.5;
            let strum = (-phase * 5.0).exp();
            let chord = notes.iter().map(|m| note(*m, t, 7)).sum::<f32>() * 0.025;
            let picked = note(notes[beat % 3] + 12.0, t, 5) * 0.055 * strum;
            let low = note(bass, t, 10) * 0.13 * (-phase * 3.0).exp();
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            let noise = (seed as f32 / u32::MAX as f32) * 2.0 - 1.0;
            let drums = noise * 0.12 * (-phase * 35.0).exp();
            let sample = (chord + picked + low + drums).clamp(-0.99, 0.99);
            writer.write_sample((sample * 32767.0) as i16).unwrap();
        }
    }
    writer.finalize().unwrap();
    let result = analyze_wav(&path, &AtomicBool::new(false), &|_| {}).unwrap();
    for (i, (_, _, expected)) in bars.iter().enumerate() {
        let start = i as u64 * 2000 + 250;
        let end = (i as u64 + 1) * 2000 - 250;
        let recognized: u64 = result
            .iter()
            .filter(|s| s.label == *expected)
            .map(|s| s.end_ms.min(end).saturating_sub(s.start_ms.max(start)))
            .sum();
        assert!(recognized >= 1200, "{expected}: {result:?}");
    }
}

#[test]
#[ignore = "requires the user's locally downloaded recording; never included in the repository"]
fn local_recording_keeps_intro_and_first_progression() {
    let path = std::env::var_os("MIS_ACORDES_TEST_SONG").expect("MIS_ACORDES_TEST_SONG WAV path");
    let result = analyze_wav(
        std::path::Path::new(&path),
        &AtomicBool::new(false),
        &|_| {},
    )
    .unwrap();
    // User-confirmed intro harmony. Ignore only very short attack fragments.
    let intro: Vec<_> = result
        .iter()
        .filter(|s| s.start_ms < 5000 && s.label != "N" && s.end_ms - s.start_ms >= 800)
        .map(|s| s.label.as_str())
        .collect();
    if let Some(output) = std::env::var_os("MIS_ACORDES_TEST_CHORD_OUTPUT") {
        std::fs::write(output, serde_json::to_vec_pretty(&result).unwrap()).unwrap();
    }
    assert_eq!(intro, ["F", "Fm"], "intro: {intro:?}");
    let first_bars: Vec<_> = result
        .iter()
        .filter(|s| s.start_ms < 12000 && s.label != "N" && s.end_ms - s.start_ms >= 800)
        .map(|s| s.label.as_str())
        .collect();
    assert_eq!(first_bars, ["F", "Fm", "C", "Em", "F", "Fm"]);
    let harmonic_ms: u64 = result
        .iter()
        .filter(|s| s.label != "N" && s.start_ms < 12000)
        .map(|s| s.end_ms.min(12000) - s.start_ms)
        .sum();
    assert!(
        harmonic_ms >= 10800,
        "Only {harmonic_ms} ms identified in the first 12 s"
    );
}

#[test]
fn a_passing_chord_inside_a_bar_does_not_become_a_second_chord() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("paso.wav");
    let mut w = hound::WavWriter::create(
        &path,
        hound::WavSpec {
            channels: 1,
            sample_rate: SR,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        },
    )
    .unwrap();
    // Dos compases de C con un Am fugaz de 0,4 s en medio del segundo.
    for (bar, passing) in [(0, false), (1, true)] {
        let _ = bar;
        for i in 0..SR * 4 {
            let t = i as f32 / SR as f32;
            let notes: [f32; 3] = if passing && (1.8..2.2).contains(&t) {
                [45.0, 60.0, 64.0]
            } else {
                [48.0, 52.0, 55.0]
            };
            let s = notes.iter().map(|n| note(*n, t, 4)).sum::<f32>() * 0.13;
            w.write_sample((s.clamp(-0.99, 0.99) * i16::MAX as f32) as i16)
                .unwrap();
        }
    }
    w.finalize().unwrap();
    let result = analyze_wav(&path, &AtomicBool::new(false), &|_| {}).unwrap();
    assert!(result.iter().all(|s| s.label != "Am"), "{result:?}");
    assert!(result.iter().any(|s| s.label == "C"), "{result:?}");
}
