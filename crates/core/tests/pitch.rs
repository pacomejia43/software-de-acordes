use mis_acordes_core::pitch::{self, Material};
use std::{path::Path, process::Command, sync::atomic::AtomicBool};

fn ffmpeg() -> Option<std::path::PathBuf> {
    let found = which("ffmpeg")?;
    let out = Command::new(&found)
        .args(["-hide_banner", "-filters"])
        .output()
        .ok()?;
    String::from_utf8_lossy(&out.stdout)
        .contains("rubberband")
        .then_some(found)
}
fn which(name: &str) -> Option<std::path::PathBuf> {
    let file = format!("{name}{}", std::env::consts::EXE_SUFFIX);
    std::env::split_paths(&std::env::var_os("PATH")?)
        .map(|d| d.join(&file))
        .find(|p| p.is_file())
}
/// Frecuencia dominante por cruces por cero (suficiente para un tono puro).
fn frequency(path: &Path) -> f64 {
    let mut reader = hound::WavReader::open(path).unwrap();
    let rate = f64::from(reader.spec().sample_rate);
    let samples: Vec<i16> = reader.samples::<i16>().map(Result::unwrap).collect();
    let crossings = samples
        .windows(2)
        .filter(|w| (w[0] < 0) != (w[1] < 0))
        .count() as f64;
    crossings / 2.0 / (samples.len() as f64 / rate)
}

#[test]
fn shifts_pitch_by_the_requested_interval_and_keeps_the_duration() {
    let Some(ffmpeg) = ffmpeg() else {
        eprintln!("FFmpeg con rubberband no disponible; prueba omitida");
        return;
    };
    let dir = tempfile::tempdir().unwrap();
    let source = dir.path().join("tone.wav");
    assert!(Command::new(&ffmpeg)
        .args([
            "-v",
            "error",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=220:duration=3",
            "-ar",
            "44100",
            "-c:a",
            "pcm_s16le"
        ])
        .arg(&source)
        .status()
        .unwrap()
        .success());
    let cancel = AtomicBool::new(false);
    let out = dir.path().join("pitch");
    let up = pitch::shifted(&ffmpeg, &source, &out, "mix", 12, Material::Voice, &cancel).unwrap();
    let down = pitch::shifted(
        &ffmpeg,
        &source,
        &out,
        "mix",
        -12,
        Material::Instrument,
        &cancel,
    )
    .unwrap();
    assert!((frequency(&up) - 440.0).abs() < 15.0, "{}", frequency(&up));
    assert!(
        (frequency(&down) - 110.0).abs() < 8.0,
        "{}",
        frequency(&down)
    );
    let seconds = |p: &Path| {
        let r = hound::WavReader::open(p).unwrap();
        f64::from(r.duration()) / f64::from(r.spec().sample_rate)
    };
    assert!((seconds(&up) - 3.0).abs() < 0.15);
    assert!((seconds(&down) - 3.0).abs() < 0.15);
    // La segunda petición reutiliza el archivo.
    let again =
        pitch::shifted(&ffmpeg, &source, &out, "mix", 12, Material::Voice, &cancel).unwrap();
    assert_eq!(again, up);
    assert!(pitch::shifted(&ffmpeg, &source, &out, "mix", 0, Material::Voice, &cancel).is_err());
    assert!(pitch::shifted(&ffmpeg, &source, &out, "mix", 13, Material::Voice, &cancel).is_err());
}
